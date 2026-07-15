import type {FirebaseFirestoreTypes} from '@react-native-firebase/firestore';

export type MoneyPaise = number;
export type BaseUnits = number;
export type ShopId = string;
export type OperationStatus = 'local' | 'pending-sync' | 'processing' | 'applied' | 'rejected';
export type OperationType =
  | 'sale'
  | 'purchase-receipt'
  | 'repayment'
  | 'customer-return'
  | 'supplier-return'
  | 'disposal'
  | 'adjustment'
  | 'reversal';

export type ShopTimestamp = FirebaseFirestoreTypes.Timestamp | Date | null;

export interface OperationEnvelope<TPayload = Record<string, unknown>> {
  id: string;
  shopId: ShopId;
  type: OperationType;
  actorUid: string;
  deviceId: string;
  payload: TPayload;
  status: OperationStatus;
  clientCreatedAt: ShopTimestamp;
  serverAppliedAt?: ShopTimestamp;
  errorCode?: string;
  errorMessage?: string;
  result?: Record<string, unknown>;
  schemaVersion: 1;
}

export interface BatchAllocation {
  batchId: string;
  batchNo: string;
  baseUnits: BaseUnits;
  unitPricePaise: MoneyPaise;
}

export type StockLocation = 'sellable' | 'quarantine' | 'returned' | 'disposed';

export interface DeviceMembership {
  uid: string;
  shopId: ShopId;
  role: 'owner' | 'staff';
  displayName: string;
  deviceName: string;
  active: boolean;
  createdAt: ShopTimestamp;
  updatedAt: ShopTimestamp;
  revokedAt?: ShopTimestamp;
}

export interface PairRequest {
  id: string;
  shopId: ShopId;
  uid: string;
  deviceName: string;
  approvalCode: string;
  nonce: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  createdAt: ShopTimestamp;
  approvedAt?: ShopTimestamp;
  approvedBy?: string;
}

export interface ShopSaleLine {
  id: string;
  saleId: string;
  medicineId: string;
  medicineName: string;
  soldUnitType: 'box' | 'strip' | 'loose';
  soldQuantity: number;
  baseUnits: BaseUnits;
  unitPricePaise: MoneyPaise;
  totalPaise: MoneyPaise;
  returnedBaseUnits: BaseUnits;
  allocations: BatchAllocation[];
}

export interface ShopInventoryMovement {
  id: string;
  type: OperationType;
  medicineId: string;
  medicineName: string;
  batchId?: string;
  batchNo?: string;
  locationFrom?: StockLocation;
  locationTo?: StockLocation;
  quantityBaseUnits: BaseUnits;
  stockBeforeBaseUnits: BaseUnits;
  stockAfterBaseUnits: BaseUnits;
  referenceType: OperationType;
  referenceId: string;
  operatorUid: string;
  occurredAt: ShopTimestamp;
}

export function normalizeBarcode(value: string): string {
  return value.trim().replace(/\s+/g, '').toUpperCase();
}

export function timestampMillis(value: ShopTimestamp | undefined): number {
  if (!value) {
    return 0;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if ('toMillis' in value && typeof value.toMillis === 'function') {
    return value.toMillis();
  }
  if ('toDate' in value && typeof value.toDate === 'function') {
    return value.toDate().getTime();
  }
  return 0;
}
