import firestore from '@react-native-firebase/firestore';
import {db, firestoreReady, appCheckReady} from '../firebase/firebaseConfig';
import {getShopId, shopPath} from '../domain/paths';

export async function confirmSupplierReturn(input: {returnId: string; operatorName: string}): Promise<void> {
  await Promise.all([firestoreReady, appCheckReady]);
  await db.runTransaction(async transaction => {
    const returnRef = db.doc(shopPath(getShopId(), 'returns', input.returnId));
    const returnSnapshot = await transaction.get(returnRef);
    if (!returnSnapshot.exists) throw new Error('Supplier return was not found.');
    const record = returnSnapshot.data() as Record<string, any>;
    if (record.type !== 'supplier') throw new Error('This record is not a supplier return.');
    if (record.status !== 'draft') return;
    const medicineRef = db.doc(shopPath(getShopId(), 'medicines', record.medicineId));
    const batchRef = db.doc(shopPath(getShopId(), 'medicines', record.medicineId, 'batches', record.batchId));
    const [medicineSnapshot, batchSnapshot] = await Promise.all([transaction.get(medicineRef), transaction.get(batchRef)]);
    if (!medicineSnapshot.exists || !batchSnapshot.exists) throw new Error('Medicine or batch was not found.');
    const medicine = medicineSnapshot.data() as Record<string, any>;
    const batch = batchSnapshot.data() as Record<string, any>;
    const available = Number(batch.availableBaseUnits ?? 0);
    const quantity = Number(record.quantityBaseUnits ?? 0);
    if (quantity > available) throw new Error(`Only ${available} loose unit(s) are available in this batch.`);
    const before = Number(medicine.currentStockBaseUnits ?? 0);
    const after = before - quantity;
    transaction.set(batchRef, {availableBaseUnits: available - quantity, returnedBaseUnits: Number(batch.returnedBaseUnits ?? 0) + quantity, updatedAt: firestore.FieldValue.serverTimestamp()}, {merge: true});
    transaction.set(medicineRef, {currentStockBaseUnits: after, updated_at: firestore.FieldValue.serverTimestamp()}, {merge: true});
    transaction.set(returnRef, {status: 'sent', updatedAt: firestore.FieldValue.serverTimestamp(), operatorName: input.operatorName.trim() || record.operatorName || 'Owner'}, {merge: true});
    transaction.set(db.doc(shopPath(getShopId(), 'inventoryMovements', `${input.returnId}-${record.batchId}`)), {id: `${input.returnId}-${record.batchId}`, shopId: getShopId(), type: 'supplier-return', medicineId: record.medicineId, medicineName: record.medicineName, batchId: record.batchId, batchNo: record.batchNo, quantityBaseUnits: -quantity, stockBefore: before, stockAfter: after, referenceType: 'supplier-return', referenceId: input.returnId, operatorName: input.operatorName.trim() || 'Owner', occurredAt: firestore.FieldValue.serverTimestamp(), operationId: input.returnId}, {merge: false});
  });
}
