import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import * as Keychain from 'react-native-keychain';
import {db, firestoreReady, getWithTimeout} from '../firebase/firebaseConfig';
import {getShopId, shopPath} from '../domain/paths';
import type {DeviceMembership, PairRequest} from '../domain/types';

const DEVICE_CREDENTIAL = 'velangini-device-id';
const MEMBERS = 'members';
const PAIR_REQUESTS = 'pairRequests';

async function getDeviceId(): Promise<string> {
  const saved = await Keychain.getGenericPassword({service: DEVICE_CREDENTIAL});
  if (saved) {
    return saved.password;
  }
  const id = db.collection('deviceIds').doc().id;
  await Keychain.setGenericPassword('device', id, {service: DEVICE_CREDENTIAL});
  return id;
}

export async function ensureAnonymousDevice(): Promise<{
  uid: string;
  deviceId: string;
}> {
  await firestoreReady;
  const current = auth().currentUser ?? (await auth().signInAnonymously()).user;
  return {uid: current.uid, deviceId: await getDeviceId()};
}

export async function createPairRequest(deviceName: string): Promise<PairRequest> {
  const {uid} = await ensureAnonymousDevice();
  const request = db.collection(shopPath(getShopId(), PAIR_REQUESTS)).doc();
  const nonce = db.collection('nonces').doc().id;
  const approvalCode = nonce.slice(0, 8).toUpperCase();
  const pairRequest: PairRequest = {
    id: request.id,
    shopId: getShopId(),
    uid,
    deviceName: deviceName.trim() || 'Pharmacy device',
    approvalCode,
    nonce,
    status: 'pending',
    createdAt: firestore.FieldValue.serverTimestamp() as unknown as Date,
  };
  await request.set(pairRequest);
  return pairRequest;
}

export async function getMyMembership(): Promise<DeviceMembership | null> {
  const {uid} = await ensureAnonymousDevice();
  const snapshot = await getWithTimeout(db.doc(shopPath(getShopId(), MEMBERS, uid)));
  return snapshot.exists() ? (snapshot.data() as DeviceMembership) : null;
}

export function subscribeToMyMembership(
  listener: (membership: DeviceMembership | null) => void,
): () => void {
  const user = auth().currentUser;
  if (!user) {
    return () => undefined;
  }
  return db.doc(shopPath(getShopId(), MEMBERS, user.uid)).onSnapshot(snapshot => {
    listener(snapshot.exists() ? (snapshot.data() as DeviceMembership) : null);
  });
}

export async function approvePairRequest(
  requestId: string,
  request: PairRequest,
  displayName: string,
): Promise<void> {
  const owner = await getMyMembership();
  if (!owner || owner.role !== 'owner' || !owner.active) {
    throw new Error('Only an active owner can approve devices.');
  }
  const ownerUid = auth().currentUser?.uid;
  if (!ownerUid) {
    throw new Error('Owner authentication is unavailable.');
  }
  const batch = db.batch();
  batch.set(
    db.doc(shopPath(getShopId(), MEMBERS, request.uid)),
    {
      uid: request.uid,
      shopId: getShopId(),
      role: 'staff',
      displayName: displayName.trim() || request.deviceName,
      deviceName: request.deviceName,
      active: true,
      createdAt: firestore.FieldValue.serverTimestamp(),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    },
    {merge: true},
  );
  batch.set(
    db.doc(shopPath(getShopId(), PAIR_REQUESTS, requestId)),
    {
      status: 'approved',
      approvedAt: firestore.FieldValue.serverTimestamp(),
      approvedBy: ownerUid,
    },
    {merge: true},
  );
  await batch.commit();
}

export async function saveLocalPin(pin: string): Promise<void> {
  if (!/^\d{6}$/.test(pin)) {
    throw new Error('PIN must contain exactly 6 digits.');
  }
  await Keychain.setGenericPassword('pin', pin, {service: 'velangini-local-pin'});
}

export async function verifyLocalPin(pin: string): Promise<boolean> {
  const saved = await Keychain.getGenericPassword({service: 'velangini-local-pin'});
  return Boolean(saved && saved.password === pin);
}

export const deviceAuthService = {
  approvePairRequest,
  createPairRequest,
  ensureAnonymousDevice,
  getMyMembership,
  saveLocalPin,
  subscribeToMyMembership,
  verifyLocalPin,
};
