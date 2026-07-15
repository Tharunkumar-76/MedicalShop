import {
  commitWrites,
  getDocument,
  newDocumentPath,
  nowTimestamp,
  queryDocuments,
  type CommitWrite,
} from '../firebase/firestoreRest';
import type {
  Customer,
  Medicine,
  MedicineBatch,
  PaymentMethod,
  ReturnCondition,
  ReturnRecord,
  ReturnStatus,
  Sale,
} from '../types';
import {formatStockDisplay, getTodayStr} from '../utils/helpers';
import {calculateCustomerReturnFinancials} from '../utils/returns';
import {getFirebaseErrorMessage} from '../utils/errors';
import {createMovementWrite} from './inventoryMovementService';
import {createKhathaWrite} from './customerService';
import {confirmSupplierReturn} from './transactionalSupplierReturnService';

const RETURNS = 'returns';
const SALES = 'sales';
const MEDICINES = 'medicines';
const CUSTOMERS = 'customers';

function withId<T>(document: {id: string; data: Omit<T, 'id'>}): T {
  return {id: document.id, ...document.data} as T;
}

function errorMessage(error: unknown): string {
  return getFirebaseErrorMessage(error);
}

function requireQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Return quantity must be a positive number of loose units.');
  }
}

async function loadMedicine(id: string): Promise<Medicine> {
  const document = await getDocument<Omit<Medicine, 'id'>>(MEDICINES, id);
  if (!document) {
    throw new Error('Medicine was not found.');
  }
  return withId<Medicine>(document);
}

async function findBatch(
  medicineId: string,
  batchId?: string,
  batchNo?: string,
): Promise<{id: string; path: string; data: Omit<MedicineBatch, 'id'>} | null> {
  if (batchId) {
    const document = await getDocument<Omit<MedicineBatch, 'id'>>(
      `${MEDICINES}/${medicineId}/batches`,
      batchId,
    );
    return document;
  }
  const documents = await queryDocuments<Omit<MedicineBatch, 'id'>>(
    `${MEDICINES}/${medicineId}/batches`,
    {limit: 100},
  );
  return documents.find(document => document.data.batchNo === batchNo) ?? null;
}

export async function createCustomerReturn(input: {
  saleId: string;
  quantityBaseUnits: number;
  condition: ReturnCondition;
  reason: string;
  refundMethod: PaymentMethod | 'khatha-adjustment' | 'original';
  operatorName: string;
}): Promise<ReturnRecord> {
  try {
    requireQuantity(input.quantityBaseUnits);
    if (!input.reason.trim()) {
      throw new Error('Return reason is required.');
    }
    const selectedLineDocument = await getDocument<Record<string, any>>('saleLines', input.saleId);
    const sourceSaleId = selectedLineDocument?.data.saleId ?? input.saleId;
    const saleDocument = await getDocument<Omit<Sale, 'id'>>(SALES, sourceSaleId);
    if (!saleDocument) {
      throw new Error('Original sale was not found.');
    }
    const sale = {...withId<Sale>(saleDocument), ...(selectedLineDocument ? selectedLineDocument.data : {}), id: input.saleId, sourceSaleId: String(sourceSaleId)} as Sale;
    const originallySold = sale.baseUnitsDeducted ?? Number(selectedLineDocument?.data.baseUnits ?? 0);
    const alreadyReturned = selectedLineDocument ? Number(selectedLineDocument.data.returnedBaseUnits ?? 0) : (sale.returnedBaseUnits ?? 0);
    const refundable = Math.max(0, originallySold - alreadyReturned);
    if (input.quantityBaseUnits > refundable) {
      throw new Error(`Only ${refundable} loose unit(s) can still be returned.`);
    }
    const medicineId = sale.medicineId ;
    if (!medicineId) {
      throw new Error('Original sale has no medicine reference.');
    }
    const medicine = await loadMedicine(medicineId);
    const exactAllocation = sale.batchAllocations?.[0];
    const batch = await findBatch(
      medicineId,
      exactAllocation?.batchId,
      exactAllocation?.batchNo ?? (sale.batchNo ?? '').split(',')[0]?.trim(),
    );
    const currentStock = medicine.currentStockBaseUnits ?? 0;
    const batchExpired = Boolean(
      batch?.data.expiryDate && batch.data.expiryDate < getTodayStr(),
    );
    const resalable = input.condition === 'resalable' && !batchExpired;
    const nextStock = currentStock + (resalable ? input.quantityBaseUnits : 0);
    const financials = calculateCustomerReturnFinancials({
      saleTotal: selectedLineDocument ? Number(selectedLineDocument.data.totalPaise ?? 0) / 100 : (sale.totalAmount ?? 0),
      originallySoldBaseUnits: originallySold,
      alreadyReturnedBaseUnits: alreadyReturned,
      returningBaseUnits: input.quantityBaseUnits,
      currentDue: sale.dueAmount ?? 0,
    });
    const proportionalValue = financials.returnValue;
    const dueReduction = financials.dueReduction;
    const cashRefund = financials.cashRefund;
    const nextDue = financials.nextDue;
    const returnedBaseUnits = alreadyReturned + input.quantityBaseUnits;
    const timestamp = nowTimestamp();
    const returnPath = newDocumentPath(RETURNS);
    const returnId = returnPath.split('/').pop() ?? returnPath;
    const unitsPerStrip = medicine.units_per_strip ?? 1;
    const stripsPerBox = medicine.strips_per_box ?? 1;
    const writes: CommitWrite[] = [
      {
        type: 'set',
        path: saleDocument.path,
        data: {
          ...withId<Sale>(saleDocument),
          returnedBaseUnits,
          returnedAmount: Number(((sale.returnedAmount ?? 0) + proportionalValue).toFixed(2)),
          refundableBaseUnits: financials.refundableBaseUnitsAfter,
          isReturned: returnedBaseUnits >= originallySold,
          returnedAt: timestamp,
          dueAmount: nextDue,
          paymentStatus: nextDue <= 0 ? 'paid' : 'pending',
        },
      },
      {
        type: 'set',
        path: `${MEDICINES}/${medicine.id}`,
        data: {
          ...medicine,
          currentStockBaseUnits: nextStock,
          currentStockDisplay: formatStockDisplay(nextStock, unitsPerStrip, stripsPerBox),
          updated_at: timestamp,
        },
      },
      {
        type: 'set',
        path: returnPath,
        data: {
          type: 'customer',
          status: 'settled',
          medicineId: medicine.id,
          medicineName: medicine.name,
          batchId: batch?.id,
          batchNo: batch?.data.batchNo ?? sale.batchNo ?? '',
          quantityBaseUnits: input.quantityBaseUnits,
          condition: input.condition,
          reason: input.reason.trim(),
          sourceSaleId: sale.id,
          customerId: sale.customerId,
          customerName: sale.customerName ?? '',
          customerPhone: sale.customerPhone ?? '',
          refundMethod: dueReduction > 0 && cashRefund <= 0
            ? 'khatha-adjustment'
            : input.refundMethod,
          refundAmount: cashRefund,
          expectedCredit: 0,
          settledAmount: cashRefund,
          operatorName: input.operatorName.trim() || 'Owner',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      },
    ];

    if (selectedLineDocument) {
      writes.push({
        type: 'set',
        path: selectedLineDocument.path,
        data: {
          ...selectedLineDocument.data,
          returnedBaseUnits: (selectedLineDocument.data.returnedBaseUnits ?? 0) + input.quantityBaseUnits,
          refundableBaseUnits: Math.max(0, (selectedLineDocument.data.baseUnits ?? 0) - ((selectedLineDocument.data.returnedBaseUnits ?? 0) + input.quantityBaseUnits)),
        },
      });
    }

    if (batch) {
      writes.push({
        type: 'set',
        path: batch.path,
        data: {
          ...batch.data,
          availableBaseUnits:
            (batch.data.availableBaseUnits ?? 0) +
            (resalable ? input.quantityBaseUnits : 0),
          quarantinedBaseUnits:
            (batch.data.quarantinedBaseUnits ?? 0) +
            (resalable ? 0 : input.quantityBaseUnits),
          updatedAt: timestamp,
        },
      });
    }

    const movement = createMovementWrite({
      type: 'customer-return',
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchId: batch?.id,
      batchNo: batch?.data.batchNo,
      quantityBaseUnits: input.quantityBaseUnits,
      stockBefore: currentStock,
      stockAfter: nextStock,
      referenceType: 'customer-return',
      referenceId: returnId,
      reason: input.reason.trim(),
      operatorName: input.operatorName,
    });
    writes.push(movement.write);

    if (dueReduction > 0 && sale.customerId) {
      const customerDocument = await getDocument<Omit<Customer, 'id'>>(
        CUSTOMERS,
        sale.customerId,
      );
      if (customerDocument) {
        const customer = withId<Customer>(customerDocument);
        const balanceAfter = Math.max(
          0,
          Number((customer.currentBalance - dueReduction).toFixed(2)),
        );
        const khatha = createKhathaWrite({
          customer,
          type: 'adjustment',
          amount: -dueReduction,
          balanceAfter,
          note: `Customer return: ${medicine.name}`,
          reference: returnId,
          collectorName: input.operatorName,
          allocations: [{
            saleId: sale.id,
            billId: sale.transactionId ?? sale.id,
            amount: dueReduction,
          }],
        });
        writes.push(khatha.write, {
          type: 'set',
          path: customerDocument.path,
          data: {...customer, currentBalance: balanceAfter, updatedAt: timestamp},
        });
      }
    }

    await commitWrites(writes);
    return {
      id: returnId,
      type: 'customer',
      status: 'settled',
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchId: batch?.id,
      batchNo: batch?.data.batchNo,
      quantityBaseUnits: input.quantityBaseUnits,
      condition: input.condition,
      reason: input.reason.trim(),
      sourceSaleId: sale.id,
      customerId: sale.customerId,
      customerName: sale.customerName ?? '',
      customerPhone: sale.customerPhone ?? '',
      refundMethod: input.refundMethod,
      refundAmount: cashRefund,
      expectedCredit: 0,
      settledAmount: cashRefund,
      operatorName: input.operatorName,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  } catch (error) {
    throw new Error(`Customer return failed: ${errorMessage(error)}`);
  }
}

export async function createSupplierReturn(input: {
  medicineId: string;
  batchId: string;
  quantityBaseUnits: number;
  reason: string;
  expectedCredit: number;
  creditNoteReference?: string;
  operatorName: string;
  status?: ReturnStatus;
}): Promise<ReturnRecord> {
  try {
    requireQuantity(input.quantityBaseUnits);
    if (!input.reason.trim()) {
      throw new Error('Supplier return reason is required.');
    }
    const medicine = await loadMedicine(input.medicineId);
    const batch = await findBatch(input.medicineId, input.batchId);
    if (!batch) {
      throw new Error('Medicine batch was not found.');
    }
    const available = batch.data.availableBaseUnits ?? 0;
    if (input.quantityBaseUnits > available) {
      throw new Error(`Only ${available} loose unit(s) are available in this batch.`);
    }
    const currentStock = medicine.currentStockBaseUnits ?? 0;
    const nextStock = currentStock - input.quantityBaseUnits;
    const timestamp = nowTimestamp();
    const returnPath = newDocumentPath(RETURNS);
    const returnId = returnPath.split('/').pop() ?? returnPath;
    const status = input.status ?? 'draft';
    if (status === 'draft') {
      const draft: ReturnRecord = {
        id: returnId,
        type: 'supplier',
        status,
        medicineId: medicine.id,
        medicineName: medicine.name,
        batchId: batch.id,
        batchNo: batch.data.batchNo,
        quantityBaseUnits: input.quantityBaseUnits,
        condition: 'damaged',
        reason: input.reason.trim(),
        sourcePurchaseId: batch.data.invoiceId,
        distributorId: batch.data.distributorId,
        distributorName: batch.data.distributorName,
        refundAmount: 0,
        expectedCredit: Math.max(0, input.expectedCredit),
        settledAmount: 0,
        creditNoteReference: input.creditNoteReference?.trim() || '',
        operatorName: input.operatorName.trim() || 'Owner',
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await commitWrites([{type: 'set', path: returnPath, data: {...draft}}]);
      return draft;
    }
    const movement = createMovementWrite({
      type: 'supplier-return',
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchId: batch.id,
      batchNo: batch.data.batchNo,
      quantityBaseUnits: -input.quantityBaseUnits,
      stockBefore: currentStock,
      stockAfter: nextStock,
      referenceType: 'supplier-return',
      referenceId: returnId,
      reason: input.reason.trim(),
      operatorName: input.operatorName,
    });
    const unitsPerStrip = medicine.units_per_strip ?? 1;
    const stripsPerBox = medicine.strips_per_box ?? 1;
    await commitWrites([
      {
        type: 'set',
        path: `${MEDICINES}/${medicine.id}`,
        data: {
          ...medicine,
          currentStockBaseUnits: nextStock,
          currentStockDisplay: formatStockDisplay(nextStock, unitsPerStrip, stripsPerBox),
          updated_at: timestamp,
        },
      },
      {
        type: 'set',
        path: batch.path,
        data: {
          ...batch.data,
          availableBaseUnits: available - input.quantityBaseUnits,
          returnedBaseUnits:
            (batch.data.returnedBaseUnits ?? 0) + input.quantityBaseUnits,
          updatedAt: timestamp,
        },
      },
      {
        type: 'set',
        path: returnPath,
        data: {
          type: 'supplier',
          status,
          medicineId: medicine.id,
          medicineName: medicine.name,
          batchId: batch.id,
          batchNo: batch.data.batchNo,
          quantityBaseUnits: input.quantityBaseUnits,
          condition: 'damaged',
          reason: input.reason.trim(),
          sourcePurchaseId: batch.data.invoiceId,
          distributorId: batch.data.distributorId,
          distributorName: batch.data.distributorName,
          refundAmount: 0,
          expectedCredit: Math.max(0, input.expectedCredit),
          settledAmount: 0,
          creditNoteReference: input.creditNoteReference?.trim() || '',
          operatorName: input.operatorName.trim() || 'Owner',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      },
      movement.write,
    ]);
    return {
      id: returnId,
      type: 'supplier',
      status,
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchId: batch.id,
      batchNo: batch.data.batchNo,
      quantityBaseUnits: input.quantityBaseUnits,
      condition: 'damaged',
      reason: input.reason.trim(),
      sourcePurchaseId: batch.data.invoiceId,
      distributorId: batch.data.distributorId,
      distributorName: batch.data.distributorName,
      refundAmount: 0,
      expectedCredit: input.expectedCredit,
      settledAmount: 0,
      creditNoteReference: input.creditNoteReference,
      operatorName: input.operatorName,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  } catch (error) {
    throw new Error(`Supplier return failed: ${errorMessage(error)}`);
  }
}

export async function getReturns(type?: 'customer' | 'supplier'): Promise<ReturnRecord[]> {
  const documents = await queryDocuments<Omit<ReturnRecord, 'id'>>(RETURNS, {
    filters: type ? [{field: 'type', op: 'EQUAL', value: type}] : undefined,
    limit: 300,
  });
  return documents.map(document => withId<ReturnRecord>(document));
}

export async function updateSupplierReturnStatus(input: {
  returnId: string;
  status: ReturnStatus;
  settledAmount?: number;
  creditNoteReference?: string;
}): Promise<void> {
  const document = await getDocument<Omit<ReturnRecord, 'id'>>(RETURNS, input.returnId);
  if (!document || document.data.type !== 'supplier') {
    throw new Error('Supplier return was not found.');
  }
  if (
    input.settledAmount !== undefined &&
    (!Number.isFinite(input.settledAmount) || input.settledAmount < 0)
  ) {
    throw new Error('Settled amount must be zero or more.');
  }
  if (input.status === 'sent' && document.data.status === 'draft') {
    await confirmSupplierReturn({returnId: input.returnId, operatorName: 'Owner'});
    if (input.settledAmount === undefined && !input.creditNoteReference) return;
  }
  await commitWrites([
    {
      type: 'set',
      path: document.path,
      data: {
        ...document.data,
        status: input.status,
        settledAmount: input.settledAmount ?? document.data.settledAmount,
        creditNoteReference:
          input.creditNoteReference?.trim() ?? document.data.creditNoteReference ?? '',
        updatedAt: nowTimestamp(),
      },
    },
  ]);
}

export const returnService = {
  createCustomerReturn,
  createSupplierReturn,
  getReturns,
  updateSupplierReturnStatus,
};
