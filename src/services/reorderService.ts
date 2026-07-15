import {
  commitWrites,
  newDocumentPath,
  nowTimestamp,
  queryDocuments,
} from '../firebase/firestoreRest';
import type {
  Medicine,
  MedicineBatch,
  PurchaseOrderDraft,
  PurchaseOrderStatus,
  ReorderSuggestion,
  Sale,
} from '../types';
import type {ShopSettings} from '../config/settings';
import {getDateStr, getTodayStr} from '../utils/helpers';
import {calculateReorderSuggestion} from '../utils/reorder';

const ORDERS = 'purchaseOrderDrafts';

function withId<T>(document: {id: string; data: Omit<T, 'id'>}): T {
  return {id: document.id, ...document.data} as T;
}

export async function getReorderSuggestions(
  settings: ShopSettings,
): Promise<ReorderSuggestion[]> {
  const [medicineDocuments, batchDocuments, saleDocuments] = await Promise.all([
    queryDocuments<Omit<Medicine, 'id'>>('medicines', {limit: 1000}),
    queryDocuments<Omit<MedicineBatch, 'id'>>('batches', {
      allDescendants: true,
      limit: 2000,
    }),
    queryDocuments<Omit<Sale, 'id'>>('sales', {limit: 3000}),
  ]);
  const startDate = getDateStr(settings.reorderAnalysisDays - 1);
  const today = getTodayStr();
  const batchStock = new Map<string, number>();
  const medicineIdsWithBatches = new Set<string>();
  for (const document of batchDocuments) {
    const batch = document.data;
    medicineIdsWithBatches.add(batch.medicineId);
    const usable =
      batch.expiryDate && batch.expiryDate < today
        ? 0
        : Math.max(0, batch.availableBaseUnits ?? 0);
    batchStock.set(
      batch.medicineId,
      (batchStock.get(batch.medicineId) ?? 0) + usable,
    );
  }
  const soldByMedicine = new Map<string, number>();
  for (const document of saleDocuments) {
    const sale = document.data;
    const date = sale.saleDateStr ?? '';
    const medicineId = sale.medicineId ;
    if (!medicineId || date < startDate || date > today) {
      continue;
    }
    const netUnits = Math.max(
      0,
      (sale.baseUnitsDeducted ?? 0) -
        (sale.returnedBaseUnits ?? (sale.isReturned ? sale.baseUnitsDeducted ?? 0 : 0)),
    );
    soldByMedicine.set(medicineId, (soldByMedicine.get(medicineId) ?? 0) + netUnits);
  }

  return medicineDocuments
    .map(document => withId<Medicine>(document))
    .map(medicine =>
      calculateReorderSuggestion({
        medicine,
        usableStockBaseUnits: medicineIdsWithBatches.has(medicine.id)
          ? batchStock.get(medicine.id) ?? 0
          : medicine.currentStockBaseUnits ?? 0,
        netSoldBaseUnits: soldByMedicine.get(medicine.id) ?? 0,
        analysisDays: settings.reorderAnalysisDays,
        leadTimeDays: settings.reorderLeadTimeDays,
        safetyStockDays: settings.reorderSafetyStockDays,
        defaultReorderPoint: settings.defaultLowStockThreshold,
      }),
    )
    .filter((item): item is ReorderSuggestion => item !== null)
    .sort((left, right) => {
      const rank = {'out-of-stock': 0, urgent: 1, low: 2, upcoming: 3};
      return rank[left.priority] - rank[right.priority] ||
        left.supplierName.localeCompare(right.supplierName) ||
        left.medicineName.localeCompare(right.medicineName);
    });
}

export async function createPurchaseOrderDraft(
  supplierName: string,
  suggestions: Array<Pick<ReorderSuggestion, 'medicineId' | 'medicineName' | 'suggestedBaseUnits'>>,
): Promise<PurchaseOrderDraft> {
  if (!supplierName.trim()) {
    throw new Error('Supplier name is required.');
  }
  if (suggestions.length === 0) {
    throw new Error('Select at least one medicine to order.');
  }
  const path = newDocumentPath(ORDERS);
  const id = path.split('/').pop() ?? path;
  const timestamp = nowTimestamp();
  const order: PurchaseOrderDraft = {
    id,
    supplierName: supplierName.trim(),
    status: 'draft',
    items: suggestions.map(item => ({
      medicineId: item.medicineId,
      medicineName: item.medicineName,
      orderedBaseUnits: Math.max(1, Math.trunc(item.suggestedBaseUnits)),
      receivedBaseUnits: 0,
    })),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await commitWrites([{type: 'set', path, data: {...order}}]);
  return order;
}

export async function getPurchaseOrderDrafts(): Promise<PurchaseOrderDraft[]> {
  const documents = await queryDocuments<Omit<PurchaseOrderDraft, 'id'>>(ORDERS, {
    orderBy: [{field: 'updatedAt', direction: 'DESCENDING'}],
    limit: 200,
  });
  return documents.map(document => withId<PurchaseOrderDraft>(document));
}

export async function setPurchaseOrderStatus(
  orderId: string,
  status: PurchaseOrderStatus,
): Promise<void> {
  await commitWrites([
    {
      type: 'set',
      path: `${ORDERS}/${orderId}`,
      data: {status, updatedAt: nowTimestamp()},
    },
  ]);
}

export const reorderService = {
  createPurchaseOrderDraft,
  getPurchaseOrderDrafts,
  getReorderSuggestions,
  setPurchaseOrderStatus,
};
