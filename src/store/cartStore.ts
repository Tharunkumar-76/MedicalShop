import {create} from 'zustand';
import type {CartItem, PaymentMethod, PaymentMode} from '../types';

interface CartState {
  items: CartItem[];
  customerName: string;
  customerPhone: string;
  paymentMode: PaymentMode;
  paymentMethod: PaymentMethod;
  amountPaidNow: string;
  addItem: (item: CartItem) => void;
  removeItem: (index: number) => void;
  clearCart: () => void;
  setCustomerName: (name: string) => void;
  setCustomerPhone: (phone: string) => void;
  setPaymentMode: (mode: PaymentMode) => void;
  setPaymentMethod: (method: PaymentMethod) => void;
  setAmountPaidNow: (amount: string) => void;
}

export const useCartStore = create<CartState>(set => ({
  items: [],
  customerName: '',
  customerPhone: '',
  paymentMode: 'paid',
  paymentMethod: 'cash',
  amountPaidNow: '',
  addItem: item =>
    set(state => {
      const existingIndex = state.items.findIndex(
        i =>
          i.medicineId === item.medicineId &&
          i.soldUnitType === item.soldUnitType &&
          i.batchNo === item.batchNo &&
          i.pricePerUnit === item.pricePerUnit
      );

      if (existingIndex > -1) {
        const updatedItems = [...state.items];
        const existing = updatedItems[existingIndex];
        updatedItems[existingIndex] = {
          ...existing,
          soldQuantity: existing.soldQuantity + item.soldQuantity,
          baseUnitsDeducted: existing.baseUnitsDeducted + item.baseUnitsDeducted,
        };
        return {items: updatedItems};
      }

      return {items: [...state.items, item]};
    }),
  removeItem: index =>
    set(state => ({
      items: state.items.filter((_, i) => i !== index),
    })),
  clearCart: () => set({
    items: [],
    customerName: '',
    customerPhone: '',
    paymentMode: 'paid',
    paymentMethod: 'cash',
    amountPaidNow: '',
  }),
  setCustomerName: name => set({customerName: name}),
  setCustomerPhone: phone => set({customerPhone: phone}),
  setPaymentMode: mode => set({paymentMode: mode}),
  setPaymentMethod: paymentMethod => set({paymentMethod}),
  setAmountPaidNow: amountPaidNow => set({amountPaidNow}),
}));
