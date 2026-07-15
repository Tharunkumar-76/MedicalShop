import {db, firestoreReady, appCheckReady} from '../firebase/firebaseConfig';
import {getShopId, shopPath} from '../domain/paths';

export interface ReconciliationIssue {
  medicineId: string;
  medicineName: string;
  cachedStockBaseUnits: number;
  batchStockBaseUnits: number;
  differenceBaseUnits: number;
  batchCount: number;
}

/** Read-only consistency check. It reports drift and never edits stock silently. */
export async function findInventoryDiscrepancies(): Promise<ReconciliationIssue[]> {
  await Promise.all([firestoreReady, appCheckReady]);
  const medicineSnapshot = await db.collection(shopPath(getShopId(), 'medicines')).get();
  const issues: ReconciliationIssue[] = [];
  for (const medicine of medicineSnapshot.docs) {
    const batches = await db.collection(`${shopPath(getShopId(), 'medicines', medicine.id)}/batches`).get();
    const batchStock = batches.docs.reduce((sum, batch) => sum + Number(batch.data().availableBaseUnits ?? 0), 0);
    const cachedStock = Number(medicine.data().currentStockBaseUnits ?? 0);
    if (batchStock !== cachedStock) {
      issues.push({medicineId: medicine.id, medicineName: String(medicine.data().name ?? medicine.id), cachedStockBaseUnits: cachedStock, batchStockBaseUnits: batchStock, differenceBaseUnits: batchStock - cachedStock, batchCount: batches.size});
    }
  }
  return issues;
}

export const reconciliationService = {findInventoryDiscrepancies};
