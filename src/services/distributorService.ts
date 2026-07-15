import {queryDocuments} from '../firebase/firestoreRest';
import type {Distributor, MedicineBatch, PurchaseInvoice} from '../types';
import {getDateStr} from '../utils/helpers';
import {getFirebaseErrorMessage} from '../utils/errors';

const DISTRIBUTORS = 'distributors';
const PURCHASE_INVOICES = 'purchaseInvoices';

function withDistributorId(document: {
  id: string;
  data: Omit<Distributor, 'id'>;
}): Distributor {
  return {id: document.id, ...document.data};
}

function withInvoiceId(document: {
  id: string;
  data: Omit<PurchaseInvoice, 'id'>;
}): PurchaseInvoice {
  return {id: document.id, ...document.data};
}

function withBatchId(document: {
  id: string;
  data: Omit<MedicineBatch, 'id'>;
}): MedicineBatch {
  return {id: document.id, ...document.data};
}

export async function getDistributors(): Promise<Distributor[]> {
  try {
    const documents = await queryDocuments<Omit<Distributor, 'id'>>(
      DISTRIBUTORS,
      {orderBy: [{field: 'name'}], limit: 100},
    );

    return documents.map(withDistributorId);
  } catch (error) {
    throw new Error(
      `Unable to load distributors: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export async function getDistributorInvoices(
  distributorId: string,
): Promise<PurchaseInvoice[]> {
  try {
    const documents = await queryDocuments<Omit<PurchaseInvoice, 'id'>>(
      PURCHASE_INVOICES,
      {
        filters: [{field: 'distributorId', op: 'EQUAL', value: distributorId}],
        limit: 100,
      },
    );

    return documents
      .map(withInvoiceId)
      .sort((left, right) => right.invoiceDate.localeCompare(left.invoiceDate));
  } catch (error) {
    throw new Error(
      `Unable to load distributor invoices: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export type DistributorBatchFilter =
  | 'all'
  | 'expirySoon'
  | 'outOfStock'
  | 'recentlyPurchased';

export async function getDistributorBatches(
  distributorId: string,
  filter: DistributorBatchFilter = 'all',
): Promise<MedicineBatch[]> {
  try {
    const documents = await queryDocuments<Omit<MedicineBatch, 'id'>>('batches', {
      allDescendants: true,
      limit: 500,
    });
    const today = getDateStr(0);
    const soon = getDateStr(-60);
    const recent = getDateStr(30);

    return documents
      .map(withBatchId)
      .filter(batch => batch.distributorId === distributorId)
      .filter(batch => {
        if (filter === 'expirySoon') {
          return batch.expiryDate >= today && batch.expiryDate <= soon;
        }
        if (filter === 'outOfStock') {
          return batch.availableBaseUnits <= 0;
        }
        if (filter === 'recentlyPurchased') {
          return batch.purchaseDate >= recent;
        }
        return true;
      })
      .sort((left, right) => left.expiryDate.localeCompare(right.expiryDate));
  } catch (error) {
    throw new Error(
      `Unable to load distributor stock: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export const distributorService = {
  getDistributors,
  getDistributorInvoices,
  getDistributorBatches,
};
