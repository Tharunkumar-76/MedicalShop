import {
  commitWrites,
  createDocument,
  getDocument,
  nowTimestamp,
  queryDocuments,
  updateDocument,
} from '../firebase/firestoreRest';
import type {
  EditableMedicineRow,
  Medicine,
  NewPurchase,
  Purchase,
  ReorderPurchaseInput,
  SaveInventoryResult,
} from '../types';
import {
  baseUnitsForPurchase,
  formatStockDisplay,
  generateMedicineKeywords,
  getTodayStr,
  isDateStr,
  normalizeCompositionKey,
  stockBreakdownToBaseUnits,
} from '../utils/helpers';
import {getFirebaseErrorMessage} from '../utils/errors';
import {createMovementWrite} from './inventoryMovementService';

const PURCHASES = 'purchases';
const MEDICINES = 'medicines';
const DISTRIBUTORS = 'distributors';

function safeId(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `id-${Date.now()}`
  );
}

function withPurchaseId(document: {
  id: string;
  data: Omit<Purchase, 'id'>;
}): Purchase {
  return {
    id: document.id,
    ...document.data,
  };
}

function withMedicineId(document: {
  id: string;
  data: Omit<Medicine, 'id'>;
}): Medicine {
  return {
    id: document.id,
    ...document.data,
  };
}

function errorMessage(error: unknown): string {
  return getFirebaseErrorMessage(error);
}

async function findMedicineByName(name: string): Promise<Medicine | null> {
  const documents = await queryDocuments<Omit<Medicine, 'id'>>(MEDICINES, {
    filters: [{field: 'name', op: 'EQUAL', value: name}],
    limit: 1,
  });

  return documents[0] ? withMedicineId(documents[0]) : null;
}

export async function addPurchase(data: NewPurchase): Promise<Purchase> {
  try {
    if (
      !Number.isInteger(data.quantity_purchased) ||
      data.quantity_purchased <= 0
    ) {
      throw new Error('Purchase quantity must be a positive whole number.');
    }

    if (data.medicineId) {
      const document = await getDocument<Omit<Medicine, 'id'>>(
        MEDICINES,
        data.medicineId,
      );
      const medicine = document ? withMedicineId(document) : null;

      if (medicine) {
        await updateDocument(MEDICINES, medicine.id, {
          currentStockBaseUnits: (medicine.currentStockBaseUnits ?? 0) + data.quantity_purchased,
          purchase_price: data.purchase_price,
          batch_no: data.batch_no,
          expiry_date: data.expiry_date,
          updated_at: nowTimestamp(),
        });
      }
    }

    const purchase = await createDocument<Omit<Purchase, 'id'>>(PURCHASES, {
      ...data,
      created_at: nowTimestamp(),
    });

    return withPurchaseId(purchase);
  } catch (error) {
    throw new Error(`Unable to add purchase: ${errorMessage(error)}`);
  }
}

export async function getPurchasesByDateRange(
  start: string,
  end: string,
): Promise<Purchase[]> {
  try {
    if (!isDateStr(start) || !isDateStr(end) || start > end) {
      throw new Error(
        'Date range must contain valid YYYY-MM-DD values with start <= end.',
      );
    }

    const documents = await queryDocuments<Omit<Purchase, 'id'>>(PURCHASES, {
      filters: [
        {field: 'bill_date', op: 'GREATER_THAN_OR_EQUAL', value: start},
        {field: 'bill_date', op: 'LESS_THAN_OR_EQUAL', value: end},
      ],
      orderBy: [{field: 'bill_date'}],
    });

    return documents.map(withPurchaseId);
  } catch (error) {
    throw new Error(
      `Unable to load purchases for date range: ${errorMessage(error)}`,
    );
  }
}

export async function addReorderPurchase(
  input: ReorderPurchaseInput,
): Promise<void> {
  try {
    const distributorName = input.distributorName.trim();
    const batchNo = input.batchNo.trim();
    const expiryDate = input.expiryDate.trim();
    const notes = input.notes?.trim() ?? '';
    const invoiceNumber =
      input.invoiceNumber?.trim() || `REORDER-${Date.now()}`;

    if (!distributorName) {
      throw new Error('Distributor name is required.');
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error('Quantity must be a positive whole number.');
    }
    if (!Number.isInteger(input.freeQuantity) || input.freeQuantity < 0) {
      throw new Error('Free quantity must be zero or more.');
    }
    if (
      !Number.isInteger(input.extraStrips ?? 0) ||
      (input.extraStrips ?? 0) < 0 ||
      !Number.isInteger(input.looseQuantity ?? 0) ||
      (input.looseQuantity ?? 0) < 0
    ) {
      throw new Error('Extra strips and loose quantity must be zero or more.');
    }
    if (expiryDate && !isDateStr(expiryDate)) {
      throw new Error('Expiry date must use YYYY-MM-DD.');
    }
    if (
      !Number.isFinite(input.purchaseRate) ||
      input.purchaseRate < 0 ||
      !Number.isFinite(input.mrp) ||
      input.mrp < 0
    ) {
      throw new Error('Purchase rate and MRP must be valid amounts.');
    }

    const medicineDocument = await getDocument<Omit<Medicine, 'id'>>(
      MEDICINES,
      input.medicine.id,
    );
    const currentMedicine = medicineDocument
      ? withMedicineId(medicineDocument)
      : input.medicine;
    const unitsPerStrip = currentMedicine.units_per_strip ?? 1;
    const stripsPerBox = currentMedicine.strips_per_box ?? 1;
    const addedBaseUnits =
      baseUnitsForPurchase(
        input.quantity,
        input.freeQuantity,
        unitsPerStrip,
        stripsPerBox,
      ) +
      stockBreakdownToBaseUnits(
        {
          boxes: 0,
          strips: input.extraStrips ?? 0,
          loose: input.looseQuantity ?? 0,
        },
        unitsPerStrip,
        stripsPerBox,
      );
    const currentStock =
      currentMedicine.currentStockBaseUnits ??
      0;
    const nextStock = currentStock + addedBaseUnits;
    const timestamp = nowTimestamp();
    const distributorId = safeId(distributorName);
    const purchaseId = safeId(
      `${input.medicine.id}-${invoiceNumber}-${batchNo || 'batch'}-${Date.now()}`,
    );
    const batchId = safeId(`${batchNo || invoiceNumber}-${expiryDate || 'no-expiry'}`);
    const batchPath = `${MEDICINES}/${input.medicine.id}/batches/${batchId}`;
    const existingBatch = await getDocument<any>(
      `${MEDICINES}/${input.medicine.id}/batches`,
      batchId,
    );
    const amount = Number((input.quantity * input.purchaseRate).toFixed(2));
    const medicineData: Omit<Medicine, 'id'> = {...currentMedicine};
    delete (medicineData as Partial<Medicine>).id;

    const movement = createMovementWrite({
      type: 'purchase',
      medicineId: input.medicine.id,
      medicineName: input.medicine.name,
      batchId,
      batchNo,
      quantityBaseUnits: addedBaseUnits,
      stockBefore: currentStock,
      stockAfter: nextStock,
      referenceType: 'purchase',
      referenceId: purchaseId,
      reason: notes,
      operatorName: 'Owner',
    });
    await commitWrites([
      {
        type: 'set',
        path: `${DISTRIBUTORS}/${distributorId}`,
        data: {
          name: distributorName,
          gstNumber: '',
          phone: '',
          address: '',
          invoiceCount: 1,
          medicinesSuppliedCount: 1,
          currentStockBaseUnits: addedBaseUnits,
          totalPurchaseAmount: amount,
          lastInvoiceDate: getTodayStr(),
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      },
      {
        type: 'set',
        path: `${PURCHASES}/${purchaseId}`,
        data: {
          quantity_purchased: input.quantity + input.freeQuantity,
          extraStrips: input.extraStrips ?? 0,
          looseQuantity: input.looseQuantity ?? 0,
          totalBaseUnits: addedBaseUnits,
          purchase_price: input.purchaseRate,
          batch_no: batchNo,
          expiry_date: expiryDate,
          supplier_name: distributorName,
          bill_date: getTodayStr(),
          invoiceNumber,
          notes,
          created_at: timestamp,
        },
      },
      {
        type: 'set',
        path: `${MEDICINES}/${input.medicine.id}`,
        data: {
          ...medicineData,
          purchase_price: input.purchaseRate,
          mrp: input.mrp || currentMedicine.mrp || 0,
          batch_no: batchNo || currentMedicine.batch_no || '',
          expiry_date: expiryDate || currentMedicine.expiry_date || '',
          currentStockBaseUnits: nextStock,
          currentStockDisplay: formatStockDisplay(
            nextStock,
            unitsPerStrip,
            stripsPerBox,
          ),
          preferredSupplierName:
            distributorName || currentMedicine.preferredSupplierName || '',
          preferredReorderBaseUnits:
            currentMedicine.preferredReorderBaseUnits || addedBaseUnits,
          updated_at: timestamp,
        },
      },
      {
        type: 'set',
        path: batchPath,
        data: {
          ...(existingBatch?.data ?? {}),
          medicineId: input.medicine.id,
          medicineName: input.medicine.name,
          distributorId,
          distributorName,
          invoiceId: invoiceNumber,
          invoiceNumber,
          batchNo,
          expiryDate,
          pack: currentMedicine.pack ?? '',
          unitsPerStrip,
          stripsPerBox,
          purchasedQty: input.quantity,
          freeQty: input.freeQuantity,
          extraStrips: input.extraStrips ?? 0,
          looseQuantity: input.looseQuantity ?? 0,
          totalBaseUnits:
            (existingBatch?.data?.totalBaseUnits ?? 0) + addedBaseUnits,
          availableBaseUnits:
            (existingBatch?.data?.availableBaseUnits ?? 0) + addedBaseUnits,
          rate: input.purchaseRate,
          amount,
          mrp: input.mrp,
          gstPercent: 0,
          discountPercent: 0,
          purchaseDate: getTodayStr(),
          notes,
          createdAt: existingBatch?.data?.createdAt ?? timestamp,
          updatedAt: timestamp,
        },
      },
      movement.write,
    ]);
  } catch (error) {
    throw new Error(`Unable to save reorder purchase: ${errorMessage(error)}`);
  }
}

interface SaveToInventoryOptions {
  supplierName?: string;
  billDate?: string;
  onProgress?: (current: number, total: number) => void;
}

export async function saveToInventory(
  items: EditableMedicineRow[],
  options: SaveToInventoryOptions = {},
): Promise<SaveInventoryResult> {
  const completeItems = items.filter(
    item =>
      item.name.trim().length > 0 &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0,
  );
  const result: SaveInventoryResult = {
    added: 0,
    updated: 0,
    skipped: items.length - completeItems.length,
    failed: 0,
    saved_local_ids: [],
    failed_local_ids: [],
  };
  const billDate = options.billDate ?? getTodayStr();
  let firstFailure: unknown = null;

  try {
    if (!isDateStr(billDate)) {
      throw new Error('Bill date must use YYYY-MM-DD format.');
    }

    for (let index = 0; index < completeItems.length; index += 1) {
      const item = completeItems[index];
      options.onProgress?.(index + 1, completeItems.length);

      try {
        const cleanName = item.name.trim();
        const cleanComposition = item.composition.trim();
        const compositionKey = normalizeCompositionKey(cleanComposition);
        const genericName = cleanComposition;
        const existing = await findMedicineByName(cleanName);
        const timestamp = nowTimestamp();
        const batchNumber = item.batch_no?.trim() ?? '';
        const expiryDate = item.expiry_date?.trim() ?? '';
        let medicineId: string;

        if (existing) {
          const update: Record<string, unknown> = {
            brand_name: cleanName,
            updated_at: timestamp,
          };

          if (item.composition.trim()) {
            update.composition = cleanComposition;
            update.generic_name = genericName;
            update.composition_key = compositionKey;
            update.search_keywords = generateMedicineKeywords(
              cleanName,
              cleanComposition,
              genericName,
            );
          }
          if (batchNumber) {
            update.batch_no = batchNumber;
          }
          if (expiryDate) {
            update.expiry_date = expiryDate;
          }
          if (item.mrp !== null) {
            update.mrp = item.mrp;
          }
          if (item.purchase_price !== null) {
            update.purchase_price = item.purchase_price;
          }

          await updateDocument(MEDICINES, existing.id, update);
          medicineId = existing.id;
          result.updated += 1;
        } else {
          const created = await createDocument<Omit<Medicine, 'id'>>(
            MEDICINES,
            {
              name: cleanName,
              brand_name: cleanName,
              generic_name: genericName,
              composition: cleanComposition,
              composition_key: compositionKey,
              manufacturer: '',
              mrp: item.mrp ?? 0,
              purchase_price: item.purchase_price ?? 0,
              batch_no: batchNumber,
              expiry_date: expiryDate,
              search_keywords: generateMedicineKeywords(
                cleanName,
                cleanComposition,
                genericName,
              ),
              created_at: timestamp,
              updated_at: timestamp,
            },
          );
          medicineId = created.id;
          result.added += 1;
        }

        await createDocument<Omit<Purchase, 'id'>>(PURCHASES, {
          quantity_purchased: item.quantity,
          purchase_price: item.purchase_price ?? 0,
          batch_no: batchNumber,
          expiry_date: expiryDate,
          supplier_name: options.supplierName?.trim() ?? '',
          bill_date: billDate,
          created_at: timestamp,
        });

        result.saved_local_ids.push(item.local_id);
      } catch (error) {
        firstFailure ??= error;
        result.failed += 1;
        result.failed_local_ids.push(item.local_id);
      }
    }

    if (result.failed > 0 && result.saved_local_ids.length === 0) {
      throw new Error(errorMessage(firstFailure));
    }

    return result;
  } catch (error) {
    throw new Error(`Unable to save inventory: ${errorMessage(error)}`);
  }
}

export const purchaseService = {
  addPurchase,
  addReorderPurchase,
  getPurchasesByDateRange,
  saveToInventory,
};
