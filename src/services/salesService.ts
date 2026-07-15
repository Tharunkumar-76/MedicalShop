import {
  commitWrites,
  getDocument,
  newDocumentPath,
  nowTimestamp,
  queryDocuments,
  type CommitWrite,
} from '../firebase/firestoreRest';
import type {
  CartItem,
  CartCheckoutInput,
  Customer,
  Medicine,
  MedicineBatch,
  Sale,
  SalesPeriod,
  TopMedicine,
  UnitAwareSaleInput,
} from '../types';
import {
  baseUnitsForSale,
  formatStockDisplay,
  getDateStr,
  getTodayStr,
} from '../utils/helpers';
import {getFirebaseErrorMessage} from '../utils/errors';
import {filterBySearchScore} from '../utils/search';
import {createMovementWrite} from './inventoryMovementService';
import {createKhathaWrite, receivePayment} from './customerService';
import {createCustomerReturn} from './returnService';

const SALES = 'sales';
const MEDICINES = 'medicines';
const LEGACY_BATCH_ID = 'legacy-stock';
const CUSTOMERS = 'customers';

function withSaleId(document: {id: string; data: Omit<Sale, 'id'>}): Sale {
  return {
    id: document.id,
    ...document.data,
  };
}

function getTimeStringFromTimestamp(ts: any): string {
  if (!ts) return '00:00:00';
  let date: Date;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof ts.toDate === 'function') {
    date = ts.toDate();
  } else if (typeof ts === 'object' && ts !== null && typeof ts._seconds === 'number') {
    date = new Date(ts._seconds * 1000);
  } else if (typeof ts === 'string') {
    date = new Date(ts);
  } else {
    return '00:00:00';
  }
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function errorMessage(error: unknown): string {
  return getFirebaseErrorMessage(error);
}

function saleAmount(sale: Sale): number {
  return sale.totalAmount ?? 0;
}

function saleUnits(sale: Sale): number {
  return sale.baseUnitsDeducted ?? 0;
}

function saleMedicineName(sale: Sale): string {
  return sale.medicineName ?? 'Unknown medicine';
}

function startDateForPeriod(period: SalesPeriod): string {
  if (typeof period === 'number') {
    if (!Number.isInteger(period) || period < 1) {
      throw new Error('A numeric sales period must be at least one day.');
    }

    return getDateStr(period - 1);
  }

  switch (period) {
    case 'today':
      return getTodayStr();
    case 'week':
      return getDateStr(6);
    case 'month':
      return getDateStr(29);
  }
}

async function loadMedicine(medicineId: string): Promise<{
  medicine: Medicine;
  updateTime?: string;
}> {
  const document = await getDocument<Omit<Medicine, 'id'>>(
    MEDICINES,
    medicineId,
  );

  if (!document) {
    throw new Error('Medicine does not exist.');
  }

  return {medicine: {id: document.id, ...document.data}, updateTime: document.updateTime};
}

async function loadBatches(medicineId: string): Promise<
  Array<{
    id: string;
    path: string;
    updateTime?: string;
    data: Omit<MedicineBatch, 'id'>;
  }>
> {
  const documents = await queryDocuments<Omit<MedicineBatch, 'id'>>(`${MEDICINES}/${medicineId}/batches`, {
    limit: 50,
  });

  return documents
    .filter(
      document =>
        (document.data.availableBaseUnits ?? 0) > 0 &&
        (!document.data.expiryDate || document.data.expiryDate >= getTodayStr()),
    )
    .sort((left, right) =>
      (left.data.expiryDate || '9999-12-31').localeCompare(
        right.data.expiryDate || '9999-12-31',
      ),
    );
}

async function buildLegacyBatchIfNeeded(
  medicine: Medicine,
  availableBaseUnits: number,
): Promise<{
  id: string;
  path: string;
  updateTime?: string;
  data: Omit<MedicineBatch, 'id'>;
} | null> {
  if (availableBaseUnits <= 0) {
    return null;
  }
  const realBatches = await queryDocuments<Omit<MedicineBatch, 'id'>>(
    `${MEDICINES}/${medicine.id}/batches`,
    {limit: 1},
  );
  if (realBatches.length > 0) {
    return null;
  }

  const legacyDocument = await getDocument<Omit<MedicineBatch, 'id'>>(
    `${MEDICINES}/${medicine.id}/batches`,
    LEGACY_BATCH_ID,
  );
  const unitsPerStrip = Math.max(1, medicine.units_per_strip ?? 1);
  const stripsPerBox = Math.max(1, medicine.strips_per_box ?? 1);
  const timestamp = nowTimestamp();
  const data: Omit<MedicineBatch, 'id'> = {
    ...(legacyDocument?.data ?? {}),
    medicineId: medicine.id,
    medicineName: medicine.name,
    distributorId: 'manual-stock',
    distributorName: 'Manual Stock',
    invoiceId: 'manual-stock',
    invoiceNumber: 'Manual Stock',
    batchNo: medicine.batch_no || 'Manual Stock',
    expiryDate: medicine.expiry_date || '9999-12-31',
    pack: medicine.pack ?? '',
    unitsPerStrip,
    stripsPerBox,
    purchasedQty: legacyDocument?.data.purchasedQty ?? availableBaseUnits,
    freeQty: legacyDocument?.data.freeQty ?? 0,
    totalBaseUnits:
      (legacyDocument?.data.totalBaseUnits ?? 0) > 0
        ? legacyDocument?.data.totalBaseUnits ?? availableBaseUnits
        : availableBaseUnits,
    availableBaseUnits:
      (legacyDocument?.data.availableBaseUnits ?? 0) + availableBaseUnits,
    rate: medicine.purchase_price ?? 0,
    amount: 0,
    mrp: medicine.mrp ?? 0,
    gstPercent: 0,
    discountPercent: 0,
    purchaseDate: medicine.created_at instanceof Date
      ? medicine.created_at.toISOString().slice(0, 10)
      : getTodayStr(),
    createdAt: legacyDocument?.data.createdAt ?? timestamp,
    updatedAt: timestamp,
  };

  return {
    id: LEGACY_BATCH_ID,
    path: `${MEDICINES}/${medicine.id}/batches/${LEGACY_BATCH_ID}`,
    updateTime: legacyDocument?.updateTime,
    data,
  };
}

function getFormattedTime24(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

export async function getBatchesForMedicine(medicineId: string): Promise<
  Array<{
    id: string;
    batchNo: string;
    expiryDate: string;
    availableBaseUnits: number;
    path: string;
  }>
> {
  try {
    const {medicine} = await loadMedicine(medicineId);
    const loadedBatches = await loadBatches(medicineId);
    const currentStock = medicine.currentStockBaseUnits ?? 0;
    const loadedBatchAvailable = loadedBatches.reduce(
      (sum, batch) => sum + (batch.data.availableBaseUnits ?? 0),
      0,
    );
    const missingBatchUnits = Math.max(0, currentStock - loadedBatchAvailable);
    const legacyBatch = await buildLegacyBatchIfNeeded(
      medicine,
      missingBatchUnits,
    );
    
    const allBatches = legacyBatch
      ? [...loadedBatches, legacyBatch]
      : loadedBatches;
      
    return allBatches.map(b => ({
      id: b.id,
      batchNo: b.data.batchNo,
      expiryDate: b.data.expiryDate,
      availableBaseUnits: b.data.availableBaseUnits,
      path: b.path,
    })).sort((left, right) =>
      (left.expiryDate || '9999-12-31').localeCompare(right.expiryDate || '9999-12-31')
    );
  } catch {
    return [];
  }
}

export async function logUnitAwareSale(
  input: UnitAwareSaleInput,
): Promise<Sale> {
  try {
    if (!Number.isInteger(input.soldQuantity) || input.soldQuantity <= 0) {
      throw new Error('Sale quantity must be a positive whole number.');
    }

    if (!Number.isFinite(input.pricePerUnit) || input.pricePerUnit < 0) {
      throw new Error('Selling price must be a non-negative number.');
    }

    const {medicine, updateTime} = await loadMedicine(input.medicine.id);
    const unitsPerStrip =
      medicine.units_per_strip ?? input.medicine.units_per_strip ?? 1;
    const stripsPerBox =
      medicine.strips_per_box ?? input.medicine.strips_per_box ?? 1;
    const baseUnitsDeducted = baseUnitsForSale(
      input.soldUnitType,
      input.soldQuantity,
      unitsPerStrip,
      stripsPerBox,
    );
    const currentStock =
      medicine.currentStockBaseUnits ?? 0;

    if (baseUnitsDeducted > currentStock) {
      throw new Error(`Only ${currentStock} loose unit(s) are available.`);
    }

    const loadedBatches = await loadBatches(medicine.id);
    const loadedBatchAvailable = loadedBatches.reduce(
      (sum, batch) => sum + (batch.data.availableBaseUnits ?? 0),
      0,
    );
    const missingBatchUnits = Math.max(0, currentStock - loadedBatchAvailable);
    const legacyBatch = await buildLegacyBatchIfNeeded(
      medicine,
      missingBatchUnits,
    );
    const batches = legacyBatch
      ? [...loadedBatches, legacyBatch].sort((left, right) =>
          (left.data.expiryDate || '9999-12-31').localeCompare(
            right.data.expiryDate || '9999-12-31',
          ),
        )
      : loadedBatches;

    const batchesToDeductFrom = input.selectedBatchId
      ? batches.filter(b => b.id === input.selectedBatchId)
      : batches;

    if (input.selectedBatchId && batchesToDeductFrom.length === 0) {
      throw new Error('Selected batch not found or unavailable.');
    }

    let remaining = baseUnitsDeducted;
    const writes: CommitWrite[] = [];
    const touchedBatches: Array<{
      batchNo: string;
      distributorId: string;
      distributorName: string;
    }> = [];

    for (const batch of batchesToDeductFrom) {
      if (remaining <= 0) {
        break;
      }

      const available = batch.data.availableBaseUnits ?? 0;
      const deduct = Math.min(available, remaining);

      writes.push({
        type: 'set',
        path: batch.path,
        data: {
          ...batch.data,
          availableBaseUnits: available - deduct,
          updatedAt: nowTimestamp(),
        },
        updateTime: batch.updateTime,
      });
      touchedBatches.push({
        batchNo: batch.data.batchNo,
        distributorId: batch.data.distributorId,
        distributorName: batch.data.distributorName,
      });
      remaining -= deduct;
    }

    if (remaining > 0) {
      if (input.selectedBatchId) {
        throw new Error(
          `Not enough stock in the selected batch. Only ${batchesToDeductFrom[0]?.data.availableBaseUnits ?? 0} loose unit(s) available.`,
        );
      }
      throw new Error(
        'Not enough batch stock is available. Add stock batch details first.',
      );
    }

    const nextStock = currentStock - baseUnitsDeducted;
    const salePath = newDocumentPath(SALES);
    const firstBatch = touchedBatches[0];
    const timeStr = getFormattedTime24();
    const transactionId = newDocumentPath(SALES).split('/').pop() ?? 'txn-' + Date.now();
    
    const paymentMode = input.paymentMode || 'paid';
    const paymentStatus = (paymentMode === 'credit' ? 'pending' : 'paid') as 'pending' | 'paid';
    const totalAmt = input.pricePerUnit * input.soldQuantity;

    const saleData = {
      medicineId: medicine.id,
      medicineName: medicine.name,
      soldUnitType: input.soldUnitType,
      soldQuantity: input.soldQuantity,
      baseUnitsDeducted,
      pricePerUnit: input.pricePerUnit,
      totalAmount: totalAmt,
      batchNo: touchedBatches.map(batch => batch.batchNo).join(', '),
      distributorId: firstBatch?.distributorId ?? '',
      distributorName: firstBatch?.distributorName ?? '',
      saleDate: nowTimestamp(),
      saleDateStr: getTodayStr(),
      saleTimeStr: timeStr,
      customerName: input.customerName || '',
      transactionId,
      paymentMode,
      paymentStatus,
      dueAmount: paymentMode === 'credit' ? totalAmt : 0,
      amountPaid: paymentMode === 'credit' ? 0 : totalAmt,
    };

    writes.push({
      type: 'set',
      path: salePath,
      data: saleData,
    });
    writes.push({
      type: 'set',
      path: `${MEDICINES}/${medicine.id}`,
      data: {
        ...medicine,
        currentStockBaseUnits: nextStock,
        currentStockDisplay: formatStockDisplay(
          nextStock,
          unitsPerStrip,
          stripsPerBox,
        ),
        updated_at: nowTimestamp(),
      },
      updateTime,
    });
    const movement = createMovementWrite({
      type: 'sale',
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchId: input.selectedBatchId,
      batchNo: touchedBatches.map(batch => batch.batchNo).join(', '),
      quantityBaseUnits: -baseUnitsDeducted,
      stockBefore: currentStock,
      stockAfter: nextStock,
      referenceType: 'sale',
      referenceId: salePath.split('/').pop() ?? salePath,
      operatorName: 'Owner',
    });
    writes.push(movement.write);

    await commitWrites(writes);

    return {id: salePath.split('/').pop() ?? salePath, ...saleData};
  } catch (error) {
    throw new Error(`Unable to log sale: ${errorMessage(error)}`);
  }
}

export async function logCartSale(
  items: CartItem[],
  checkout: CartCheckoutInput,
): Promise<Sale[]> {
  try {
    if (items.length === 0) {
      throw new Error('Add at least one medicine before checkout.');
    }
    const cartTotal = Number(
      items.reduce((sum, item) => sum + item.pricePerUnit * item.soldQuantity, 0).toFixed(2),
    );
    const paymentMode = checkout.paymentMode;
    const paidNow = paymentMode === 'paid'
      ? cartTotal
      : paymentMode === 'credit'
        ? 0
        : checkout.amountPaidNow;
    if (!Number.isFinite(paidNow) || paidNow < 0 || paidNow > cartTotal) {
      throw new Error('Amount paid must be between zero and the bill total.');
    }
    const totalDue = Number((cartTotal - paidNow).toFixed(2));
    let customer: Customer | null = null;
    if (totalDue > 0) {
      if (!checkout.customerId || !checkout.customerPhone?.trim()) {
        throw new Error('Select a customer with phone number for Khatha.');
      }
      const customerDocument = await getDocument<Omit<Customer, 'id'>>(
        CUSTOMERS,
        checkout.customerId,
      );
      if (!customerDocument) {
        throw new Error('Khatha customer was not found.');
      }
      customer = {id: customerDocument.id, ...customerDocument.data};
    }
    const writes: CommitWrite[] = [];
    const timeStr = getFormattedTime24();
    const transactionId = newDocumentPath(SALES).split('/').pop() ?? 'txn-' + Date.now();
    const salesLogged: Sale[] = [];
    let remainingPaid = paidNow;

    for (const item of items) {
      const {medicine, updateTime} = await loadMedicine(item.medicineId);
      const unitsPerStrip = medicine.units_per_strip ?? 1;
      const stripsPerBox = medicine.strips_per_box ?? 1;
      const baseUnitsDeducted = item.baseUnitsDeducted;
      const currentStock = medicine.currentStockBaseUnits ?? 0;

      if (baseUnitsDeducted > currentStock) {
        throw new Error(`Only ${currentStock} loose unit(s) of ${medicine.name} are available.`);
      }

      const loadedBatches = await loadBatches(medicine.id);
      const loadedBatchAvailable = loadedBatches.reduce(
        (sum, batch) => sum + (batch.data.availableBaseUnits ?? 0),
        0,
      );
      const missingBatchUnits = Math.max(0, currentStock - loadedBatchAvailable);
      const legacyBatch = await buildLegacyBatchIfNeeded(
        medicine,
        missingBatchUnits,
      );
      const batches = legacyBatch
        ? [...loadedBatches, legacyBatch].sort((left, right) =>
            (left.data.expiryDate || '9999-12-31').localeCompare(
              right.data.expiryDate || '9999-12-31',
            ),
          )
        : loadedBatches;

      const batchesToDeductFrom = item.selectedBatchId
        ? batches.filter(b => b.id === item.selectedBatchId)
        : batches;

      if (item.selectedBatchId && batchesToDeductFrom.length === 0) {
        throw new Error(`Selected batch for ${medicine.name} not found or unavailable.`);
      }

      let remaining = baseUnitsDeducted;
      const touchedBatches: Array<{
        batchNo: string;
        distributorId: string;
        distributorName: string;
      }> = [];

      for (const batch of batchesToDeductFrom) {
        if (remaining <= 0) {
          break;
        }

        const available = batch.data.availableBaseUnits ?? 0;
        const deduct = Math.min(available, remaining);

        writes.push({
          type: 'set',
          path: batch.path,
          data: {
            ...batch.data,
            availableBaseUnits: available - deduct,
            updatedAt: nowTimestamp(),
          },
          updateTime: batch.updateTime,
        });
        touchedBatches.push({
          batchNo: batch.data.batchNo,
          distributorId: batch.data.distributorId,
          distributorName: batch.data.distributorName,
        });
        remaining -= deduct;
      }

      if (remaining > 0) {
        if (item.selectedBatchId) {
          throw new Error(
            `Not enough stock in the selected batch for ${medicine.name}. Only ${batchesToDeductFrom[0]?.data.availableBaseUnits ?? 0} loose unit(s) available.`,
          );
        }
        throw new Error(
          `Not enough batch stock is available for ${medicine.name}. Add stock batch details first.`,
        );
      }

      const nextStock = currentStock - baseUnitsDeducted;
      const salePath = newDocumentPath(SALES);
      const firstBatch = touchedBatches[0];
      const totalAmt = item.pricePerUnit * item.soldQuantity;
      const itemPaid = Math.min(totalAmt, remainingPaid);
      remainingPaid = Number((remainingPaid - itemPaid).toFixed(2));
      const itemDue = Number((totalAmt - itemPaid).toFixed(2));
      const paymentStatus = (itemDue > 0 ? 'pending' : 'paid') as 'pending' | 'paid';
      
      const saleData = {
        medicineId: medicine.id,
        medicineName: medicine.name,
        soldUnitType: item.soldUnitType,
        soldQuantity: item.soldQuantity,
        baseUnitsDeducted,
        pricePerUnit: item.pricePerUnit,
        totalAmount: totalAmt,
        batchNo: touchedBatches.map(b => b.batchNo).join(', '),
        distributorId: firstBatch?.distributorId ?? '',
        distributorName: firstBatch?.distributorName ?? '',
        saleDate: nowTimestamp(),
        saleDateStr: getTodayStr(),
        saleTimeStr: timeStr,
        customerId: customer?.id ?? checkout.customerId ?? '',
        customerName: checkout.customerName || '',
        customerPhone: checkout.customerPhone || '',
        transactionId,
        paymentMode,
        paymentStatus,
        paymentMethod: checkout.paymentMethod,
        dueAmount: itemDue,
        amountPaid: itemPaid,
        refundableBaseUnits: baseUnitsDeducted,
      };

      writes.push({
        type: 'set',
        path: salePath,
        data: saleData,
      });

      const movement = createMovementWrite({
        type: 'sale',
        medicineId: medicine.id,
        medicineName: medicine.name,
        batchId: item.selectedBatchId,
        batchNo: touchedBatches.map(b => b.batchNo).join(', '),
        quantityBaseUnits: -baseUnitsDeducted,
        stockBefore: currentStock,
        stockAfter: nextStock,
        referenceType: 'sale',
        referenceId: salePath.split('/').pop() ?? salePath,
        operatorName: checkout.collectorName,
      });
      writes.push(movement.write);

      writes.push({
        type: 'set',
        path: `${MEDICINES}/${medicine.id}`,
        data: {
          ...medicine,
          currentStockBaseUnits: nextStock,
          currentStockDisplay: formatStockDisplay(
            nextStock,
            unitsPerStrip,
            stripsPerBox,
          ),
          updated_at: nowTimestamp(),
        },
        updateTime,
      });

      salesLogged.push({id: salePath.split('/').pop() ?? salePath, ...saleData});
    }

    if (customer && totalDue > 0) {
      const nextBalance = Number((customer.currentBalance + totalDue).toFixed(2));
      const khatha = createKhathaWrite({
        customer,
        type: 'credit-sale',
        amount: totalDue,
        balanceAfter: nextBalance,
        paymentMethod: checkout.paymentMethod,
        note: checkout.note,
        collectorName: checkout.collectorName,
        saleTransactionId: transactionId,
        allocations: salesLogged
          .filter(sale => (sale.dueAmount ?? 0) > 0)
          .map(sale => ({
            saleId: sale.id,
            billId: transactionId,
            amount: sale.dueAmount ?? 0,
          })),
      });
      writes.push(khatha.write, {
        type: 'set',
        path: `${CUSTOMERS}/${customer.id}`,
        data: {...customer, currentBalance: nextBalance, updatedAt: nowTimestamp()},
      });
      for (const write of writes) {
        if (write.type === 'set' && write.path.startsWith(`${SALES}/`)) {
          write.data.khathaTransactionId = khatha.id;
        }
      }
    }

    await commitWrites(writes);
    return salesLogged;
  } catch (error) {
    throw new Error(`Unable to log cart sale: ${errorMessage(error)}`);
  }
}

export async function logSale(
  medicineId: string,
  quantity: number,
  sellingPrice: number,
): Promise<Sale> {
  const {medicine} = await loadMedicine(medicineId);
  return logUnitAwareSale({
    medicine,
    soldUnitType: 'loose',
    soldQuantity: quantity,
    pricePerUnit: sellingPrice,
  });
}

export async function getTodaySales(): Promise<Sale[]> {
  try {
    const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
      filters: [{field: 'saleDateStr', op: 'EQUAL', value: getTodayStr()}],
    });

    return documents.map(withSaleId);
  } catch (error) {
    throw new Error(`Unable to load today's sales: ${errorMessage(error)}`);
  }
}

export async function getWeeklySales(): Promise<Sale[]> {
  try {
    const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
      filters: [
        {
          field: 'saleDateStr',
          op: 'GREATER_THAN_OR_EQUAL',
          value: getDateStr(6),
        },
      ],
      orderBy: [{field: 'saleDateStr'}],
    });

    return documents.map(withSaleId);
  } catch (error) {
    throw new Error(`Unable to load weekly sales: ${errorMessage(error)}`);
  }
}

export interface SaleHistoryFilters {
  startDate?: string;
  endDate?: string;
  medicineName?: string;
  soldUnitType?: string;
  distributorName?: string;
}

export interface SalesHistoryPage {
  sales: Sale[];
  cursor: number | null;
  hasMore: boolean;
}

export async function getSalesHistory(
  filters: SaleHistoryFilters = {},
  cursor: number | null = null,
  limit = 30,
): Promise<SalesHistoryPage> {
  try {
    const queryFilters = [];

    if (filters.startDate) {
      queryFilters.push({
        field: 'saleDateStr',
        op: 'GREATER_THAN_OR_EQUAL' as const,
        value: filters.startDate,
      });
    }
    if (filters.endDate) {
      queryFilters.push({
        field: 'saleDateStr',
        op: 'LESS_THAN_OR_EQUAL' as const,
        value: filters.endDate,
      });
    }

    const hasSearchActive =
      (filters.medicineName?.trim() ?? '') !== '' ||
      (filters.distributorName?.trim() ?? '') !== '' ||
      (filters.soldUnitType?.trim() ?? '') !== '';

    // If searching, load up to 200 to ensure good match coverage, otherwise use pagination page size
    const queryLimit = hasSearchActive ? 200 : limit;
    const offset = hasSearchActive ? 0 : (cursor ?? 0);

    const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
      filters: queryFilters,
      orderBy: [{field: 'saleDateStr', direction: 'DESCENDING'}],
      limit: queryLimit,
      offset,
    });

    const rawHeaders = documents.map(withSaleId);
    const mapped: Sale[] = rawHeaders.filter(header => {
      // Legacy sales do not have operationId or transactionId.
      // For new multi-item sales, we only want their projected lines, not the raw header.
      const isMultiItemSale = !!(header.transactionId || (header as any).operationId);
      return !isMultiItemSale;
    });
    // New transaction sales keep one immutable header and one line per medicine.
    // Project those lines into the existing history shape so returns and reports
    // can address the exact sold line and its recorded batch allocations.
    const headerMap = new Map<string, Sale>(rawHeaders.map(h => [h.id, h]));
    const transactionIds = rawHeaders
      .filter(h => !!(h.transactionId || (h as any).operationId))
      .map(h => h.id);

    let lineDocuments: any[] = [];
    if (transactionIds.length > 0) {
      const chunks = [];
      for (let i = 0; i < transactionIds.length; i += 30) {
        chunks.push(transactionIds.slice(i, i + 30));
      }
      const results = await Promise.all(
        chunks.map(chunk =>
          queryDocuments<Record<string, any>>('saleLines', {
            filters: [{field: 'saleId', op: 'IN', value: chunk}],
            limit: 500,
          })
        )
      );
      lineDocuments = results.flat();
    }

    for (const lineDocument of lineDocuments) {
      const line = lineDocument.data;
      if (!line.saleId || !line.medicineId) continue;
      const header = headerMap.get(String(line.saleId));
      if (!header) continue;
      mapped.push({
        ...header,
        id: lineDocument.id,
        saleLineId: lineDocument.id,
        sourceSaleId: String(line.saleId),
        medicineId: String(line.medicineId),
        medicineName: String(line.medicineName ?? ''),
        soldUnitType: line.soldUnitType,
        soldQuantity: Number(line.soldQuantity ?? 0),
        baseUnitsDeducted: Number(line.baseUnits ?? 0),
        pricePerUnit: Number(line.unitPricePaise ?? 0) / 100,
        totalPaise: Number(line.totalPaise ?? 0),
        totalAmount: Number(line.totalPaise ?? 0) / 100,
        dueAmount: Number(line.duePaise ?? 0) / 100,
        returnedBaseUnits: Number(line.returnedBaseUnits ?? 0),
        refundableBaseUnits: Math.max(0, Number(line.baseUnits ?? 0) - Number(line.returnedBaseUnits ?? 0)),
        batchAllocations: (line.allocations ?? []).map((allocation: any) => ({batchId: allocation.batchId, batchNo: allocation.batchNo, baseUnits: allocation.baseUnits})),
        batchNo: (line.allocations ?? []).map((a: any) => a.batchNo).filter(Boolean).join(', ') || header.batchNo || 'N/A',
        saleTimeStr: header.saleTimeStr ?? getTimeStringFromTimestamp(header.createdAt),
      });
    }
    const medicineQuery = filters.medicineName?.trim().toLowerCase() ?? '';
    const distributorQuery =
      filters.distributorName?.trim().toLowerCase() ?? '';

    const filtered = filterBySearchScore(mapped, medicineQuery, sale => [
      saleMedicineName(sale),
      sale.batchNo,
      sale.distributorName,
      sale.customerName,
      sale.transactionId,
      sale.soldUnitType,
      sale.saleDateStr ,
    ])
      .filter(sale =>
        filters.soldUnitType
          ? sale.soldUnitType === filters.soldUnitType
          : true,
      )
      .filter(
        sale =>
          filterBySearchScore([sale], distributorQuery, item => [
            item.distributorName,
            item.batchNo,
          ]).length > 0,
      );

    if (hasSearchActive) {
      return {
        sales: filtered,
        cursor: null,
        hasMore: false,
      };
    }

    return {
      sales: filtered,
      cursor: documents.length === limit ? offset + limit : null,
      hasMore: documents.length === limit,
    };
  } catch (error) {
    throw new Error(`Unable to load sell history: ${errorMessage(error)}`);
  }
}

export async function payCustomerDues(
  customerName: string,
  paymentAmount: number,
): Promise<void> {
  try {
    if (paymentAmount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }

    const namedCustomers = await queryDocuments<Omit<Customer, 'id'>>(CUSTOMERS, {
      filters: [
        {
          field: 'normalizedName',
          op: 'EQUAL',
          value: customerName.trim().toLowerCase(),
        },
      ],
      limit: 2,
    });
    if (namedCustomers.length > 1) {
      throw new Error('More than one customer has this name. Receive payment from the Khatha customer screen using phone number.');
    }
    if (namedCustomers.length === 1) {
      await receivePayment({
        customerId: namedCustomers[0].id,
        amount: paymentAmount,
        paymentMethod: 'cash',
        collectorName: 'Owner',
        note: 'Payment received from legacy sales history',
      });
      return;
    }

    // Load all pending credit sales for this customer name (case-insensitive search handled by querying and local filter)
    const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
      filters: [
        {field: 'paymentStatus', op: 'EQUAL', value: 'pending'},
      ],
      limit: 200,
    });

    const targetCustomerName = customerName.trim().toLowerCase();
    const customerPendingSales = documents
      .map(withSaleId)
      .filter(sale => (sale.customerName || '').trim().toLowerCase() === targetCustomerName)
      // Sort oldest first (FIFO)
      .sort((a, b) => {
        const dateA = a.saleDateStr ?? '';
        const dateB = b.saleDateStr ?? '';
        if (dateA !== dateB) {
          return dateA.localeCompare(dateB);
        }
        const timeA = a.saleTimeStr ?? '00:00:00';
        const timeB = b.saleTimeStr ?? '00:00:00';
        return timeA.localeCompare(timeB);
      });

    if (customerPendingSales.length === 0) {
      throw new Error('No pending dues found for this customer.');
    }

    let remainingPayment = paymentAmount;
    const writes: CommitWrite[] = [];

    for (const sale of customerPendingSales) {
      if (remainingPayment <= 0) {
        break;
      }

      const currentDue = sale.dueAmount ?? sale.totalAmount ?? 0;
      const currentPaid = sale.amountPaid ?? 0;

      if (remainingPayment >= currentDue) {
        // Clear this sale completely
        writes.push({
          type: 'set',
          path: `${SALES}/${sale.id}`,
          data: {
            ...sale,
            paymentStatus: 'paid',
            dueAmount: 0,
            amountPaid: currentPaid + currentDue,
            paidAt: nowTimestamp(),
          },
        });
        remainingPayment -= currentDue;
      } else {
        // Deduct partially
        writes.push({
          type: 'set',
          path: `${SALES}/${sale.id}`,
          data: {
            ...sale,
            paymentStatus: 'pending',
            dueAmount: Number((currentDue - remainingPayment).toFixed(2)),
            amountPaid: Number((currentPaid + remainingPayment).toFixed(2)),
          },
        });
        remainingPayment = 0;
      }
    }

    await commitWrites(writes);
  } catch (error) {
    throw new Error(`Unable to pay customer dues: ${errorMessage(error)}`);
  }
}

export async function getTopMedicines(
  period: SalesPeriod,
): Promise<TopMedicine[]> {
  try {
    const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
      filters: [
        {
          field: 'saleDateStr',
          op: 'GREATER_THAN_OR_EQUAL',
          value: startDateForPeriod(period),
        },
      ],
    });
    const totals = new Map<string, TopMedicine>();

    for (const document of documents) {
      const sale = withSaleId(document);
      const name = saleMedicineName(sale);
      const existing = totals.get(name) ?? {
        name,
        quantity: 0,
        revenue: 0,
      };

      existing.quantity += saleUnits(sale);
      existing.revenue += saleAmount(sale);
      totals.set(name, existing);
    }

    return [...totals.values()].sort(
      (left, right) => right.quantity - left.quantity,
    );
  } catch (error) {
    throw new Error(`Unable to load top medicines: ${errorMessage(error)}`);
  }
}

export async function refundSale(saleId: string): Promise<void> {
  try {
    const saleDoc = await getDocument<Omit<Sale, 'id'>>(SALES, saleId);
    if (!saleDoc) {
      throw new Error('Sale record not found.');
    }
    const sale = {id: saleDoc.id, ...saleDoc.data};
    if (sale.isReturned) {
      throw new Error('This sale is already returned.');
    }

    await createCustomerReturn({
      saleId,
      quantityBaseUnits:
        (sale.baseUnitsDeducted ?? 0) -
        (sale.returnedBaseUnits ?? 0),
      condition: 'resalable',
      reason: 'Customer return from sales history',
      refundMethod: (sale.dueAmount ?? 0) > 0 ? 'khatha-adjustment' : 'original',
      operatorName: 'Owner',
    });
    return;

    /* Legacy full-refund implementation retained in history. The audited
       return service above now owns stock restoration and Khatha adjustment.
    const medId = sale.medicineId || sale.medicineId;
    if (!medId) {
      throw new Error('Associated medicine ID is missing.');
    }

    const {medicine, updateTime} = await loadMedicine(medId);
    const baseUnitsDeducted = sale.baseUnitsDeducted ?? 0;
    const currentStock = medicine.currentStockBaseUnits ?? 0;

    const loadedBatches = await loadBatches(medicine.id);
    const loadedBatchAvailable = loadedBatches.reduce(
      (sum, batch) => sum + (batch.data.availableBaseUnits ?? 0),
      0,
    );
    const missingBatchUnits = Math.max(0, currentStock - loadedBatchAvailable);
    const legacyBatch = await buildLegacyBatchIfNeeded(
      medicine,
      missingBatchUnits,
    );
    const batches = legacyBatch
      ? [...loadedBatches, legacyBatch]
      : loadedBatches;

    const saleBatches = (sale.batchNo || '').split(', ').map(b => b.trim());
    const writes: CommitWrite[] = [];

    let restored = false;
    for (const batch of batches) {
      if (saleBatches.includes(batch.data.batchNo)) {
        writes.push({
          type: 'set',
          path: batch.path,
          data: {
            ...batch.data,
            availableBaseUnits: (batch.data.availableBaseUnits ?? 0) + baseUnitsDeducted,
            updatedAt: nowTimestamp(),
          },
          updateTime: batch.updateTime,
        });
        restored = true;
        break;
      }
    }

    if (!restored && batches.length > 0) {
      const batch = batches[0];
      writes.push({
        type: 'set',
        path: batch.path,
        data: {
          ...batch.data,
          availableBaseUnits: (batch.data.availableBaseUnits ?? 0) + baseUnitsDeducted,
          updatedAt: nowTimestamp(),
        },
        updateTime: batch.updateTime,
      });
    }

    const nextStock = currentStock + baseUnitsDeducted;
    const unitsPerStrip = medicine.units_per_strip ?? 1;
    const stripsPerBox = medicine.strips_per_box ?? 1;

    writes.push({
      type: 'set',
      path: `${MEDICINES}/${medicine.id}`,
      data: {
        ...medicine,
        currentStockBaseUnits: nextStock,
        currentStockDisplay: formatStockDisplay(
          nextStock,
          unitsPerStrip,
          stripsPerBox,
        ),
        updated_at: nowTimestamp(),
      },
      updateTime,
    });

    writes.push({
      type: 'set',
      path: `${SALES}/${sale.id}`,
      data: {
        ...sale,
        isReturned: true,
        returnedAt: nowTimestamp(),
      },
      updateTime: saleDoc.updateTime,
    });

    await commitWrites(writes); */
  } catch (error) {
    throw new Error(`Refund failed: ${errorMessage(error)}`);
  }
}

export const salesService = {
  logSale,
  logUnitAwareSale,
  logCartSale,
  refundSale,
  payCustomerDues,
  getBatchesForMedicine,
  getTodaySales,
  getWeeklySales,
  getSalesHistory,
  getTopMedicines,
};
