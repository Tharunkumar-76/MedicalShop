import firestore, {type FirebaseFirestoreTypes} from '@react-native-firebase/firestore';
import {db, getWithTimeout} from '../firebase/firebaseConfig';
import {getShopId, shopPath} from '../domain/paths';
import {enqueueOperation, runShopTransaction} from '../domain/operationRepository';
import type {BatchAllocation, OperationEnvelope} from '../domain/types';
import type {CartCheckoutInput, CartItem, Customer} from '../types';
import {getTodayStr} from '../utils/helpers';
import {deviceAuthService} from './deviceAuthService';

type BatchState = {
  ref: FirebaseFirestoreTypes.DocumentReference;
  id: string;
  data: Record<string, any>;
};

function paise(value: number): number {
  return Math.round(value * 100);
}

function amountFromPaise(value: number): number {
  return Number((value / 100).toFixed(2));
}

async function preloadBatchReferences(items: CartItem[]): Promise<Map<string, BatchState[]>> {
  const byMedicine = new Map<string, BatchState[]>();
  for (const medicineId of new Set(items.map(item => item.medicineId))) {
    const snapshot = await getWithTimeout(
      db.collection(`${shopPath(getShopId(), 'medicines', medicineId)}/batches`)
    );
    byMedicine.set(
      medicineId,
      snapshot.docs.map((document: any) => ({ref: document.ref, id: document.id, data: document.data()})),
    );
  }
  return byMedicine;
}

export async function checkoutCart(items: CartItem[], input: CartCheckoutInput): Promise<{saleId: string; totalPaise: number; pendingSync: boolean}> {
  if (items.length === 0) {
    throw new Error('Add at least one medicine before checkout.');
  }
  const device = await deviceAuthService.ensureAnonymousDevice();
  const operation = input.operationId
    ? {id: input.operationId}
    : await enqueueOperation({
      type: 'sale',
      actorUid: input.actorUid ?? device.uid,
      deviceId: input.deviceId ?? device.deviceId,
      payload: {items},
    });
  const batchReferences = await preloadBatchReferences(items);

  const result = await runShopTransaction({
    operationId: operation.id,
    execute: async (transaction, envelope) => {
      return applySaleTransaction(transaction, envelope, items, input, batchReferences);
    },
  });
  return {...result, pendingSync: false};
}

async function applySaleTransaction(
  transaction: FirebaseFirestoreTypes.Transaction,
  operation: OperationEnvelope,
  items: CartItem[],
  input: CartCheckoutInput,
  batchReferences: Map<string, BatchState[]>,
): Promise<{saleId: string; totalPaise: number}> {
  const grouped = new Map<string, CartItem[]>();
  for (const item of items) {
    const group = grouped.get(item.medicineId) ?? [];
    group.push(item);
    grouped.set(item.medicineId, group);
  }
  const medicineRefs = [...grouped.keys()].map(id => db.doc(shopPath(getShopId(), 'medicines', id)));
  const medicineSnapshots = await Promise.all(medicineRefs.map(ref => transaction.get(ref)));
  const medicines = new Map(medicineSnapshots.map(snapshot => [snapshot.id, snapshot.data() ?? {}]));
  const batchStates = new Map<string, BatchState>();
  for (const states of batchReferences.values()) {
    const snapshots = await Promise.all(states.map(state => transaction.get(state.ref)));
    snapshots.forEach((snapshot, index) => {
      if (snapshot.exists()) {
        batchStates.set(snapshot.id, {...states[index], data: snapshot.data() ?? {}});
      }
    });
  }

  const totalPaise = items.reduce((sum, item) => sum + paise(item.pricePerUnit) * item.soldQuantity, 0);
  const paidNow = input.paymentMode === 'paid' ? totalPaise : input.paymentMode === 'credit' ? 0 : paise(input.amountPaidNow);
  if (!Number.isInteger(paidNow) || paidNow < 0 || paidNow > totalPaise) {
    throw new Error('Amount paid must be between zero and the bill total.');
  }
  const duePaise = totalPaise - paidNow;
  let customer: Customer | null = null;
  let customerRef: FirebaseFirestoreTypes.DocumentReference | null = null;
  if (duePaise > 0) {
    if (!input.customerId || !input.customerPhone?.trim()) {
      throw new Error('Select a customer with phone number for Khatha.');
    }
    customerRef = db.doc(shopPath(getShopId(), 'customers', input.customerId));
    const customerSnapshot = await transaction.get(customerRef);
    if (!customerSnapshot.exists()) {
      throw new Error('Khatha customer was not found.');
    }
    customer = {id: customerSnapshot.id, ...(customerSnapshot.data() as Omit<Customer, 'id'>)};
  }

  const allocationsByLine = new Map<number, BatchAllocation[]>();
  const changedBatches = new Map<string, BatchState>();
  const batchStockBefore = new Map<string, number>();
  for (const [medicineId, lines] of grouped) {
    const medicine = medicines.get(medicineId);
    if (!medicine) {
      throw new Error(`Medicine ${medicineId} was not found.`);
    }
    const states = (batchReferences.get(medicineId) ?? []).map(state => batchStates.get(state.id)).filter(Boolean) as BatchState[];
    states.sort((left, right) => String(left.data.expiryDate ?? '9999-12-31').localeCompare(String(right.data.expiryDate ?? '9999-12-31')));
    let availableTotal = 0;
    for (const state of states) {
      if (String(state.data.expiryDate ?? '') < getTodayStr()) continue;
      availableTotal += Number(state.data.availableBaseUnits ?? 0);
    }
    const demand = lines.reduce((sum, item) => sum + item.baseUnitsDeducted, 0);
    if (demand > availableTotal) {
      throw new Error(`Only ${availableTotal} loose unit(s) are available for ${medicine.name}.`);
    }
    for (const [lineIndex, item] of items.entries()) {
      if (item.medicineId !== medicineId) continue;
      let remaining = item.baseUnitsDeducted;
      const lineAllocations: BatchAllocation[] = [];
      const candidates = item.selectedBatchId
        ? states.filter(state => state.id === item.selectedBatchId)
        : states;
      for (const state of candidates) {
        if (remaining <= 0) break;
        if (String(state.data.expiryDate ?? '') < getTodayStr()) continue;
        const available = Number(state.data.availableBaseUnits ?? 0);
        const used = Math.min(available, remaining);
        if (used <= 0) continue;
        if (!batchStockBefore.has(state.id)) {
          batchStockBefore.set(state.id, available);
        }
        state.data.availableBaseUnits = available - used;
        changedBatches.set(state.id, state);
        lineAllocations.push({batchId: state.id, batchNo: String(state.data.batchNo ?? ''), baseUnits: used, unitPricePaise: paise(item.pricePerUnit)});
        remaining -= used;
      }
      if (remaining > 0) {
        throw new Error(`Selected batch for ${item.medicineName} does not have enough stock.`);
      }
      allocationsByLine.set(lineIndex, lineAllocations);
    }
  }

  const saleRef = db.doc(shopPath(getShopId(), 'sales', operation.id));
  const saleLines: Array<{ref: FirebaseFirestoreTypes.DocumentReference; data: Record<string, any>}> = [];
  let remainingPaid = paidNow;
  for (const [index, item] of items.entries()) {
    const lineTotalPaise = paise(item.pricePerUnit) * item.soldQuantity;
    const linePaid = Math.min(lineTotalPaise, remainingPaid);
    remainingPaid -= linePaid;
    const lineDue = lineTotalPaise - linePaid;
    const lineRef = db.doc(shopPath(getShopId(), 'saleLines', `${operation.id}-${index}`));
    const allocations = allocationsByLine.get(index) ?? [];
    saleLines.push({
      ref: lineRef,
      data: {
        id: lineRef.id,
        saleId: operation.id,
        shopId: getShopId(),
        medicineId: item.medicineId,
        medicineName: item.medicineName,
        soldUnitType: item.soldUnitType,
        soldQuantity: item.soldQuantity,
        baseUnits: item.baseUnitsDeducted,
        unitPricePaise: paise(item.pricePerUnit),
        totalPaise: lineTotalPaise,
        duePaise: lineDue,
        returnedBaseUnits: 0,
        allocations,
      },
    });
  }

  const customerBalance = customer ? Number((customer.currentBalance + amountFromPaise(duePaise)).toFixed(2)) : 0;
  transaction.set(saleRef, {
    id: operation.id,
    shopId: getShopId(),
    transactionId: operation.id,
    paymentMode: input.paymentMode,
    paymentMethod: input.paymentMethod,
    paymentStatus: duePaise > 0 ? 'pending' : 'paid',
    totalPaise,
    totalAmount: amountFromPaise(totalPaise),
    amountPaid: amountFromPaise(paidNow),
    dueAmount: amountFromPaise(duePaise),
    customerId: customer?.id ?? '',
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone?.trim() ?? '',
    saleDateStr: getTodayStr(),
    createdAt: firestore.FieldValue.serverTimestamp(),
    operationId: operation.id,
  }, {merge: false});
  for (const line of saleLines) {
    transaction.set(line.ref, line.data, {merge: false});
  }
  for (const [, state] of changedBatches) {
    transaction.set(state.ref, {...state.data, shopId: getShopId(), updatedAt: firestore.FieldValue.serverTimestamp()}, {merge: true});
  }
  for (const [batchId, state] of changedBatches) {
    const before = batchStockBefore.get(batchId) ?? Number(state.data.availableBaseUnits ?? 0);
    const after = Number(state.data.availableBaseUnits ?? 0);
    const allocation = [...allocationsByLine.values()]
      .flat()
      .find(item => item.batchId === batchId);
    const movementRef = db.doc(shopPath(getShopId(), 'inventoryMovements', `${operation.id}-${batchId}`));
    transaction.set(movementRef, {
      id: movementRef.id,
      shopId: getShopId(),
      type: 'sale',
      medicineId: state.data.medicineId,
      medicineName: state.data.medicineName,
      batchId,
      batchNo: String(state.data.batchNo ?? allocation?.batchNo ?? ''),
      quantityBaseUnits: after - before,
      stockBefore: before,
      stockAfter: after,
      referenceType: 'sale',
      referenceId: operation.id,
      reason: 'Sale checkout',
      operatorName: input.collectorName.trim() || 'Owner',
      occurredAt: firestore.FieldValue.serverTimestamp(),
      operationId: operation.id,
    }, {merge: false});
  }
  for (const [medicineId, lines] of grouped) {
    const medicine = medicines.get(medicineId) ?? {};
    const demand = lines.reduce((sum, item) => sum + item.baseUnitsDeducted, 0);
    const currentStock = Number(medicine.currentStockBaseUnits ?? 0);
    transaction.set(db.doc(shopPath(getShopId(), 'medicines', medicineId)), {shopId: getShopId(), currentStockBaseUnits: currentStock - demand, updated_at: firestore.FieldValue.serverTimestamp()}, {merge: true});
  }
  if (customer && customerRef) {
    transaction.set(customerRef, {shopId: getShopId(), currentBalance: customerBalance, updatedAt: firestore.FieldValue.serverTimestamp()}, {merge: true});
    
    const khathaRef = db.doc(shopPath(getShopId(), 'khathaTransactions', operation.id));
    const itemsText = items.map(item => item.medicineName).slice(0, 3).join(', ') + (items.length > 3 ? '...' : '');
    
    const totalAmountVal = amountFromPaise(totalPaise);
    const amountPaidVal = amountFromPaise(paidNow);
    const dueAmountVal = amountFromPaise(duePaise);
    const noteText = amountPaidVal > 0
      ? `Part Paid: Paid ₹${amountPaidVal.toFixed(2)} of ₹${totalAmountVal.toFixed(2)}. Bal: ₹${dueAmountVal.toFixed(2)} (${itemsText})`
      : `Credit sale: ₹${dueAmountVal.toFixed(2)} (${itemsText})`;

    transaction.set(khathaRef, {
      id: operation.id,
      shopId: getShopId(),
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone ?? '',
      type: 'credit-sale',
      amount: dueAmountVal,
      amountPaise: duePaise,
      balanceAfter: customerBalance,
      balanceAfterPaise: paise(customerBalance),
      amountPaid: amountPaidVal,
      totalAmount: totalAmountVal,
      note: noteText,
      reference: operation.id,
      collectorName: input.collectorName?.trim() || 'Owner',
      allocations: saleLines.map(line => ({
        saleId: operation.id,
        billId: operation.id,
        amount: amountFromPaise(line.data.duePaise),
      })),
      occurredAt: firestore.FieldValue.serverTimestamp(),
      createdAt: firestore.FieldValue.serverTimestamp(),
      operationId: operation.id,
    }, {merge: false});
  }
  return {saleId: operation.id, totalPaise};
}

export const transactionalSaleService = {checkoutCart};
