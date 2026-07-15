import {
  commitWrites,
  newDocumentPath,
  nowTimestamp,
  queryDocuments,
  type CommitWrite,
} from '../firebase/firestoreRest';
import type {InventoryMovement, InventoryMovementType} from '../types';

const COLLECTION = 'inventoryMovements';

export interface InventoryMovementInput {
  type: InventoryMovementType;
  medicineId: string;
  medicineName: string;
  batchId?: string;
  batchNo?: string;
  quantityBaseUnits: number;
  stockBefore: number;
  stockAfter: number;
  referenceType: string;
  referenceId: string;
  reason?: string;
  operatorName: string;
  reversedMovementId?: string;
}

export function createMovementWrite(
  input: InventoryMovementInput,
): {id: string; write: CommitWrite} {
  if (!Number.isInteger(input.quantityBaseUnits) || input.quantityBaseUnits === 0) {
    throw new Error('Inventory movement quantity must be a non-zero whole number.');
  }
  const path = newDocumentPath(COLLECTION);
  const id = path.split('/').pop() ?? path;
  return {
    id,
    write: {
      type: 'set',
      path,
      data: {...input, occurredAt: nowTimestamp()},
    },
  };
}

export async function recordMovement(input: InventoryMovementInput): Promise<string> {
  const movement = createMovementWrite(input);
  await commitWrites([movement.write]);
  return movement.id;
}

export async function getRecentMovements(limit = 200): Promise<InventoryMovement[]> {
  const documents = await queryDocuments<Omit<InventoryMovement, 'id'>>(COLLECTION, {
    orderBy: [{field: 'occurredAt', direction: 'DESCENDING'}],
    limit,
  });
  return documents.map(document => ({id: document.id, ...document.data}));
}

export const inventoryMovementService = {
  createMovementWrite,
  getRecentMovements,
  recordMovement,
};

