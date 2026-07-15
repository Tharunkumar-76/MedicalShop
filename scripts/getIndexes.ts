import * as admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';

// Initialize Firebase Admin
admin.initializeApp();
const db = getFirestore();
const DEFAULT_SHOP_ID = 'velangini-medicals';

async function main() {
  console.log('Generating index URLs...');
  
  try {
    console.log('\n1. Distributor & Reorder batches index:');
    await db.collectionGroup('batches')
      .where('shopId', '==', DEFAULT_SHOP_ID)
      .limit(1)
      .get();
    console.log('Success (no index needed)');
  } catch (err: any) {
    console.log(err.message);
  }

  try {
    console.log('\n2. Expired batches index:');
    await db.collectionGroup('batches')
      .where('shopId', '==', DEFAULT_SHOP_ID)
      .where('expiryDate', '<=', '2026-12-31')
      .limit(1)
      .get();
    console.log('Success (no index needed)');
  } catch (err: any) {
    console.log(err.message);
  }

  try {
    console.log('\n3. Disposals index:');
    await db.collectionGroup('disposals')
      .where('shopId', '==', DEFAULT_SHOP_ID)
      .orderBy('disposedAt', 'desc')
      .limit(1)
      .get();
    console.log('Success (no index needed)');
  } catch (err: any) {
    console.log(err.message);
  }
}

main().catch(console.error);
