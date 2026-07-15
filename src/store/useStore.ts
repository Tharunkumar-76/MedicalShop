import {create} from 'zustand';

import {
  DEFAULT_SHOP_SETTINGS,
  type ShopSettings,
} from '../config/settings';

export type SyncStatus = 'synced' | 'pending' | 'offline' | 'error';
export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  duration: number;
  id: number;
  message: string;
  type: ToastType;
}

interface AppState {
  hideToast: (id: number) => void;
  lastSyncTime: number | null;
  setSyncStatus: (status: SyncStatus) => void;
  setShopSettings: (settings: ShopSettings) => void;
  shopSettings: ShopSettings;
  showToast: (
    message: string,
    type?: ToastType,
    duration?: number,
  ) => void;
  syncStatus: SyncStatus;
  toast: ToastMessage | null;
}

let toastId = 0;

export const useStore = create<AppState>(set => ({
  syncStatus: 'offline',
  lastSyncTime: null,
  toast: null,
  shopSettings: DEFAULT_SHOP_SETTINGS,
  setSyncStatus: status =>
    set(state => ({
      syncStatus: status,
      lastSyncTime:
        status === 'synced' ? Date.now() : state.lastSyncTime,
    })),
  setShopSettings: shopSettings => set({shopSettings}),
  showToast: (message, type = 'info', duration = 2500) => {
    toastId += 1;
    set({
      toast: {
        duration,
        id: toastId,
        message,
        type,
      },
    });
  },
  hideToast: id =>
    set(state => (state.toast?.id === id ? {toast: null} : state)),
}));
