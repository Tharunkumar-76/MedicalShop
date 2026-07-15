import {applicationDefault, getApps, initializeApp} from 'firebase-admin/app';
import {FieldValue, getFirestore} from 'firebase-admin/firestore';

async function main() {
  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
    });
  }

  const db = getFirestore();
  const shopId = 'velangini-medicals';
  console.log(`Processing shop: ${shopId}`);

  let totalUpdated = 0;

  console.log('Processing root medicines collection...');
  const medicinesSnapshot = await db.collection('medicines').get();

  for (const doc of medicinesSnapshot.docs) {
    if (doc.data().stock_quantity !== undefined) {
      await doc.ref.update({
        stock_quantity: FieldValue.delete(),
      });
      totalUpdated++;
    }
  }
  
  console.log(`Cleaned up ${medicinesSnapshot.size} medicines in root collection`);

  console.log('Processing root sales collection...');
  const salesSnapshot = await db.collection('sales').get();

  for (const doc of salesSnapshot.docs) {
    const data = doc.data();
    const updates: Record<string, any> = {};

    if (data.medicine_id !== undefined) updates.medicine_id = FieldValue.delete();
    if (data.medicine_name !== undefined) updates.medicine_name = FieldValue.delete();
    if (data.quantity_sold !== undefined) updates.quantity_sold = FieldValue.delete();
    if (data.selling_price !== undefined) updates.selling_price = FieldValue.delete();
    if (data.total_amount !== undefined) updates.total_amount = FieldValue.delete();
    if (data.sale_date !== undefined) updates.sale_date = FieldValue.delete();
    if (data.sale_date_str !== undefined) updates.sale_date_str = FieldValue.delete();

    if (Object.keys(updates).length > 0) {
      await doc.ref.update(updates);
      totalUpdated++;
    }
  }
  
  console.log(`Cleaned up ${salesSnapshot.size} sales in root collection`);

  console.log(`\nCleanup complete! Total documents updated: ${totalUpdated}`);
}

main().catch(console.error);
