import firestore from '@react-native-firebase/firestore';
import {db} from '../firebase/firebaseConfig';
import {getShopId, shopPath} from '../domain/paths';
import {enqueueOperation, runShopTransaction} from '../domain/operationRepository';
import type {Customer, KhathaTransaction, PaymentAllocation, PaymentMethod} from '../types';
import {deviceAuthService} from './deviceAuthService';

export async function receivePaymentTransaction(input: {customerId: string; amount: number; paymentMethod: PaymentMethod; note?: string; reference?: string; collectorName: string; operationId?: string}): Promise<KhathaTransaction> {
  const amountPaise = Math.round(input.amount * 100);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new Error('Payment amount must be greater than zero.');
  const device = await deviceAuthService.ensureAnonymousDevice();
  const operation = input.operationId ? {id: input.operationId} : await enqueueOperation({type: 'repayment', actorUid: device.uid, deviceId: device.deviceId, payload: input});
  const customerRef = db.doc(shopPath(getShopId(), 'customers', input.customerId));
  const saleQuery = await db.collection(shopPath(getShopId(), 'sales')).where('customerId', '==', input.customerId).get();
  const saleRefs = saleQuery.docs.filter(doc => Number(doc.data().dueAmount ?? 0) > 0 && !doc.data().isReturned).sort((a, b) => String(a.data().saleDateStr ?? '').localeCompare(String(b.data().saleDateStr ?? ''))).map(doc => doc.ref);
  return runShopTransaction({operationId: operation.id, execute: async transaction => {
    const customerSnapshot = await transaction.get(customerRef);
    if (!customerSnapshot.exists) throw new Error('Customer was not found.');
    const customer = customerSnapshot.data() as Customer;
    const currentBalancePaise = Math.round(Number(customer.currentBalance ?? 0) * 100);
    if (amountPaise > currentBalancePaise) throw new Error('Payment cannot be greater than the customer balance.');
    const saleSnapshots = await Promise.all(saleRefs.map(ref => transaction.get(ref)));
    let remaining = amountPaise;
    const allocations: PaymentAllocation[] = [];
    for (const snapshot of saleSnapshots) {
      if (!snapshot.exists || remaining <= 0) continue;
      const sale = snapshot.data() as Record<string, any>;
      const due = Math.max(0, Math.round(Number(sale.dueAmount ?? 0) * 100));
      const allocated = Math.min(due, remaining);
      if (!allocated) continue;
      const nextDue = due - allocated;
      
      const updateData: Record<string, any> = {
        dueAmount: nextDue / 100,
        amountPaid: Number(sale.amountPaid ?? 0) + allocated / 100,
        paymentStatus: nextDue === 0 ? 'paid' : 'pending',
      };
      if (nextDue === 0) {
        updateData.paidAt = firestore.FieldValue.serverTimestamp();
      } else if (sale.paidAt !== undefined) {
        updateData.paidAt = sale.paidAt;
      }
      
      transaction.set(snapshot.ref, updateData, {merge: true});
      allocations.push({saleId: snapshot.id, billId: String(sale.transactionId ?? snapshot.id), amount: allocated / 100});
      remaining -= allocated;
    }
    if (remaining > 0) throw new Error('Payment could not be allocated to outstanding bills.');
    const nextBalance = (currentBalancePaise - amountPaise) / 100;
    transaction.set(customerRef, {currentBalance: nextBalance, updatedAt: firestore.FieldValue.serverTimestamp()}, {merge: true});
    const khathaRef = db.doc(shopPath(getShopId(), 'khathaTransactions', operation.id));
    transaction.set(khathaRef, {id: operation.id, shopId: getShopId(), customerId: input.customerId, customerName: customer.name, customerPhone: customer.phone ?? '', type: 'repayment', amount: -amountPaise / 100, amountPaise, balanceAfter: nextBalance, balanceAfterPaise: Math.round(nextBalance * 100), paymentMethod: input.paymentMethod, note: input.note?.trim() ?? '', reference: input.reference?.trim() ?? '', collectorName: input.collectorName?.trim() || 'Owner', allocations, occurredAt: firestore.FieldValue.serverTimestamp(), createdAt: firestore.FieldValue.serverTimestamp(), operationId: operation.id}, {merge: false});
    return {id: operation.id, customerId: input.customerId, customerName: customer.name, customerPhone: customer.phone, type: 'repayment', amount: -amountPaise / 100, balanceAfter: nextBalance, paymentMethod: input.paymentMethod, note: input.note, reference: input.reference, collectorName: input.collectorName, allocations, occurredAt: new Date(), createdAt: new Date()} as KhathaTransaction;
  }});
}
