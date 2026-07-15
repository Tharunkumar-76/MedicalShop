import {
  createDocument,
  getDocument,
  listDocuments,
  nowTimestamp,
  queryDocuments,
  updateDocument,
} from '../firebase/firestoreRest';
import type {
  Medicine,
  MedicineBatch,
  MedicineUpdate,
  NewMedicine,
  StorageTag,
} from '../types';
import {
  formatStockDisplay,
  generateMedicineKeywords,
  getFutureDateStr,
  normalizeCompositionKey,
} from '../utils/helpers';
import {getFirebaseErrorMessage} from '../utils/errors';
import {filterBySearchScore} from '../utils/search';

const COLLECTION = 'medicines';
const INVENTORY_PAGE_SIZE = 30;

export interface MedicinePage {
  medicines: Medicine[];
  cursor: number | null;
  hasMore: boolean;
}

function withId(document: {id: string; data: Omit<Medicine, 'id'>}): Medicine {
  const medicine = document.data;
  const optionalNumber = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  const requiredNumber = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const optionalText = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() ? value : undefined;
  const storageTags = Array.isArray(medicine.storageTags)
    ? medicine.storageTags.filter(
        (tag): tag is StorageTag => typeof tag === 'string',
      )
    : [];

  return {
    id: document.id,
    ...medicine,
    mrp: requiredNumber(medicine.mrp),
    purchase_price: requiredNumber(medicine.purchase_price),
    currentStockBaseUnits: optionalNumber((medicine.currentStockBaseUnits ?? 0)),
    mrp_box: optionalNumber(medicine.mrp_box),
    mrp_strip: optionalNumber(medicine.mrp_strip),
    mrp_tablet: optionalNumber(medicine.mrp_tablet),
    strips_per_box: optionalNumber(medicine.strips_per_box),
    units_per_strip: optionalNumber(medicine.units_per_strip),
    barcode: optionalText(medicine.barcode),
    categoryId: optionalText(medicine.categoryId) ?? 'other',
    categoryName: optionalText(medicine.categoryName) ?? 'Other',
    locationName: optionalText(medicine.locationName),
    medicineType: medicine.medicineType === 'generic' ? 'generic' : 'branded',
    storageTags,
    labelNotes: optionalText(medicine.labelNotes),
    reorderPointBaseUnits: optionalNumber(medicine.reorderPointBaseUnits),
    preferredReorderBaseUnits: optionalNumber(medicine.preferredReorderBaseUnits),
    preferredSupplierId: optionalText(medicine.preferredSupplierId),
    preferredSupplierName: optionalText(medicine.preferredSupplierName),
    reorderNotes: optionalText(medicine.reorderNotes),
    brand_name: medicine.brand_name ?? medicine.name,
    generic_name: medicine.generic_name ?? medicine.composition,
    composition_key:
      medicine.composition_key ?? normalizeCompositionKey(medicine.composition),
  };
}

function errorMessage(error: unknown): string {
  return getFirebaseErrorMessage(error);
}

async function assertBarcodeAvailable(
  barcode: string,
  excludedMedicineId?: string,
): Promise<void> {
  const cleanBarcode = barcode.trim();
  if (!cleanBarcode) {
    return;
  }
  const matches = await queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {
    filters: [{field: 'barcode', op: 'EQUAL', value: cleanBarcode}],
    limit: 2,
  });
  if (matches.some(match => match.id !== excludedMedicineId)) {
    throw new Error(
      `Barcode ${cleanBarcode} is already assigned to another medicine.`,
    );
  }
}

function assertNonNegativeNumber(
  value: unknown,
  label: string,
  wholeNumber = false,
): void {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    (wholeNumber && !Number.isInteger(value))
  ) {
    throw new Error(`${label} must be ${wholeNumber ? 'a whole number' : 'a valid number'} of zero or more.`);
  }
}

function validateMedicineInput(data: Partial<NewMedicine>, isNew: boolean): void {
  if (isNew || data.name !== undefined) {
    if (typeof data.name !== 'string' || !data.name.trim()) {
      throw new Error('Medicine name is required.');
    }
  }

  const wholeNumberFields: Array<[keyof NewMedicine, string]> = [
    ['currentStockBaseUnits', 'Base stock quantity'],
    ['reorderPointBaseUnits', 'Reorder alert level'],
    ['preferredReorderBaseUnits', 'Usual reorder quantity'],
  ];
  for (const [field, label] of wholeNumberFields) {
    const value = data[field];
    if (value !== undefined) {
      assertNonNegativeNumber(value, label, true);
    }
  }

  const moneyFields: Array<[keyof NewMedicine, string]> = [
    ['mrp', 'MRP'],
    ['purchase_price', 'Purchase price'],
    ['mrp_box', 'Box MRP'],
    ['mrp_strip', 'Strip MRP'],
    ['mrp_tablet', 'Loose MRP'],
  ];
  for (const [field, label] of moneyFields) {
    const value = data[field];
    if (value !== undefined) {
      assertNonNegativeNumber(value, label);
    }
  }

  const packFields: Array<[keyof NewMedicine, string]> = [
    ['units_per_strip', 'Tablets per strip'],
    ['strips_per_box', 'Strips per box'],
  ];
  for (const [field, label] of packFields) {
    const value = data[field];
    if (
      value !== undefined &&
      (typeof value !== 'number' || !Number.isInteger(value) || value <= 0)
    ) {
      throw new Error(`${label} must be a positive whole number.`);
    }
  }
}

export async function searchMedicines(
  query: string,
  onMetadata?: (fromCache: boolean) => void,
): Promise<Medicine[]> {
  try {
    const normalizedQuery = query.trim().toLowerCase().replace(/\s+/g, ' ');

    if (!normalizedQuery) {
      onMetadata?.(false);
      return [];
    }

    const documents = await queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {
      filters: [
        {
          field: 'search_keywords',
          op: 'ARRAY_CONTAINS',
          value: normalizedQuery,
        },
      ],
      limit: 20,
    });
    const byKeyword = documents.map(withId).filter(medicine => !medicine.archivedAt);
    const medicineMap = new Map(byKeyword.map(medicine => [medicine.id, medicine]));
    const extraSearchTermsByMedicineId = new Map<string, string[]>();

    if (normalizedQuery.length >= 2) {
      const [allMedicineDocs, batchDocs] = await Promise.all([
        queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {limit: 200}),
        queryDocuments<Omit<MedicineBatch, 'id'>>('batches', {
          allDescendants: true,
          limit: 200,
        }),
      ]);
      const localMatches = filterBySearchScore(
        allMedicineDocs.map(withId).filter(medicine => !medicine.archivedAt),
        normalizedQuery,
        medicine => [
          medicine.name,
          medicine.brand_name,
          medicine.generic_name,
          medicine.composition,
          medicine.batch_no,
          medicine.expiry_date,
          medicine.manufacturer,
          medicine.categoryName,
          medicine.locationName,
          medicine.medicineType,
          medicine.preferredSupplierName,
          ...(medicine.storageTags ?? []),
        ],
      );

      for (const medicine of localMatches) {
        medicineMap.set(medicine.id, medicine);
      }

      const matchingBatchMedicineIds = batchDocs.flatMap(batch => {
        const isMatch =
          filterBySearchScore([batch.data], normalizedQuery, item => [
            item.medicineName,
            item.batchNo,
            item.distributorName,
            item.invoiceNumber,
            item.pack,
          ]).length > 0;

        if (!isMatch) {
          return [];
        }

        extraSearchTermsByMedicineId.set(batch.data.medicineId, [
          ...(extraSearchTermsByMedicineId.get(batch.data.medicineId) ?? []),
          batch.data.batchNo,
          batch.data.distributorName,
          batch.data.invoiceNumber,
          batch.data.pack,
        ]);

        return [batch.data.medicineId];
      });

      await Promise.all(
        [...new Set(matchingBatchMedicineIds)].map(async medicineId => {
          if (!medicineMap.has(medicineId)) {
            const medicine = await getMedicineById(medicineId);
            if (medicine) {
              medicineMap.set(medicine.id, medicine);
            }
          }
        }),
      );
    }

    onMetadata?.(false);
    return filterBySearchScore([...medicineMap.values()], normalizedQuery, medicine => [
      medicine.name,
      medicine.brand_name,
      medicine.generic_name,
      medicine.composition,
      medicine.batch_no,
      medicine.manufacturer,
      medicine.categoryName,
      medicine.locationName,
      medicine.medicineType,
      medicine.preferredSupplierName,
      ...(medicine.storageTags ?? []),
      ...(extraSearchTermsByMedicineId.get(medicine.id) ?? []),
    ]).slice(0, 30);
  } catch (error) {
    throw new Error(`Unable to search medicines: ${errorMessage(error)}`);
  }
}

export async function getAllMedicinesForSearch(): Promise<Medicine[]> {
  try {
    const documents = await listDocuments<Omit<Medicine, 'id'>>(COLLECTION);

    return documents.map(withId).filter(medicine => !medicine.archivedAt);
  } catch (error) {
    throw new Error(`Unable to load medicines: ${errorMessage(error)}`);
  }
}

export async function getMedicineById(id: string): Promise<Medicine | null> {
  try {
    const document = await getDocument<Omit<Medicine, 'id'>>(COLLECTION, id);
    return document ? withId(document) : null;
  } catch (error) {
    throw new Error(`Unable to load medicine: ${errorMessage(error)}`);
  }
}

export async function addMedicine(data: NewMedicine): Promise<Medicine> {
  try {
    validateMedicineInput(data, true);
    const timestamp = nowTimestamp();
    const cleanName = data.name.trim();
    const cleanComposition = data.composition.trim();
    const genericName = data.generic_name?.trim() || cleanComposition;
    const categoryName = data.categoryName?.trim() || 'Other';
    const locationName = data.locationName?.trim() || '';
    const storageTags = data.storageTags ?? [];
    const cleanBarcode = data.barcode?.trim() || '';
    await assertBarcodeAvailable(cleanBarcode);
    const document = await createDocument<Omit<Medicine, 'id'>>(COLLECTION, {
      ...data,
      barcode: cleanBarcode,
      name: cleanName,
      brand_name: data.brand_name?.trim() || cleanName,
      generic_name: genericName,
      categoryId: data.categoryId?.trim() || 'other',
      categoryName,
      locationName,
      medicineType: data.medicineType === 'generic' ? 'generic' : 'branded',
      storageTags,
      labelNotes: data.labelNotes?.trim() || '',
      composition: cleanComposition,
      composition_key: normalizeCompositionKey(cleanComposition),
      search_keywords: generateMedicineKeywords(
        cleanName,
        cleanComposition,
        genericName,
        [
          categoryName,
          locationName,
          data.medicineType ?? 'branded',
          data.preferredSupplierName ?? '',
          ...storageTags,
        ],
      ),
      created_at: timestamp,
      updated_at: timestamp,
    });

    return withId(document);
  } catch (error) {
    throw new Error(`Unable to add medicine: ${errorMessage(error)}`);
  }
}

export async function updateMedicine(
  id: string,
  data: MedicineUpdate,
): Promise<void> {
  try {
    validateMedicineInput(data, false);
    const update: Record<string, unknown> = {
      ...data,
      updated_at: nowTimestamp(),
    };

    if (data.name !== undefined) {
      update.name = data.name.trim();
    }

    const current = await getMedicineById(id);
    if (!current) {
      throw new Error('Medicine no longer exists. Refresh inventory and try again.');
    }
    const finalName =
      data.name !== undefined ? data.name.trim() : current.name || '';
    const finalComposition =
      data.composition !== undefined
        ? data.composition.trim()
        : current.composition || '';
    const finalGeneric =
      data.generic_name !== undefined
        ? data.generic_name.trim()
        : current.generic_name || finalComposition;
    const finalCategoryName =
      data.categoryName !== undefined
        ? data.categoryName.trim() || 'Other'
        : current.categoryName || 'Other';
    const finalLocationName =
      data.locationName !== undefined
        ? data.locationName.trim()
        : current.locationName || '';
    const finalMedicineType =
      data.medicineType !== undefined
        ? data.medicineType === 'generic'
          ? 'generic'
          : 'branded'
        : current.medicineType || 'branded';
    const finalStorageTags =
      data.storageTags !== undefined
        ? data.storageTags
        : current.storageTags || [];
    const finalBarcode =
      data.barcode !== undefined
        ? data.barcode?.trim() ?? ''
        : current.barcode || '';
    await assertBarcodeAvailable(finalBarcode, id);
    const finalManufacturer =
      data.manufacturer !== undefined
        ? data.manufacturer.trim()
        : current.manufacturer || '';
    const finalSupplierName =
      data.preferredSupplierName !== undefined
        ? data.preferredSupplierName.trim()
        : current.preferredSupplierName || '';
    const finalUnitsPerStrip =
      data.units_per_strip ?? current.units_per_strip ?? 1;
    const finalStripsPerBox =
      data.strips_per_box ?? current.strips_per_box ?? 1;

    if (
      data.currentStockBaseUnits !== undefined ||
      data.units_per_strip !== undefined ||
      data.strips_per_box !== undefined
    ) {
      const finalStock =
        data.currentStockBaseUnits ??
        current.currentStockBaseUnits ??
        0;
      update.currentStockBaseUnits = finalStock;
      update.currentStockDisplay = formatStockDisplay(
        finalStock,
        finalUnitsPerStrip,
        finalStripsPerBox,
      );
    }

    update.brand_name = data.brand_name?.trim() || finalName;
    update.barcode = finalBarcode;
    update.generic_name = finalGeneric;
    update.categoryId =
      data.categoryId !== undefined
        ? data.categoryId.trim() || 'other'
        : current.categoryId || 'other';
    update.categoryName = finalCategoryName;
    update.locationName = finalLocationName;
    update.medicineType = finalMedicineType;
    update.storageTags = finalStorageTags;
    update.labelNotes =
      data.labelNotes !== undefined
        ? data.labelNotes.trim()
        : current.labelNotes || '';
    update.composition_key = normalizeCompositionKey(finalComposition);
    update.search_keywords = generateMedicineKeywords(
      finalName,
      finalComposition,
      finalGeneric,
      [
        finalBarcode,
        finalManufacturer,
        finalCategoryName,
        finalLocationName,
        finalMedicineType,
        ...finalStorageTags,
        finalSupplierName,
      ],
    );

    await updateDocument(COLLECTION, id, update);
  } catch (error) {
    throw new Error(`Unable to update medicine: ${errorMessage(error)}`);
  }
}

export async function getBrandAlternatives(
  medicine: Medicine,
): Promise<Medicine[]> {
  try {
    const key =
      medicine.composition_key ?? normalizeCompositionKey(medicine.composition);

    if (!key) {
      return [];
    }

    const documents = await queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {
      filters: [{field: 'composition_key', op: 'EQUAL', value: key}],
      limit: 20,
    });
    const directMatches = documents
      .map(withId)
      .filter(candidate => !candidate.archivedAt)
      .filter(item => item.id !== medicine.id)
      .sort((left, right) => left.name.localeCompare(right.name));

    if (directMatches.length > 0) {
      return directMatches;
    }

    const fallbackDocuments = await queryDocuments<Omit<Medicine, 'id'>>(
      COLLECTION,
      {limit: 100},
    );

    return fallbackDocuments
      .map(withId)
      .filter(candidate => !candidate.archivedAt)
      .filter(
        item =>
          item.id !== medicine.id &&
          normalizeCompositionKey(item.composition) === key,
      )
      .sort((left, right) => left.name.localeCompare(right.name))
      .slice(0, 20);
  } catch (error) {
    throw new Error(`Unable to load mapped brands: ${errorMessage(error)}`);
  }
}

export async function deleteMedicine(id: string): Promise<void> {
  try {
    const current = await getMedicineById(id);
    if (!current) {
      throw new Error('Medicine no longer exists.');
    }
    await updateDocument(COLLECTION, id, {
      archivedAt: nowTimestamp(),
      archivedBy: 'Owner',
      archiveReason: 'Archived from inventory',
      updated_at: nowTimestamp(),
    });
  } catch (error) {
    throw new Error(`Unable to archive medicine: ${errorMessage(error)}`);
  }
}

export async function getLowStockMedicines(
  threshold: number,
): Promise<Medicine[]> {
  try {
    if (!Number.isFinite(threshold) || threshold < 0) {
      throw new Error('threshold must be a non-negative number.');
    }

    const documents = await queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {
      limit: 300,
    });

    return documents
      .map(withId)
      .filter(medicine => {
        const alertAt = medicine.reorderPointBaseUnits ?? threshold;
        const stock =
          medicine.currentStockBaseUnits ?? 0;

        return alertAt > 0 && stock <= alertAt;
      })
      .sort((left, right) => {
        const leftStock = left.currentStockBaseUnits ?? 0;
        const rightStock =
          right.currentStockBaseUnits ?? 0;

        return leftStock - rightStock || left.name.localeCompare(right.name);
      });
  } catch (error) {
    throw new Error(
      `Unable to load low-stock medicines: ${errorMessage(error)}`,
    );
  }
}

export async function getNearExpiryMedicines(
  daysAhead: number,
): Promise<Medicine[]> {
  try {
    const thresholdDate = getFutureDateStr(daysAhead);
    const documents = await queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {
      filters: [
        {field: 'expiry_date', op: 'LESS_THAN_OR_EQUAL', value: thresholdDate},
      ],
      orderBy: [{field: 'expiry_date'}],
    });

    return documents
      .map(withId)
      .filter(medicine => medicine.expiry_date.length > 0);
  } catch (error) {
    throw new Error(
      `Unable to load near-expiry medicines: ${errorMessage(error)}`,
    );
  }
}

export async function getMedicinesPage(
  cursor: number | null = null,
): Promise<MedicinePage> {
  try {
    const offset = cursor ?? 0;
    const documents = await queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {
      orderBy: [{field: 'name'}],
      limit: INVENTORY_PAGE_SIZE,
      offset,
    });

    return {
      medicines: documents.map(withId).filter(medicine => !medicine.archivedAt),
      cursor:
        documents.length === INVENTORY_PAGE_SIZE
          ? offset + INVENTORY_PAGE_SIZE
          : null,
      hasMore: documents.length === INVENTORY_PAGE_SIZE,
    };
  } catch (error) {
    throw new Error(
      `Unable to load medicine inventory: ${errorMessage(error)}`,
    );
  }
}

export async function getMedicineByBarcode(barcode: string): Promise<Medicine | null> {
  try {
    const cleanBarcode = barcode.trim();
    if (!cleanBarcode) {
      return null;
    }
    const documents = await queryDocuments<Omit<Medicine, 'id'>>(COLLECTION, {
      filters: [{field: 'barcode', op: 'EQUAL', value: cleanBarcode}],
      limit: 1,
    });
    if (documents.length > 0) {
      return withId(documents[0]);
    }
    return null;
  } catch (error) {
    throw new Error(`Unable to check barcode: ${errorMessage(error)}`);
  }
}

export const medicineService = {
  searchMedicines,
  getMedicineById,
  getMedicineByBarcode,
  addMedicine,
  updateMedicine,
  deleteMedicine,
  getLowStockMedicines,
  getNearExpiryMedicines,
  getMedicinesPage,
  getAllMedicinesForSearch,
  getBrandAlternatives,
};
