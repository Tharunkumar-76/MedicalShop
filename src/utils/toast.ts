import {useStore} from '../store/useStore';

export function showSuccessToast(message: string): void {
  useStore.getState().showToast(message, 'success', 2500);
}

export function showErrorToast(message: string): void {
  useStore.getState().showToast(message, 'error', 6500);
}

export function showLongToast(message: string): void {
  useStore.getState().showToast(message, 'success', 5000);
}
