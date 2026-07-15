import {
  commitWrites,
  getDocument,
  newDocumentPath,
  nowTimestamp,
  queryDocuments,
  type CommitWrite,
} from '../firebase/firestoreRest';
import type {
  Customer,
  KhathaTransaction,
  PaymentAllocation,
  PaymentMethod,
  Sale,
} from '../types';
import {getFirebaseErrorMessage} from '../utils/errors';
import {timestampMillis} from '../domain/types';
import {receivePaymentTransaction} from './transactionalRepaymentService';

const CUSTOMERS = 'customers';
const KHATHA = 'khathaTransactions';
const SALES = 'sales';

export interface LegacyKhathaGroup {
  customerName: string;
  totalDue: number;
  saleIds: string[];
}

export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

function customerIdForPhone(phone: string): string {
  return `phone-${normalizePhone(phone)}`;
}

function withId<T>(document: {id: string; data: Omit<T, 'id'>}): T {
  return {id: document.id, ...document.data} as T;
}

function errorMessage(error: unknown): string {
  return getFirebaseErrorMessage(error);
}

export async function getCustomerById(id: string): Promise<Customer | null> {
  const document = await getDocument<Omit<Customer, 'id'>>(CUSTOMERS, id);
  return document ? withId<Customer>(document) : null;
}

export async function ensureCustomer(input: {
  name: string;
  phone: string;
  notes?: string;
}): Promise<Customer> {
  try {
    const name = input.name.trim().replace(/\s+/g, ' ');
    const phone = normalizePhone(input.phone);
    if (!name) {
      throw new Error('Customer name is required for Khatha.');
    }
    if (!/^\d{10}$/.test(phone)) {
      throw new Error('Enter a valid 10-digit customer phone number.');
    }
    const id = customerIdForPhone(phone);
    const existing = await getCustomerById(id);
    const timestamp = nowTimestamp();
    const customer: Customer = {
      id,
      name,
      normalizedName: name.toLowerCase(),
      phone,
      normalizedPhone: phone,
      notes: input.notes?.trim() ?? existing?.notes ?? '',
      currentBalance: existing?.currentBalance ?? 0,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
    };
    await commitWrites([
      {type: 'set', path: `${CUSTOMERS}/${id}`, data: {...customer}},
    ]);
    return customer;
  } catch (error) {
    throw new Error(`Unable to save customer: ${errorMessage(error)}`);
  }
}

export async function getCustomers(): Promise<Customer[]> {
  const documents = await queryDocuments<Omit<Customer, 'id'>>(CUSTOMERS, {limit: 500});
  return documents
    .map(document => withId<Customer>(document))
    .sort((left, right) =>
      right.currentBalance - left.currentBalance || left.name.localeCompare(right.name),
    );
}

export async function getKhathaHistory(customerId: string): Promise<KhathaTransaction[]> {
  const documents = await queryDocuments<Omit<KhathaTransaction, 'id'>>(KHATHA, {
    filters: [{field: 'customerId', op: 'EQUAL', value: customerId}],
    limit: 500,
  });
  return documents
    .map(document => withId<KhathaTransaction>(document))
    .sort((left, right) => {
      const leftTime = timestampMillis(left.occurredAt);
      const rightTime = timestampMillis(right.occurredAt);
      return rightTime - leftTime;
    });
}

export async function getLegacyKhathaGroups(): Promise<LegacyKhathaGroup[]> {
  const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
    filters: [{field: 'paymentStatus', op: 'EQUAL', value: 'pending'}],
    limit: 500,
  });
  const groups = new Map<string, LegacyKhathaGroup>();
  for (const document of documents) {
    const sale = withId<Sale>(document);
    if (sale.customerId || !sale.customerName?.trim() || (sale.dueAmount ?? 0) <= 0) {
      continue;
    }
    const key = sale.customerName.trim().toLowerCase();
    const group = groups.get(key) ?? {
      customerName: sale.customerName.trim(),
      totalDue: 0,
      saleIds: [],
    };
    group.totalDue = Number((group.totalDue + (sale.dueAmount ?? 0)).toFixed(2));
    group.saleIds.push(sale.id);
    groups.set(key, group);
  }
  return [...groups.values()].sort((left, right) => right.totalDue - left.totalDue);
}

export async function attachLegacyDues(input: {
  customerName: string;
  phone: string;
  collectorName: string;
}): Promise<Customer> {
  const customer = await ensureCustomer({
    name: input.customerName,
    phone: input.phone,
  });
  const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
    filters: [{field: 'paymentStatus', op: 'EQUAL', value: 'pending'}],
    limit: 500,
  });
  const matching = documents
    .map(document => ({document, sale: withId<Sale>(document)}))
    .filter(
      item =>
        !item.sale.customerId &&
        item.sale.customerName?.trim().toLowerCase() ===
          input.customerName.trim().toLowerCase() &&
        (item.sale.dueAmount ?? 0) > 0,
    );
  if (!matching.length) {
    return customer;
  }
  const addedBalance = matching.reduce((sum, item) => sum + (item.sale.dueAmount ?? 0), 0);
  const nextBalance = Number((customer.currentBalance + addedBalance).toFixed(2));
  const allocations = matching.map(item => ({
    saleId: item.sale.id,
    billId: item.sale.transactionId ?? item.sale.id,
    amount: item.sale.dueAmount ?? 0,
  }));
  const khatha = createKhathaWrite({
    customer,
    type: 'credit-sale',
    amount: addedBalance,
    balanceAfter: nextBalance,
    note: 'Legacy dues attached to verified customer phone',
    collectorName: input.collectorName,
    allocations,
  });
  const writes: CommitWrite[] = matching.map(item => ({
    type: 'set',
    path: item.document.path,
    data: {
      ...item.sale,
      customerId: customer.id,
      customerPhone: customer.phone,
      khathaTransactionId: khatha.id,
    },
  }));
  writes.push(khatha.write, {
    type: 'set',
    path: `${CUSTOMERS}/${customer.id}`,
    data: {...customer, currentBalance: nextBalance, updatedAt: nowTimestamp()},
  });
  await commitWrites(writes);
  return {...customer, currentBalance: nextBalance};
}

export function createKhathaWrite(input: {
  customer: Customer;
  type: KhathaTransaction['type'];
  amount: number;
  balanceAfter: number;
  paymentMethod?: PaymentMethod;
  note?: string;
  reference?: string;
  collectorName: string;
  saleTransactionId?: string;
  allocations?: PaymentAllocation[];
  reversedTransactionId?: string;
}): {id: string; write: CommitWrite} {
  const path = newDocumentPath(KHATHA);
  const id = path.split('/').pop() ?? path;
  const timestamp = nowTimestamp();
  return {
    id,
    write: {
      type: 'set',
      path,
      data: {
        customerId: input.customer.id,
        customerName: input.customer.name,
        customerPhone: input.customer.phone,
        type: input.type,
        amount: Number(input.amount.toFixed(2)),
        balanceAfter: Number(input.balanceAfter.toFixed(2)),
        paymentMethod: input.paymentMethod,
        note: input.note?.trim() || '',
        reference: input.reference?.trim() || '',
        collectorName: input.collectorName.trim() || 'Owner',
        saleTransactionId: input.saleTransactionId,
        allocations: input.allocations ?? [],
        occurredAt: timestamp,
        createdAt: timestamp,
        reversedTransactionId: input.reversedTransactionId,
      },
    },
  };
}

export async function receivePayment(input: {
  customerId: string; amount: number; paymentMethod: PaymentMethod; note?: string; reference?: string; collectorName: string;
}): Promise<KhathaTransaction> {
  return receivePaymentTransaction(input);
}

export async function receivePaymentLegacy(input: {
  customerId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  note?: string;
  reference?: string;
  collectorName: string;
}): Promise<KhathaTransaction> {
  try {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }
    const customerDocument = await getDocument<Omit<Customer, 'id'>>(
      CUSTOMERS,
      input.customerId,
    );
    if (!customerDocument) {
      throw new Error('Customer was not found.');
    }
    const customer = withId<Customer>(customerDocument);
    if (input.amount > customer.currentBalance + 0.005) {
      throw new Error('Payment cannot be greater than the customer balance.');
    }

    const saleDocuments = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
      filters: [{field: 'customerId', op: 'EQUAL', value: customer.id}],
      limit: 500,
    });
    const pending = saleDocuments
      .map(document => ({document, sale: withId<Sale>(document)}))
      .filter(item => (item.sale.dueAmount ?? 0) > 0 && !item.sale.isReturned)
      .sort((left, right) =>
        (left.sale.saleDateStr ?? '').localeCompare(right.sale.saleDateStr ?? '') ||
        (left.sale.saleTimeStr ?? '').localeCompare(right.sale.saleTimeStr ?? ''),
      );

    let remaining = input.amount;
    const allocations: PaymentAllocation[] = [];
    const writes: CommitWrite[] = [];
    for (const item of pending) {
      if (remaining <= 0) {
        break;
      }
      const due = item.sale.dueAmount ?? 0;
      const allocated = Math.min(due, remaining);
      const nextDue = Number((due - allocated).toFixed(2));
      writes.push({
        type: 'set',
        path: item.document.path,
        data: {
          ...item.sale,
          dueAmount: nextDue,
          amountPaid: Number(((item.sale.amountPaid ?? 0) + allocated).toFixed(2)),
          paymentStatus: nextDue <= 0 ? 'paid' : 'pending',
          ...(nextDue <= 0 ? { paidAt: nowTimestamp() } : (item.sale.paidAt !== undefined ? { paidAt: item.sale.paidAt } : {})),
        },
      });
      allocations.push({
        saleId: item.sale.id,
        billId: item.sale.transactionId ?? item.sale.id,
        amount: allocated,
      });
      remaining = Number((remaining - allocated).toFixed(2));
    }
    if (remaining > 0.005) {
      throw new Error('Pending bill balances do not match the customer balance.');
    }

    const nextBalance = Number((customer.currentBalance - input.amount).toFixed(2));
    const transaction = createKhathaWrite({
      customer,
      type: 'repayment',
      amount: -input.amount,
      balanceAfter: nextBalance,
      paymentMethod: input.paymentMethod,
      note: input.note,
      reference: input.reference,
      collectorName: input.collectorName,
      allocations,
    });
    writes.push(transaction.write, {
      type: 'set',
      path: `${CUSTOMERS}/${customer.id}`,
      data: {...customer, currentBalance: nextBalance, updatedAt: nowTimestamp()},
    });
    await commitWrites(writes);
    return {
      id: transaction.id,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      type: 'repayment',
      amount: -input.amount,
      balanceAfter: nextBalance,
      paymentMethod: input.paymentMethod,
      note: input.note,
      reference: input.reference,
      collectorName: input.collectorName,
      allocations,
      occurredAt: nowTimestamp(),
      createdAt: nowTimestamp(),
    };
  } catch (error) {
    throw new Error(`Unable to record payment: ${errorMessage(error)}`);
  }
}

export const customerService = {
  attachLegacyDues,
  createKhathaWrite,
  ensureCustomer,
  getCustomerById,
  getCustomers,
  getKhathaHistory,
  getLegacyKhathaGroups,
  normalizePhone,
  receivePayment,
};
