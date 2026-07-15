import firestore, {type FirebaseFirestoreTypes} from '@react-native-firebase/firestore';
import {appCheckReady, db, firestoreReady, getWithTimeout} from '../firebase/firebaseConfig';
import {DEFAULT_SHOP_ID, shopCollection, shopPath} from './paths';
import type {OperationEnvelope, OperationStatus, OperationType} from './types';

const OPERATIONS = 'operations';

export function getShopId(): string {
  return DEFAULT_SHOP_ID;
}

export function createOperationId(): string {
  return db.collection(shopCollection(getShopId(), OPERATIONS)).doc().id;
}

export async function enqueueOperation<TPayload>(input: {
  id?: string;
  type: OperationType;
  actorUid: string;
  deviceId: string;
  payload: TPayload;
}): Promise<OperationEnvelope<TPayload>> {
  await Promise.all([firestoreReady, appCheckReady]);
  const id = input.id ?? createOperationId();
  const operation: OperationEnvelope<TPayload> = {
    id,
    shopId: getShopId(),
    type: input.type,
    actorUid: input.actorUid,
    deviceId: input.deviceId,
    payload: input.payload,
    status: 'pending-sync',
    clientCreatedAt: firestore.FieldValue.serverTimestamp() as unknown as Date,
    schemaVersion: 1,
  };
  await db.doc(shopPath(getShopId(), OPERATIONS, id)).set(operation, {merge: false});
  return operation;
}

export async function getOperation(id: string): Promise<OperationEnvelope | null> {
  await Promise.all([firestoreReady, appCheckReady]);
  const snapshot = await getWithTimeout(db.doc(shopPath(getShopId(), OPERATIONS, id)));
  return snapshot.exists() ? (snapshot.data() as OperationEnvelope) : null;
}

export function subscribeToOperation(
  id: string,
  listener: (operation: OperationEnvelope | null) => void,
): () => void {
  return db.doc(shopPath(getShopId(), OPERATIONS, id)).onSnapshot(snapshot => {
    listener(snapshot.exists() ? (snapshot.data() as OperationEnvelope) : null);
  });
}

export async function markOperation(
  id: string,
  status: OperationStatus,
  error?: {code: string; message: string},
): Promise<void> {
  await db.doc(shopPath(getShopId(), OPERATIONS, id)).set(
    {
      status,
      ...(error ? {errorCode: error.code, errorMessage: error.message} : {}),
      ...(status === 'applied' ? {serverAppliedAt: firestore.FieldValue.serverTimestamp()} : {}),
    },
    {merge: true},
  );
}

export async function runShopTransaction<T>(input: {
  operationId: string;
  execute: (
    transaction: FirebaseFirestoreTypes.Transaction,
    operation: OperationEnvelope,
  ) => Promise<T>;
}): Promise<T> {
  await Promise.all([firestoreReady, appCheckReady]);
  return db.runTransaction(async transaction => {
    const operationRef = db.doc(shopPath(getShopId(), OPERATIONS, input.operationId));
    const operationSnapshot = await transaction.get(operationRef);
    if (!operationSnapshot.exists()) {
      throw new Error('Operation was not queued. Please retry.');
    }
    const operation = operationSnapshot.data() as OperationEnvelope;
    if (operation.status === 'applied') {
      return operation.result as T;
    }
    const result = await input.execute(transaction, operation);
    transaction.set(
      operationRef,
      {status: 'applied', result: result as Record<string, unknown>, serverAppliedAt: firestore.FieldValue.serverTimestamp()},
      {merge: true},
    );
    return result;
  });
}
