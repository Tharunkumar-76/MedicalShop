import {
  childCollectionPath,
  commitWrites,
  getDocument,
  nowTimestamp,
  queryDocuments,
  type CommitWrite,
  type RestDocument,
} from '../firebase/firestoreRest';
import type {
  Distributor,
  Medicine,
  MedicineBatch,
  ParsedPurchaseInvoice,
  PurchaseOrderDraft,
  PurchaseInvoiceLineItem,
  SavePurchaseInvoiceResult,
} from '../types';
import {
  baseUnitsForPurchase,
  formatStockDisplay,
  generateMedicineKeywords,
  normalizeCompositionKey,
  stockBreakdownToBaseUnits,
} from '../utils/helpers';
import {getFirebaseErrorMessage} from '../utils/errors';
import {createMovementWrite} from './inventoryMovementService';
import {allocatePurchaseReceipt} from '../utils/reorder';

const MEDICINES = 'medicines';
const DISTRIBUTORS = 'distributors';
const PURCHASE_INVOICES = 'purchaseInvoices';
const PURCHASE_ORDER_DRAFTS = 'purchaseOrderDrafts';

function safeId(value: string): string {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return cleaned || Math.random().toString(36).slice(2, 12);
}

function asMedicine(document: RestDocument<Omit<Medicine, 'id'>>): Medicine {
  return {id: document.id, ...document.data};
}

function asDistributor(
  document: RestDocument<Omit<Distributor, 'id'>>,
): Distributor {
  return {id: document.id, ...document.data};
}

async function findMedicineByName(
  name: string,
): Promise<RestDocument<Omit<Medicine, 'id'>> | null> {
  const matches = await queryDocuments<Omit<Medicine, 'id'>>(MEDICINES, {
    filters: [{field: 'name', op: 'EQUAL', value: name}],
    limit: 1,
  });

  return matches[0] ?? null;
}

async function findMedicineByBarcode(
  barcode: string,
): Promise<RestDocument<Omit<Medicine, 'id'>> | null> {
  if (!barcode.trim()) {
    return null;
  }
  const matches = await queryDocuments<Omit<Medicine, 'id'>>(MEDICINES, {
    filters: [{field: 'barcode', op: 'EQUAL', value: barcode.trim()}],
    limit: 2,
  });
  if (matches.length > 1) {
    throw new Error(`Barcode ${barcode.trim()} is assigned to more than one medicine.`);
  }
  return matches[0] ?? null;
}

async function findDistributor(
  name: string,
  gstNumber: string,
): Promise<RestDocument<Omit<Distributor, 'id'>> | null> {
  if (gstNumber.trim()) {
    const byGst = await queryDocuments<Omit<Distributor, 'id'>>(DISTRIBUTORS, {
      filters: [{field: 'gstNumber', op: 'EQUAL', value: gstNumber.trim()}],
      limit: 1,
    });

    if (byGst[0]) {
      return byGst[0];
    }
  }

  const byName = await queryDocuments<Omit<Distributor, 'id'>>(DISTRIBUTORS, {
    filters: [{field: 'name', op: 'EQUAL', value: name.trim()}],
    limit: 1,
  });

  return byName[0] ?? null;
}

function lineBaseUnits(item: PurchaseInvoiceLineItem): number {
  return (
    baseUnitsForPurchase(
      item.qty,
      item.freeQty,
      item.unitsPerStrip,
      item.stripsPerBox,
    ) +
    stockBreakdownToBaseUnits(
      {
        boxes: 0,
        strips: item.extraStrips ?? 0,
        loose: item.looseQty ?? 0,
      },
      item.unitsPerStrip,
      item.stripsPerBox,
    )
  );
}

function validItems(items: PurchaseInvoiceLineItem[]): PurchaseInvoiceLineItem[] {
  const grouped = new Map<string, PurchaseInvoiceLineItem>();
  for (const item of items) {
    if (!item.productName.trim() || item.qty + item.freeQty <= 0) continue;
    const key = [item.barcode?.trim().toUpperCase() ?? '', item.productName.trim().toLowerCase(), item.batchNo.trim().toLowerCase(), item.expiryDate].join('|');
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {...item});
      continue;
    }
    existing.qty += item.qty;
    existing.freeQty += item.freeQty;
    existing.extraStrips = (existing.extraStrips ?? 0) + (item.extraStrips ?? 0);
    existing.looseQty = (existing.looseQty ?? 0) + (item.looseQty ?? 0);
    existing.amount += item.amount;
  }
  return [...grouped.values()];
}

export async function savePurchaseInvoice(
  invoice: ParsedPurchaseInvoice,
): Promise<SavePurchaseInvoiceResult> {
  try {
    const items = validItems(invoice.items);

    if (!invoice.header.distributorName.trim()) {
      throw new Error('Distributor name is required.');
    }
    if (!invoice.header.invoiceNumber.trim()) {
      throw new Error('Invoice number is required.');
    }
    if (items.length === 0) {
      throw new Error('Add at least one medicine row.');
    }

    const timestamp = nowTimestamp();
    const distributorDocument = await findDistributor(
      invoice.header.distributorName,
      invoice.header.distributorGstNumber,
    );
    const existingDistributor = distributorDocument
      ? asDistributor(distributorDocument)
      : null;
    const distributorId =
      existingDistributor?.id ??
      safeId(
        invoice.header.distributorGstNumber ||
          invoice.header.distributorName ||
          'distributor',
      );
    const invoiceId = safeId(
      `${distributorId}-${invoice.header.invoiceNumber}`,
    );
    const invoicePath = `${PURCHASE_INVOICES}/${invoiceId}`;
    const existingInvoice = await getDocument<Record<string, unknown>>(
      PURCHASE_INVOICES,
      invoiceId,
    );
    if (existingInvoice) {
      throw new Error(
        'This supplier bill is already saved. Use a different bill number to record another purchase.',
      );
    }
    const openOrderDocuments = await queryDocuments<Omit<PurchaseOrderDraft, 'id'>>(
      PURCHASE_ORDER_DRAFTS,
      {orderBy: [{field: 'createdAt', direction: 'ASCENDING'}], limit: 200},
    );
    const openOrders = openOrderDocuments.filter(document => {
      const order = document.data;
      return (
        order.supplierName.trim().toLowerCase() ===
          invoice.header.distributorName.trim().toLowerCase() &&
        order.status !== 'completed'
      );
    });
    const writes: CommitWrite[] = [];
    let medicinesAdded = 0;
    let medicinesUpdated = 0;
    let batchesCreated = 0;
    let invoiceTotalBaseUnits = 0;
    const medicineIds = new Set<string>();
    const receivedByMedicine = new Map<string, number>();

    writes.push({
      type: 'set',
      path: `${DISTRIBUTORS}/${distributorId}`,
      data: {
        name: invoice.header.distributorName.trim(),
        gstNumber: invoice.header.distributorGstNumber.trim(),
        phone: invoice.header.distributorPhone.trim(),
        address: invoice.header.distributorAddress.trim(),
        invoiceCount: (existingDistributor?.invoiceCount ?? 0) + 1,
        medicinesSuppliedCount:
          (existingDistributor?.medicinesSuppliedCount ?? 0) + items.length,
        currentStockBaseUnits: existingDistributor?.currentStockBaseUnits ?? 0,
        totalPurchaseAmount:
          (existingDistributor?.totalPurchaseAmount ?? 0) +
          invoice.header.totalAmount,
        lastInvoiceDate: invoice.header.invoiceDate,
        createdAt: existingDistributor?.createdAt ?? timestamp,
        updatedAt: timestamp,
      },
      updateTime: distributorDocument?.updateTime,
    });

    writes.push({
      type: 'set',
      path: invoicePath,
      data: {
        distributorId,
        distributorName: invoice.header.distributorName.trim(),
        distributorGstNumber: invoice.header.distributorGstNumber.trim(),
        distributorPhone: invoice.header.distributorPhone.trim(),
        distributorAddress: invoice.header.distributorAddress.trim(),
        invoiceNumber: invoice.header.invoiceNumber.trim(),
        invoiceDate: invoice.header.invoiceDate,
        gstNumber: invoice.header.gstNumber.trim(),
        dlNumber: invoice.header.dlNumber.trim(),
        subtotal: invoice.header.subtotal,
        discountAmount: invoice.header.discountAmount,
        gstAmount: invoice.header.gstAmount,
        roundOff: invoice.header.roundOff,
        totalAmount: invoice.header.totalAmount,
        itemCount: items.length,
        rawText: invoice.rawText ?? '',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    });

    for (const [index, item] of items.entries()) {
      const productName = item.productName.trim();
      const genericName = item.genericName.trim() || item.productName.trim();
      const categoryName = item.categoryName?.trim() || 'Other';
      const locationName = item.locationName?.trim() || '';
      const medicineType = item.medicineType === 'generic' ? 'generic' : 'branded';
      const storageTags = item.storageTags ?? [];
      const compositionKey = normalizeCompositionKey(genericName);
      const totalBaseUnits = lineBaseUnits(item);
      invoiceTotalBaseUnits += totalBaseUnits;
      const medicineDocument =
        (await findMedicineByBarcode(item.barcode ?? '')) ??
        (await findMedicineByName(productName));
      const existingMedicine = medicineDocument
        ? asMedicine(medicineDocument)
        : null;
      const barcode = item.barcode?.trim() || existingMedicine?.barcode || '';
      const manufacturer =
        item.manufacturer?.trim() || existingMedicine?.manufacturer || '';
      const medicineId =
        existingMedicine?.id ?? safeId(`${productName}-${genericName}`);
      const existingBaseStock =
        existingMedicine?.currentStockBaseUnits ??
        0;
      const nextBaseStock = existingBaseStock + totalBaseUnits;

      if (existingMedicine) {
        medicinesUpdated += 1;
      } else {
        medicinesAdded += 1;
      }

      medicineIds.add(medicineId);
      receivedByMedicine.set(
        medicineId,
        (receivedByMedicine.get(medicineId) ?? 0) + totalBaseUnits,
      );

      writes.push({
        type: 'set',
        path: `${MEDICINES}/${medicineId}`,
        data: {
          ...(existingMedicine ?? {}),
          name: productName,
          brand_name: productName,
          barcode,
          generic_name: genericName,
          composition: genericName,
          composition_key: compositionKey,
          manufacturer,
          categoryId: item.categoryId || existingMedicine?.categoryId || 'other',
          categoryName,
          locationName,
          medicineType,
          storageTags,
          labelNotes: item.labelNotes?.trim() || existingMedicine?.labelNotes || '',
          preferredSupplierName:
            invoice.header.distributorName.trim() ||
            existingMedicine?.preferredSupplierName ||
            '',
          pack: item.pack,
          units_per_strip: item.unitsPerStrip,
          strips_per_box: item.stripsPerBox,
          mrp: item.mrp || existingMedicine?.mrp || 0,
          mrp_box: item.mrpBox || existingMedicine?.mrp_box || 0,
          mrp_strip: item.mrpStrip || existingMedicine?.mrp_strip || 0,
          mrp_tablet: item.mrpTablet || existingMedicine?.mrp_tablet || 0,
          purchase_price: item.rate || existingMedicine?.purchase_price || 0,
          currentStockBaseUnits: nextBaseStock,
          currentStockDisplay: formatStockDisplay(
            nextBaseStock,
            item.unitsPerStrip,
            item.stripsPerBox,
          ),
          batch_no: item.batchNo,
          expiry_date: item.expiryDate,
          search_keywords: generateMedicineKeywords(
            productName,
            genericName,
            genericName,
            [
              barcode,
              manufacturer,
              categoryName,
              locationName,
              medicineType,
              ...storageTags,
            ],
          ),
          created_at: existingMedicine?.created_at ?? timestamp,
          updated_at: timestamp,
        },
        updateTime: medicineDocument?.updateTime,
      });

      const itemPath = `${childCollectionPath(invoicePath, 'items')}/${safeId(
        `${index + 1}-${productName}`,
      )}`;
      writes.push({
        type: 'set',
        path: itemPath,
        data: {
          medicineId,
          medicineName: productName,
          distributorId,
          distributorName: invoice.header.distributorName.trim(),
          invoiceId,
          invoiceNumber: invoice.header.invoiceNumber.trim(),
          ...item,
          totalBaseUnits,
          createdAt: timestamp,
        },
      });

      const batchId = safeId(
        `${item.batchNo || invoice.header.invoiceNumber}-${item.expiryDate}`,
      );
      const batchPath = `${MEDICINES}/${medicineId}/batches/${batchId}`;
      const existingBatch = await getDocument<Omit<MedicineBatch, 'id'>>(
        `${MEDICINES}/${medicineId}/batches`,
        batchId,
      );
      const existingBatchUnits = existingBatch?.data.availableBaseUnits ?? 0;

      writes.push({
        type: 'set',
        path: batchPath,
        data: {
          medicineId,
          medicineName: productName,
          distributorId,
          distributorName: invoice.header.distributorName.trim(),
          invoiceId,
          invoiceNumber: invoice.header.invoiceNumber.trim(),
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
          pack: item.pack,
          unitsPerStrip: item.unitsPerStrip,
          stripsPerBox: item.stripsPerBox,
          purchasedQty: item.qty,
          freeQty: item.freeQty,
          totalBaseUnits:
            (existingBatch?.data.totalBaseUnits ?? 0) + totalBaseUnits,
          availableBaseUnits: existingBatchUnits + totalBaseUnits,
          rate: item.rate,
          amount: item.amount,
          mrp: item.mrp,
          gstPercent: item.gstPercent,
          discountPercent: item.discountPercent,
          purchaseDate: invoice.header.invoiceDate,
          createdAt: existingBatch?.data.createdAt ?? timestamp,
          updatedAt: timestamp,
        },
        updateTime: existingBatch?.updateTime,
      });
      const movement = createMovementWrite({
        type: 'purchase',
        medicineId,
        medicineName: productName,
        batchId,
        batchNo: item.batchNo,
        quantityBaseUnits: totalBaseUnits,
        stockBefore: existingBaseStock,
        stockAfter: nextBaseStock,
        referenceType: 'purchase-invoice',
        referenceId: invoiceId,
        operatorName: 'Owner',
      });
      writes.push(movement.write);
      batchesCreated += 1;
    }

    const distributorUpdate = writes[0];
    if (distributorUpdate.type === 'set') {
      distributorUpdate.data.currentStockBaseUnits =
        (existingDistributor?.currentStockBaseUnits ?? 0) + invoiceTotalBaseUnits;
      distributorUpdate.data.medicinesSuppliedCount =
        (existingDistributor?.medicinesSuppliedCount ?? 0) + medicineIds.size;
    }

    const {updatedOrders, linkedOrderIds} = allocatePurchaseReceipt(
      openOrders.map(document => ({id: document.id, ...document.data})),
      receivedByMedicine,
      invoiceId,
      timestamp,
    );
    for (const order of updatedOrders) {
      if (!linkedOrderIds.includes(order.id)) {
        continue;
      }
      writes.push({
        type: 'set',
        path: `${PURCHASE_ORDER_DRAFTS}/${order.id}`,
        data: {
          items: order.items,
          status: order.status,
          linkedPurchaseInvoiceIds: order.linkedPurchaseInvoiceIds,
          updatedAt: order.updatedAt,
        },
      });
    }
    const invoiceWrite = writes.find(write => write.type === 'set' && write.path === invoicePath);
    if (invoiceWrite?.type === 'set' && linkedOrderIds.length > 0) {
      invoiceWrite.data.linkedPurchaseOrderIds = linkedOrderIds;
    }

    await commitWrites(writes);

    return {
      invoiceId,
      distributorId,
      medicinesAdded,
      medicinesUpdated,
      batchesCreated,
      itemsSaved: items.length,
    };
  } catch (error) {
    throw new Error(
      `Unable to save purchase invoice: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export const purchaseInvoiceService = {
  savePurchaseInvoice,
};
