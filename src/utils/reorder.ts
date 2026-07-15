import type {
  Medicine,
  PurchaseOrderDraft,
  ReorderPriority,
  ReorderSuggestion,
} from '../types';
import {formatStockDisplay} from './helpers';

export interface ReorderCalculationInput {
  medicine: Medicine;
  usableStockBaseUnits: number;
  netSoldBaseUnits: number;
  analysisDays: number;
  leadTimeDays: number;
  safetyStockDays: number;
  defaultReorderPoint: number;
}

function positiveInteger(value: number, fallback: number): number {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function roundUp(value: number, packBaseUnits: number): number {
  if (value <= 0) {
    return 0;
  }
  return Math.ceil(value / packBaseUnits) * packBaseUnits;
}

function priorityFor(
  stock: number,
  reorderPoint: number,
  demandDuringLeadTime: number,
): ReorderPriority {
  if (stock <= 0) {
    return 'out-of-stock';
  }
  if (stock <= Math.max(demandDuringLeadTime, Math.ceil(reorderPoint / 2))) {
    return 'urgent';
  }
  if (stock <= reorderPoint) {
    return 'low';
  }
  return 'upcoming';
}

export function calculateReorderSuggestion({
  medicine,
  usableStockBaseUnits,
  netSoldBaseUnits,
  analysisDays,
  leadTimeDays,
  safetyStockDays,
  defaultReorderPoint,
}: ReorderCalculationInput): ReorderSuggestion | null {
  const days = positiveInteger(analysisDays, 30);
  const leadDays = positiveInteger(leadTimeDays, 7);
  const safetyDays = positiveInteger(safetyStockDays, 7);
  const unitsPerStrip = positiveInteger(medicine.units_per_strip ?? 1, 1);
  const stripsPerBox = positiveInteger(medicine.strips_per_box ?? 1, 1);
  const packBaseUnits = Math.max(1, unitsPerStrip * stripsPerBox);
  const stock = Math.max(0, Math.trunc(usableStockBaseUnits));
  const sold = Math.max(0, netSoldBaseUnits);
  const averageDailySales = sold / days;
  const reorderPoint = Math.max(
    0,
    medicine.reorderPointBaseUnits ?? defaultReorderPoint,
  );
  const demandDuringLeadTime = Math.ceil(averageDailySales * leadDays);
  const targetStock = Math.ceil(averageDailySales * (leadDays + safetyDays));

  let rawSuggested: number;
  if (sold > 0) {
    rawSuggested = Math.max(
      0,
      Math.max(targetStock, medicine.preferredReorderBaseUnits ?? 0) - stock,
    );
  } else if (stock <= reorderPoint) {
    rawSuggested = Math.max(
      medicine.preferredReorderBaseUnits ?? 0,
      reorderPoint - stock,
      packBaseUnits,
    );
  } else {
    return null;
  }

  if (rawSuggested <= 0 && stock > reorderPoint) {
    return null;
  }

  const suggestedBaseUnits = roundUp(
    Math.max(rawSuggested, stock <= reorderPoint ? 1 : 0),
    packBaseUnits,
  );

  if (suggestedBaseUnits <= 0) {
    return null;
  }

  return {
    medicineId: medicine.id,
    medicineName: medicine.name,
    supplierId: medicine.preferredSupplierId,
    supplierName: medicine.preferredSupplierName?.trim() || 'Supplier not set',
    usableStockBaseUnits: stock,
    reorderPointBaseUnits: reorderPoint,
    averageDailySales: Number(averageDailySales.toFixed(2)),
    suggestedBaseUnits,
    suggestedDisplay: formatStockDisplay(
      suggestedBaseUnits,
      unitsPerStrip,
      stripsPerBox,
    ),
    priority: priorityFor(stock, reorderPoint, demandDuringLeadTime),
  };
}

export function allocatePurchaseReceipt(
  orders: PurchaseOrderDraft[],
  receivedByMedicine: ReadonlyMap<string, number>,
  invoiceId: string,
  updatedAt: PurchaseOrderDraft['updatedAt'],
): {updatedOrders: PurchaseOrderDraft[]; linkedOrderIds: string[]} {
  const unallocated = new Map(receivedByMedicine);
  const linkedOrderIds: string[] = [];
  const updatedOrders: PurchaseOrderDraft[] = orders.map(
    (order): PurchaseOrderDraft => {
    let changed = false;
    const items = order.items.map(item => {
      const available = unallocated.get(item.medicineId) ?? 0;
      const remaining = Math.max(0, item.orderedBaseUnits - item.receivedBaseUnits);
      const receivedNow = Math.min(available, remaining);
      if (receivedNow <= 0) {
        return item;
      }
      changed = true;
      unallocated.set(item.medicineId, available - receivedNow);
      return {...item, receivedBaseUnits: item.receivedBaseUnits + receivedNow};
    });
    if (!changed) {
      return order;
    }
    linkedOrderIds.push(order.id);
    return {
      ...order,
      items,
      status: items.every(item => item.receivedBaseUnits >= item.orderedBaseUnits)
        ? 'completed'
        : 'partially-received',
      linkedPurchaseInvoiceIds: Array.from(
        new Set([...(order.linkedPurchaseInvoiceIds ?? []), invoiceId]),
      ),
      updatedAt,
    };
    },
  );
  return {updatedOrders, linkedOrderIds};
}
