/**
 * Compatibility data layer backed by the native Firestore SDK.
 *
 * Existing services use the small API exported by this file. Keeping that API
 * lets the app use Firebase's real Android offline queue, cache and retries
 * instead of maintaining a second REST cache on the phone. This is important:
 * rejected writes now fail visibly instead of being labelled as saved.
 */
import type {FirebaseFirestoreTypes} from '@react-native-firebase/firestore';

import {appCheckReady, db, firestoreReady, getWithTimeout} from './firebaseConfig';
import {useStore} from '../store/useStore';
import {DEFAULT_SHOP_ID} from '../domain/paths';

type FilterOperator =
  | 'LESS_THAN'
  | 'LESS_THAN_OR_EQUAL'
  | 'GREATER_THAN'
  | 'GREATER_THAN_OR_EQUAL'
  | 'EQUAL'
  | 'ARRAY_CONTAINS'
  | 'IN';

interface QueryFilter {
  field: string;
  op: FilterOperator;
  value: unknown;
}

interface QueryOrder {
  field: string;
  direction?: 'ASCENDING' | 'DESCENDING';
}

export interface RestQueryOptions {
  filters?: QueryFilter[];
  orderBy?: QueryOrder[];
  limit?: number;
  offset?: number;
  allDescendants?: boolean;
}

export interface RestDocument<T> {
  id: string;
  data: T;
  path: string;
  updateTime?: string;
}

export interface CommitSetWrite {
  type: 'set';
  path: string;
  data: Record<string, unknown>;
  updateTime?: string;
  mustExist?: boolean;
}

export interface CommitDeleteWrite {
  type: 'delete';
  path: string;
  updateTime?: string;
}

export type CommitWrite = CommitSetWrite | CommitDeleteWrite;

const FIRESTORE_OPERATOR: Record<FilterOperator, string> = {
  LESS_THAN: '<',
  LESS_THAN_OR_EQUAL: '<=',
  GREATER_THAN: '>',
  GREATER_THAN_OR_EQUAL: '>=',
  EQUAL: '==',
  ARRAY_CONTAINS: 'array-contains',
  IN: 'in',
};

function cleanPath(path: string): string {
  const clean = path.replace(/^\/|\/$/g, '');
  return clean.startsWith('shops/') ? clean : `shops/${DEFAULT_SHOP_ID}/${clean}`;
}

function cleanData(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => {
      if (value === undefined || typeof value === 'function') {
        return false;
      }

      return typeof value !== 'number' || Number.isFinite(value);
    }),
  );
}

function restDocument<T>(
  snapshot: FirebaseFirestoreTypes.DocumentSnapshot,
): RestDocument<T> {
  return {
    id: snapshot.id,
    data: (snapshot.data() ?? {}) as T,
    path: snapshot.ref.path,
  };
}

function applyMetadata(snapshot: {metadata: {fromCache: boolean}}): void {
  useStore
    .getState()
    .setSyncStatus(snapshot.metadata.fromCache ? 'offline' : 'synced');
}

function markWritePending(): void {
  useStore.getState().setSyncStatus('pending');

  // Native Firestore persists a write locally first, then uploads it in the
  // background. Reflect that distinction in the UI instead of claiming the
  // cloud already has the data.
  db
    .waitForPendingWrites()
    .then(() => useStore.getState().setSyncStatus('synced'))
    .catch(() => useStore.getState().setSyncStatus('error'));

  setTimeout(() => {
    if (useStore.getState().syncStatus === 'pending') {
      useStore.getState().setSyncStatus('offline');
    }
  }, 5000);
}

export function nowTimestamp(): Date {
  return new Date();
}

export async function createDocument<T>(
  collection: string,
  data: Record<string, unknown>,
  id?: string,
): Promise<RestDocument<T>> {
  await Promise.all([firestoreReady, appCheckReady]);
  const reference = id
    ? db.collection(cleanPath(collection)).doc(id)
    : db.collection(cleanPath(collection)).doc();
  const clean = cleanData({...data, shopId: DEFAULT_SHOP_ID});

  await reference.set(clean);
  markWritePending();
  return {id: reference.id, data: clean as T, path: reference.path};
}

export async function setDocument<T>(
  collection: string,
  id: string,
  data: Record<string, unknown>,
): Promise<RestDocument<T>> {
  return createDocument<T>(collection, data, id);
}

export async function updateDocument(
  collection: string,
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  await Promise.all([firestoreReady, appCheckReady]);
  const clean = cleanData({...data, shopId: DEFAULT_SHOP_ID});
  if (Object.keys(clean).length === 0) {
    return;
  }

  // merge is used because callers update a subset of a medicine while
  // preserving its sales, pack and batch summary fields.
  await db.collection(cleanPath(collection)).doc(id).set(clean, {merge: true});
  markWritePending();
}

export async function deleteDocument(collection: string, id: string): Promise<void> {
  await Promise.all([firestoreReady, appCheckReady]);
  await db.collection(cleanPath(collection)).doc(id).delete();
  markWritePending();
}

export async function getDocument<T>(
  collection: string,
  id: string,
): Promise<RestDocument<T> | null> {
  await Promise.all([firestoreReady, appCheckReady]);
  const snapshot = await getWithTimeout(db.collection(cleanPath(collection)).doc(id));
  applyMetadata(snapshot);
  return snapshot.exists() ? restDocument<T>(snapshot) : null;
}

export async function queryDocuments<T>(
  collection: string,
  options: RestQueryOptions = {},
): Promise<RestDocument<T>[]> {
  await Promise.all([firestoreReady, appCheckReady]);
  const cleanCollection = cleanPath(collection);
  const parts = cleanCollection.split('/');
  const collectionId = parts[parts.length - 1];

  let query: FirebaseFirestoreTypes.Query = options.allDescendants
    ? db.collectionGroup(collectionId).where('shopId', '==', DEFAULT_SHOP_ID)
    : db.collection(cleanCollection);

  for (const filter of options.filters ?? []) {
    query = query.where(filter.field, FIRESTORE_OPERATOR[filter.op] as never, filter.value);
  }
  for (const order of options.orderBy ?? []) {
    query = query.orderBy(
      order.field,
      order.direction === 'DESCENDING' ? 'desc' : 'asc',
    );
  }
  // React Native Firebase does not expose Firestore's REST offset operator.
  // Fetch the small requested page plus its offset and slice locally.
  const offset = Math.max(0, options.offset ?? 0);
  if (options.limit !== undefined) {
    query = query.limit(options.limit + offset);
  }

  const snapshot = await getWithTimeout(query);
  applyMetadata(snapshot);
  const documents = snapshot.docs.map((document: any) => restDocument<T>(document));
  return offset > 0 ? documents.slice(offset) : documents;
}

export async function listDocuments<T>(collection: string): Promise<RestDocument<T>[]> {
  return queryDocuments<T>(collection);
}

export async function commitWrites(writes: CommitWrite[]): Promise<void> {
  if (writes.length === 0) {
    return;
  }
  if (writes.length > 500) {
    throw new Error('This save contains too many changes. Please save fewer than 500 items at a time.');
  }

  await Promise.all([firestoreReady, appCheckReady]);
  const batch = db.batch();
  for (const write of writes) {
    const reference = db.doc(cleanPath(write.path));
    if (write.type === 'delete') {
      batch.delete(reference);
    } else {
      batch.set(reference, cleanData({...write.data, shopId: DEFAULT_SHOP_ID}), {merge: true});
    }
  }

  await batch.commit();
  markWritePending();
}

export function newDocumentPath(collection: string): string {
  return db.collection(cleanPath(collection)).doc().path;
}

export function childCollectionPath(documentPath: string, collection: string): string {
  return `${cleanPath(documentPath)}/${cleanPath(collection)}`;
}

// Kept for older callers. Firestore's native Android client owns retries and
// synchronizes queued writes automatically as soon as the network returns.
export function triggerBackgroundSync(): void {}
