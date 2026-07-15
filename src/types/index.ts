import type {FirebaseFirestoreTypes} from '@react-native-firebase/firestore';

export type AppTimestamp = FirebaseFirestoreTypes.Timestamp | Date | null;

export type MedicineType = 'generic' | 'branded';
export type StorageTag = 'Fridge' | 'Shelf' | 'Fast Moving' | 'Prescription';
export type PaymentMode = 'paid' | 'credit' | 'partial';
export type PaymentMethod = 'cash' | 'upi' | 'other';

export interface Medicine {
  id: string;
  name: string;
  brand_name?: string;
  generic_name?: string;
  composition: string;
  composition_key?: string;
  manufacturer: string;
  pack?: string;
  units_per_strip?: number;
  strips_per_box?: number;
  currentStockBaseUnits?: number;
  currentStockDisplay?: string;
  mrp: number;
  purchase_price: number;
  batch_no: string;
  expiry_date: string;
  created_at: AppTimestamp;
  updated_at: AppTimestamp;
  search_keywords: string[];
  mrp_box?: number;
  mrp_strip?: number;
  mrp_tablet?: number;
  barcode?: string;
  categoryId?: string;
  categoryName?: string;
  locationName?: string;
  medicineType?: MedicineType;
  storageTags?: StorageTag[];
  labelNotes?: string;
  reorderPointBaseUnits?: number;
  preferredReorderBaseUnits?: number;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  reorderNotes?: string;
  archivedAt?: AppTimestamp;
  archivedBy?: string;
  archiveReason?: string;
}

export interface Category {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface Sale {
  id: string;
  saleLineId?: string;
  sourceSaleId?: string;
  medicineId?: string;
  medicineName?: string;
  soldUnitType?: SellUnitType;
  soldQuantity?: number;
  baseUnitsDeducted?: number;
  pricePerUnit?: number;
  totalAmount?: number;
  batchNo?: string;
  distributorId?: string;
  distributorName?: string;
  saleDate?: AppTimestamp;
  saleDateStr?: string;
  customerName?: string;
  saleTimeStr?: string;
  transactionId?: string;
  isReturned?: boolean;
  returnedAt?: AppTimestamp;
  createdAt?: AppTimestamp;
  
  // Payment tracking
  paymentMode?: PaymentMode;
  paymentStatus?: 'paid' | 'pending';
  dueAmount?: number;
  amountPaid?: number;
  paidAt?: AppTimestamp;
  customerId?: string;
  customerPhone?: string;
  paymentMethod?: PaymentMethod;
  returnedBaseUnits?: number;
  returnedAmount?: number;
  refundableBaseUnits?: number;
  khathaTransactionId?: string;
  totalPaise?: number;
  batchAllocations?: Array<{
    batchId: string;
    batchNo: string;
    baseUnits: number;
  }>;
}

export interface Purchase {
  id: string;
  medicineId?: string;
  quantity_purchased: number;
  purchase_price: number;
  batch_no: string;
  expiry_date: string;
  supplier_name: string;
  bill_date: string;
  created_at: AppTimestamp;
}

export interface ParsedMedicine {
  name: string;
  quantity: number;
  batch_no: string | null;
  expiry_date: string | null;
  mrp: number | null;
  purchase_price: number | null;
}

export type SellUnitType = 'box' | 'strip' | 'loose';

export interface MedicineBatch {
  id: string;
  medicineId: string;
  medicineName: string;
  distributorId: string;
  distributorName: string;
  invoiceId: string;
  invoiceNumber: string;
  batchNo: string;
  expiryDate: string;
  pack: string;
  unitsPerStrip: number;
  stripsPerBox: number;
  purchasedQty: number;
  freeQty: number;
  totalBaseUnits: number;
  availableBaseUnits: number;
  rate: number;
  amount: number;
  mrp: number;
  gstPercent: number;
  discountPercent: number;
  purchaseDate: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
  quarantinedBaseUnits?: number;
  returnedBaseUnits?: number;
  disposedBaseUnits?: number;
}

export interface Customer {
  id: string;
  name: string;
  normalizedName: string;
  phone: string;
  normalizedPhone: string;
  notes: string;
  currentBalance: number;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export type KhathaTransactionType =
  | 'credit-sale'
  | 'repayment'
  | 'adjustment'
  | 'reversal';

export interface PaymentAllocation {
  saleId: string;
  billId: string;
  amount: number;
}

export interface KhathaTransaction {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  type: KhathaTransactionType;
  amount: number;
  balanceAfter: number;
  paymentMethod?: PaymentMethod;
  note?: string;
  reference?: string;
  collectorName: string;
  saleTransactionId?: string;
  allocations: PaymentAllocation[];
  occurredAt: AppTimestamp;
  createdAt: AppTimestamp;
  reversedTransactionId?: string;
  reversedAt?: AppTimestamp;
  reversalReason?: string;
  amountPaid?: number;
  totalAmount?: number;
}

export type InventoryMovementType =
  | 'purchase'
  | 'sale'
  | 'customer-return'
  | 'supplier-return'
  | 'disposal'
  | 'adjustment'
  | 'reversal';

export interface InventoryMovement {
  id: string;
  type: InventoryMovementType;
  medicineId: string;
  medicineName: string;
  batchId?: string;
  batchNo?: string;
  quantityBaseUnits: number;
  stockBefore: number;
  stockAfter: number;
  referenceType: string;
  referenceId: string;
  reason?: string;
  operatorName: string;
  occurredAt: AppTimestamp;
  reversedMovementId?: string;
}

export type ReturnType = 'customer' | 'supplier';
export type ReturnCondition = 'resalable' | 'damaged' | 'expired';
export type ReturnStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'settled';

export interface ReturnRecord {
  id: string;
  type: ReturnType;
  status: ReturnStatus;
  medicineId: string;
  medicineName: string;
  batchId?: string;
  batchNo?: string;
  quantityBaseUnits: number;
  condition: ReturnCondition;
  reason: string;
  sourceSaleId?: string;
  sourcePurchaseId?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  distributorId?: string;
  distributorName?: string;
  refundMethod?: PaymentMethod | 'khatha-adjustment' | 'original';
  refundAmount: number;
  expectedCredit: number;
  settledAmount: number;
  creditNoteReference?: string;
  operatorName: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
  reversedAt?: AppTimestamp;
  reversalReason?: string;
}

export type DisposalMethod =
  | 'supplier-return'
  | 'destroyed'
  | 'authorized-collector'
  | 'damaged'
  | 'recalled'
  | 'stock-correction';

export interface DisposalRecord {
  id: string;
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNo: string;
  quantityBaseUnits: number;
  reason: string;
  method: DisposalMethod;
  note?: string;
  operatorName: string;
  disposedAt: AppTimestamp;
  reversedAt?: AppTimestamp;
  reversalReason?: string;
}

export type ReorderPriority = 'out-of-stock' | 'urgent' | 'low' | 'upcoming';
export type PurchaseOrderStatus =
  | 'draft'
  | 'shared'
  | 'ordered'
  | 'partially-received'
  | 'completed';

export interface ReorderSuggestion {
  medicineId: string;
  medicineName: string;
  supplierId?: string;
  supplierName: string;
  usableStockBaseUnits: number;
  reorderPointBaseUnits: number;
  averageDailySales: number;
  suggestedBaseUnits: number;
  suggestedDisplay: string;
  priority: ReorderPriority;
}

export interface PurchaseOrderDraft {
  id: string;
  supplierId?: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  items: Array<{
    medicineId: string;
    medicineName: string;
    orderedBaseUnits: number;
    receivedBaseUnits: number;
  }>;
  linkedPurchaseInvoiceIds?: string[];
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface MedicinePackSuggestion {
  barcode: string;
  medicineName: string;
  genericName: string;
  dosageStrength: string;
  dosageForm: string;
  manufacturer: string;
  pack: string;
  batchNo: string;
  expiryDate: string;
  mrp: number;
  gstPercent: number;
  rawText: string;
  suggestedFields: string[];
}

export interface ScanHistoryEntry {
  id: string;
  scannedCode: string;
  scanType: string;
  payloadKind: 'product-code' | 'url' | 'structured-qr';
  medicineId?: string;
  medicineName?: string;
  resultStatus: 'found' | 'not-found';
  scannedAt: AppTimestamp;
}

export interface Distributor {
  id: string;
  name: string;
  gstNumber: string;
  phone: string;
  address: string;
  invoiceCount: number;
  medicinesSuppliedCount: number;
  currentStockBaseUnits: number;
  totalPurchaseAmount: number;
  lastInvoiceDate: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface PurchaseInvoiceHeader {
  distributorName: string;
  distributorGstNumber: string;
  distributorPhone: string;
  distributorAddress: string;
  invoiceNumber: string;
  invoiceDate: string;
  gstNumber: string;
  dlNumber: string;
  subtotal: number;
  discountAmount: number;
  gstAmount: number;
  roundOff: number;
  totalAmount: number;
}

export interface PurchaseInvoiceLineItem {
  localId: string;
  productName: string;
  barcode?: string;
  genericName: string;
  manufacturer?: string;
  pack: string;
  batchNo: string;
  expiryDate: string;
  qty: number;
  freeQty: number;
  extraStrips?: number;
  looseQty?: number;
  unitsPerStrip: number;
  stripsPerBox: number;
  rate: number;
  amount: number;
  mrp: number;
  mrpBox?: number;
  mrpStrip?: number;
  mrpTablet?: number;
  gstPercent: number;
  discountPercent: number;
  categoryId?: string;
  categoryName?: string;
  locationName?: string;
  medicineType?: MedicineType;
  storageTags?: StorageTag[];
  labelNotes?: string;
}

export interface ParsedPurchaseInvoice {
  header: PurchaseInvoiceHeader;
  items: PurchaseInvoiceLineItem[];
  rawText?: string;
}

export interface PurchaseInvoice {
  id: string;
  distributorId: string;
  distributorName: string;
  distributorGstNumber: string;
  distributorPhone: string;
  distributorAddress: string;
  invoiceNumber: string;
  invoiceDate: string;
  gstNumber: string;
  dlNumber: string;
  subtotal: number;
  discountAmount: number;
  gstAmount: number;
  roundOff: number;
  totalAmount: number;
  itemCount: number;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface SavePurchaseInvoiceResult {
  invoiceId: string;
  distributorId: string;
  medicinesAdded: number;
  medicinesUpdated: number;
  batchesCreated: number;
  itemsSaved: number;
}

export interface CartItem {
  medicineId: string;
  medicineName: string;
  soldUnitType: SellUnitType;
  soldQuantity: number;
  pricePerUnit: number;
  baseUnitsDeducted: number;
  batchNo: string;
  selectedBatchId?: string;
  mrp: number; // original mrp per unit
}

export interface UnitAwareSaleInput {
  medicine: Medicine;
  soldUnitType: SellUnitType;
  soldQuantity: number;
  pricePerUnit: number;
  selectedBatchId?: string;
  customerName?: string;
  paymentMode?: PaymentMode;
}

export interface CartCheckoutInput {
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  paymentMode: PaymentMode;
  paymentMethod: PaymentMethod;
  amountPaidNow: number;
  collectorName: string;
  note?: string;
  operationId?: string;
  actorUid?: string;
  deviceId?: string;
}

export interface InventoryImportItem extends ParsedMedicine {
  composition: string;
}

export interface EditableMedicineRow extends InventoryImportItem {
  local_id: string;
}

export interface SaveInventoryResult {
  added: number;
  updated: number;
  skipped: number;
  failed: number;
  saved_local_ids: string[];
  failed_local_ids: string[];
}

export interface SaleSummary {
  revenue: number;
  units: number;
  count: number;
}

export interface DailySales {
  date: string;
  revenue: number;
}

export interface TopMedicine {
  name: string;
  quantity: number;
  revenue: number;
}

export type NewMedicine = Omit<
  Medicine,
  'id' | 'created_at' | 'updated_at' | 'search_keywords'
>;

export type MedicineUpdate = Partial<NewMedicine>;

export type NewPurchase = Omit<Purchase, 'id' | 'created_at'>;

export type SalesPeriod = 'today' | 'week' | 'month' | number;

export interface ReorderPurchaseInput {
  medicine: Medicine;
  distributorName: string;
  quantity: number;
  freeQuantity: number;
  extraStrips?: number;
  looseQuantity?: number;
  batchNo: string;
  expiryDate: string;
  purchaseRate: number;
  mrp: number;
  invoiceNumber?: string;
  notes?: string;
}
