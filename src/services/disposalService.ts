import {
  commitWrites,
  getDocument,
  nowTimestamp,
  queryDocuments,
} from '../firebase/firestoreRest';
import type {DisposalMethod, DisposalRecord, Medicine, MedicineBatch} from '../types';
import {formatStockDisplay, getTodayStr} from '../utils/helpers';
import {createMovementWrite} from './inventoryMovementService';
import {disposeBatchStockTransaction} from './transactionalDisposalService';

const DISPOSALS = 'disposals';
const MEDICINES = 'medicines';

function withId<T>(document: {id: string; data: Omit<T, 'id'>}): T {
  return {id: document.id, ...document.data} as T;
}

export async function disposeBatchStock(input: {
  medicineId: string;
  batchId: string;
  quantityBaseUnits: number;
  reason: string;
  method: DisposalMethod;
  note?: string;
  operatorName: string;
}): Promise<DisposalRecord> {
  return disposeBatchStockTransaction(input);
  /* Legacy REST implementation retained below for old offline records.
  try {
    if (!Number.isInteger(input.quantityBaseUnits) || input.quantityBaseUnits <= 0) {
      throw new Error('Disposal quantity must be a positive number of loose units.');
    }
    if (!input.reason.trim()) {
      throw new Error('Disposal reason is required.');
    }
    const [medicineDocument, batchDocument] = await Promise.all([
      getDocument<Omit<Medicine, 'id'>>(MEDICINES, input.medicineId),
      getDocument<Omit<MedicineBatch, 'id'>>(
        `${MEDICINES}/${input.medicineId}/batches`,
        input.batchId,
      ),
    ]);
    if (!medicineDocument || !batchDocument) {
      throw new Error('Medicine or batch was not found.');
    }
    const medicine = withId<Medicine>(medicineDocument!);
    const batch = withId<MedicineBatch>(batchDocument!);
    const available = batch.availableBaseUnits ?? 0;
    if (input.quantityBaseUnits > available) {
      throw new Error(`Only ${available} loose unit(s) are available in this batch.`);
    }
    const currentStock = medicine.currentStockBaseUnits ?? 0;
    const nextStock = currentStock - input.quantityBaseUnits;
    const timestamp = nowTimestamp();
    const path = newDocumentPath(DISPOSALS);
    const id = path.split('/').pop() ?? path;
    const movement = createMovementWrite({
      type: 'disposal',
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchId: batch.id,
      batchNo: batch.batchNo,
      quantityBaseUnits: -input.quantityBaseUnits,
      stockBefore: currentStock,
      stockAfter: nextStock,
      referenceType: 'disposal',
      referenceId: id,
      reason: input.reason.trim(),
      operatorName: input.operatorName,
    });
    const unitsPerStrip = medicine.units_per_strip ?? 1;
    const stripsPerBox = medicine.strips_per_box ?? 1;
    await commitWrites([
      {
        type: 'set',
        path: medicineDocument!.path,
        data: {
          ...medicine,
          currentStockBaseUnits: nextStock,
          currentStockDisplay: formatStockDisplay(nextStock, unitsPerStrip, stripsPerBox),
          updated_at: timestamp,
        },
      },
      {
        type: 'set',
        path: batchDocument!.path,
        data: {
          ...batch,
          availableBaseUnits: available - input.quantityBaseUnits,
          disposedBaseUnits: (batch.disposedBaseUnits ?? 0) + input.quantityBaseUnits,
          updatedAt: timestamp,
        },
      },
      {
        type: 'set',
        path,
        data: {
          medicineId: medicine.id,
          medicineName: medicine.name,
          batchId: batch.id,
          batchNo: batch.batchNo,
          quantityBaseUnits: input.quantityBaseUnits,
          reason: input.reason.trim(),
          method: input.method,
          note: input.note?.trim() || '',
          operatorName: input.operatorName.trim() || 'Owner',
          disposedAt: timestamp,
        },
      },
      movement.write,
    ]);
    return {
      id,
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchId: batch.id,
      batchNo: batch.batchNo,
      quantityBaseUnits: input.quantityBaseUnits,
      reason: input.reason.trim(),
      method: input.method,
      note: input.note,
      operatorName: input.operatorName,
      disposedAt: timestamp,
    };
  } catch (error) {
    throw new Error(`Disposal failed: ${getFirebaseErrorMessage(error)}`);
  }
} */
}

export async function getExpiredBatches(): Promise<MedicineBatch[]> {
  const documents = await queryDocuments<Omit<MedicineBatch, 'id'>>('batches', {
    allDescendants: true,
    filters: [{field: 'expiryDate', op: 'LESS_THAN_OR_EQUAL', value: getTodayStr()}],
    limit: 500,
  });
  return documents
    .map(document => withId<MedicineBatch>(document))
    .filter(batch => (batch.availableBaseUnits ?? 0) > 0)
    .sort((left, right) => left.expiryDate.localeCompare(right.expiryDate));
}

export async function getDisposals(): Promise<DisposalRecord[]> {
  const documents = await queryDocuments<Omit<DisposalRecord, 'id'>>(DISPOSALS, {
    orderBy: [{field: 'disposedAt', direction: 'DESCENDING'}],
    limit: 300,
  });
  return documents.map(document => withId<DisposalRecord>(document));
}

export async function reverseDisposal(input: {
  disposalId: string;
  reason: string;
  operatorName: string;
}): Promise<void> {
  if (!input.reason.trim()) {
    throw new Error('Reversal reason is required.');
  }
  const disposalDocument = await getDocument<Omit<DisposalRecord, 'id'>>(
    DISPOSALS,
    input.disposalId,
  );
  if (!disposalDocument || disposalDocument.data.reversedAt) {
    throw new Error('Disposal was not found or is already reversed.');
  }
  const disposal = withId<DisposalRecord>(disposalDocument);
  const [medicineDocument, batchDocument] = await Promise.all([
    getDocument<Omit<Medicine, 'id'>>(MEDICINES, disposal.medicineId),
    getDocument<Omit<MedicineBatch, 'id'>>(
      `${MEDICINES}/${disposal.medicineId}/batches`,
      disposal.batchId,
    ),
  ]);
  if (!medicineDocument || !batchDocument) {
    throw new Error('Medicine or batch was not found.');
  }
  const medicine = withId<Medicine>(medicineDocument);
  const batch = withId<MedicineBatch>(batchDocument);
  const currentStock = medicine.currentStockBaseUnits ?? 0;
  const nextStock = currentStock + disposal.quantityBaseUnits;
  const timestamp = nowTimestamp();
  const movement = createMovementWrite({
    type: 'reversal',
    medicineId: medicine.id,
    medicineName: medicine.name,
    batchId: batch.id,
    batchNo: batch.batchNo,
    quantityBaseUnits: disposal.quantityBaseUnits,
    stockBefore: currentStock,
    stockAfter: nextStock,
    referenceType: 'disposal-reversal',
    referenceId: disposal.id,
    reason: input.reason.trim(),
    operatorName: input.operatorName,
  });
  await commitWrites([
    {
      type: 'set',
      path: medicineDocument.path,
      data: {
        ...medicine,
        currentStockBaseUnits: nextStock,
        currentStockDisplay: formatStockDisplay(
          nextStock,
          medicine.units_per_strip ?? 1,
          medicine.strips_per_box ?? 1,
        ),
        updated_at: timestamp,
      },
    },
    {
      type: 'set',
      path: batchDocument.path,
      data: {
        ...batch,
        availableBaseUnits: (batch.availableBaseUnits ?? 0) + disposal.quantityBaseUnits,
        disposedBaseUnits: Math.max(
          0,
          (batch.disposedBaseUnits ?? 0) - disposal.quantityBaseUnits,
        ),
        updatedAt: timestamp,
      },
    },
    {
      type: 'set',
      path: disposalDocument.path,
      data: {...disposal, reversedAt: timestamp, reversalReason: input.reason.trim()},
    },
    movement.write,
  ]);
}

export const disposalService = {
  disposeBatchStock,
  getDisposals,
  getExpiredBatches,
  reverseDisposal,
};
