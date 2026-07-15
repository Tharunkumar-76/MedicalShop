import firestore from '@react-native-firebase/firestore';
import {db} from '../firebase/firebaseConfig';
import {getShopId, shopPath} from '../domain/paths';
import {enqueueOperation, runShopTransaction} from '../domain/operationRepository';
import type {DisposalMethod, DisposalRecord, Medicine, MedicineBatch} from '../types';
import {deviceAuthService} from './deviceAuthService';

export async function disposeBatchStockTransaction(input: {
  medicineId: string; batchId: string; quantityBaseUnits: number; reason: string;
  method: DisposalMethod; note?: string; operatorName: string; operationId?: string;
}): Promise<DisposalRecord> {
  if (!Number.isInteger(input.quantityBaseUnits) || input.quantityBaseUnits <= 0) throw new Error('Disposal quantity must be a positive number of loose units.');
  if (!input.reason.trim()) throw new Error('Disposal reason is required.');
  const device = await deviceAuthService.ensureAnonymousDevice();
  const operation = input.operationId ? {id: input.operationId} : await enqueueOperation({type: 'disposal', actorUid: device.uid, deviceId: device.deviceId, payload: input});
  return runShopTransaction({operationId: operation.id, execute: async (transaction) => {
    const medicineRef = db.doc(shopPath(getShopId(), 'medicines', input.medicineId));
    const batchRef = db.doc(shopPath(getShopId(), 'medicines', input.medicineId, 'batches', input.batchId));
    const [medicineSnapshot, batchSnapshot] = await Promise.all([transaction.get(medicineRef), transaction.get(batchRef)]);
    if (!medicineSnapshot.exists || !batchSnapshot.exists) throw new Error('Medicine or batch was not found.');
    const medicine = medicineSnapshot.data() as Medicine;
    const batch = batchSnapshot.data() as MedicineBatch;
    const available = Number(batch.availableBaseUnits ?? 0);
    if (input.quantityBaseUnits > available) throw new Error(`Only ${available} loose unit(s) are available in this batch.`);
    const cached = Number(medicine.currentStockBaseUnits ?? 0);
    const after = cached - input.quantityBaseUnits;
    const disposalRef = db.doc(shopPath(getShopId(), 'disposals', operation.id));
    transaction.set(batchRef, {availableBaseUnits: available - input.quantityBaseUnits, disposedBaseUnits: Number(batch.disposedBaseUnits ?? 0) + input.quantityBaseUnits, updatedAt: firestore.FieldValue.serverTimestamp()}, {merge: true});
    transaction.set(medicineRef, {currentStockBaseUnits: after, updated_at: firestore.FieldValue.serverTimestamp()}, {merge: true});
    transaction.set(disposalRef, {id: operation.id, shopId: getShopId(), medicineId: input.medicineId, medicineName: String(medicine.name ?? ''), batchId: input.batchId, batchNo: String(batch.batchNo ?? ''), quantityBaseUnits: input.quantityBaseUnits, reason: input.reason.trim(), method: input.method, note: input.note?.trim() ?? '', operatorName: input.operatorName.trim() || 'Owner', disposedAt: firestore.FieldValue.serverTimestamp(), operationId: operation.id}, {merge: false});
    transaction.set(db.doc(shopPath(getShopId(), 'inventoryMovements', `${operation.id}-${input.batchId}`)), {id: `${operation.id}-${input.batchId}`, shopId: getShopId(), type: 'disposal', medicineId: input.medicineId, medicineName: String(medicine.name ?? ''), batchId: input.batchId, batchNo: String(batch.batchNo ?? ''), quantityBaseUnits: -input.quantityBaseUnits, stockBefore: cached, stockAfter: after, referenceType: 'disposal', referenceId: operation.id, reason: input.reason.trim(), operatorName: input.operatorName.trim() || 'Owner', occurredAt: firestore.FieldValue.serverTimestamp(), operationId: operation.id}, {merge: false});
    return {id: operation.id, medicineId: input.medicineId, medicineName: String(medicine.name ?? ''), batchId: input.batchId, batchNo: String(batch.batchNo ?? ''), quantityBaseUnits: input.quantityBaseUnits, reason: input.reason.trim(), method: input.method, note: input.note, operatorName: input.operatorName.trim() || 'Owner', disposedAt: new Date()} as DisposalRecord;
  }});
}
