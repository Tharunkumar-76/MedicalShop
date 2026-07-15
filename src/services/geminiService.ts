import Config from 'react-native-config';

import type {
  ParsedMedicine,
  ParsedPurchaseInvoice,
  MedicinePackSuggestion,
  PurchaseInvoiceHeader,
  PurchaseInvoiceLineItem,
} from '../types';
import {
  getTodayStr,
  inferStripsPerBox,
  inferUnitsPerStrip,
  isDateStr,
} from '../utils/helpers';

const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_MODEL = 'gemini-3.5-flash';
const REQUEST_TIMEOUT_MS = 45_000;
const MAX_OCR_TEXT_LENGTH = 60_000;

const PARSER_PROMPT = `You are a medicine bill parser. Given raw OCR text from an Indian pharma distributor invoice, extract each medicine as JSON with fields:
name (string), quantity (number), batch_no (string or null),
expiry_date (YYYY-MM-DD or null), mrp (number or null),
purchase_price (number or null).
Return a JSON array. If a field is missing, use null.
Ignore non-medicine lines, headers, totals, GST rows.`;

const INVOICE_PARSER_PROMPT = `You are a pharma GST purchase invoice parser for an Indian medical shop.
Given raw OCR text from a distributor bill, extract:
1. header:
   distributorName, distributorGstNumber, distributorPhone, distributorAddress,
   invoiceNumber, invoiceDate (YYYY-MM-DD), gstNumber, dlNumber,
   subtotal, discountAmount, gstAmount, roundOff, totalAmount.
2. items array:
   productName, barcode, genericName, manufacturer, pack, batchNo, expiryDate (YYYY-MM-DD),
   qty, freeQty, unitsPerStrip, stripsPerBox, rate, amount, mrp,
   mrpBox, mrpStrip, mrpTablet, gstPercent, discountPercent.

Rules:
- Return only JSON.
- If a field is missing use "" for strings and 0 for numbers.
- qty and freeQty are purchase quantities from the bill.
- Convert expiry like 05/29 or 05-29 to 2029-05-01.
- Parse pack like 10S as unitsPerStrip=10, stripsPerBox=1.
- Ignore tax summary lines, totals, HSN summary rows, and non-product lines.`;

const MEDICINE_PACK_PROMPT = `You are reading OCR text from the front and back of one medicine pack sold in India.
Extract one JSON object with: medicineName, genericName, dosageStrength, dosageForm,
manufacturer, pack, batchNo, expiryDate (YYYY-MM-DD), mrp, gstPercent.
Do not invent missing values. Use "" for missing strings and 0 for missing numbers.
Convert expiry such as 05/29 to 2029-05-01. Return JSON only.`;

const RESPONSE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      name: {type: 'string'},
      quantity: {type: ['integer', 'null']},
      batch_no: {type: ['string', 'null']},
      expiry_date: {type: ['string', 'null'], format: 'date'},
      mrp: {type: ['number', 'null']},
      purchase_price: {type: ['number', 'null']},
    },
    required: [
      'name',
      'quantity',
      'batch_no',
      'expiry_date',
      'mrp',
      'purchase_price',
    ],
  },
};

const INVOICE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    header: {
      type: 'object',
      properties: {
        distributorName: {type: 'string'},
        distributorGstNumber: {type: 'string'},
        distributorPhone: {type: 'string'},
        distributorAddress: {type: 'string'},
        invoiceNumber: {type: 'string'},
        invoiceDate: {type: 'string'},
        gstNumber: {type: 'string'},
        dlNumber: {type: 'string'},
        subtotal: {type: 'number'},
        discountAmount: {type: 'number'},
        gstAmount: {type: 'number'},
        roundOff: {type: 'number'},
        totalAmount: {type: 'number'},
      },
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          productName: {type: 'string'},
          barcode: {type: 'string'},
          genericName: {type: 'string'},
          manufacturer: {type: 'string'},
          pack: {type: 'string'},
          batchNo: {type: 'string'},
          expiryDate: {type: 'string'},
          qty: {type: 'number'},
          freeQty: {type: 'number'},
          unitsPerStrip: {type: 'number'},
          stripsPerBox: {type: 'number'},
          rate: {type: 'number'},
          amount: {type: 'number'},
          mrp: {type: 'number'},
          mrpBox: {type: 'number'},
          mrpStrip: {type: 'number'},
          mrpTablet: {type: 'number'},
          gstPercent: {type: 'number'},
          discountPercent: {type: 'number'},
        },
      },
    },
  },
};

const MEDICINE_PACK_SCHEMA = {
  type: 'object',
  properties: {
    medicineName: {type: 'string'},
    genericName: {type: 'string'},
    dosageStrength: {type: 'string'},
    dosageForm: {type: 'string'},
    manufacturer: {type: 'string'},
    pack: {type: 'string'},
    batchNo: {type: 'string'},
    expiryDate: {type: 'string'},
    mrp: {type: 'number'},
    gstPercent: {type: 'number'},
  },
};

interface GeminiResponse {
  outputText?: string;
  output_text?: string;
  candidates?: Array<{
    content?: {
      parts?: Array<{text?: string}>;
    };
  }>;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function normalizeExpiry(value: unknown): string {
  const raw = stringValue(value);

  if (isDateStr(raw)) {
    return raw;
  }

  const match = raw.match(/^(\d{1,2})[/-](\d{2,4})$/);
  if (!match) {
    return '';
  }

  const month = Number(match[1]);
  const rawYear = Number(match[2]);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;

  if (month < 1 || month > 12) {
    return '';
  }

  return `${year}-${String(month).padStart(2, '0')}-01`;
}

function blankInvoice(): ParsedPurchaseInvoice {
  return {
    header: {
      distributorName: '',
      distributorGstNumber: '',
      distributorPhone: '',
      distributorAddress: '',
      invoiceNumber: '',
      invoiceDate: getTodayStr(),
      gstNumber: '',
      dlNumber: '',
      subtotal: 0,
      discountAmount: 0,
      gstAmount: 0,
      roundOff: 0,
      totalAmount: 0,
    },
    items: [],
  };
}

export function normalizeParsedMedicines(value: unknown): ParsedMedicine[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map(item => {
      const expiryDate = nullableString(item.expiry_date);
      const rawQuantity = nullableNumber(item.quantity);

      return {
        name: nullableString(item.name) ?? '',
        quantity:
          rawQuantity === null ? 0 : Math.max(0, Math.trunc(rawQuantity)),
        batch_no: nullableString(item.batch_no),
        expiry_date:
          expiryDate !== null && isDateStr(expiryDate) ? expiryDate : null,
        mrp: nullableNumber(item.mrp),
        purchase_price: nullableNumber(item.purchase_price),
      };
    })
    .filter(item => item.name.length > 0);
}

export function normalizeParsedInvoice(value: unknown): ParsedPurchaseInvoice {
  if (typeof value !== 'object' || value === null) {
    return blankInvoice();
  }

  const record = value as Record<string, unknown>;
  const headerRecord =
    typeof record.header === 'object' && record.header !== null
      ? (record.header as Record<string, unknown>)
      : {};
  const header: PurchaseInvoiceHeader = {
    distributorName: stringValue(headerRecord.distributorName),
    distributorGstNumber: stringValue(headerRecord.distributorGstNumber),
    distributorPhone: stringValue(headerRecord.distributorPhone),
    distributorAddress: stringValue(headerRecord.distributorAddress),
    invoiceNumber: stringValue(headerRecord.invoiceNumber),
    invoiceDate: isDateStr(stringValue(headerRecord.invoiceDate))
      ? stringValue(headerRecord.invoiceDate)
      : getTodayStr(),
    gstNumber: stringValue(headerRecord.gstNumber),
    dlNumber: stringValue(headerRecord.dlNumber),
    subtotal: numberValue(headerRecord.subtotal),
    discountAmount: numberValue(headerRecord.discountAmount),
    gstAmount: numberValue(headerRecord.gstAmount),
    roundOff: numberValue(headerRecord.roundOff),
    totalAmount: numberValue(headerRecord.totalAmount),
  };
  const rawItems = Array.isArray(record.items) ? record.items : [];
  const items: PurchaseInvoiceLineItem[] = rawItems
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((item, index) => {
      const pack = stringValue(item.pack);
      const unitsPerStrip =
        Math.trunc(numberValue(item.unitsPerStrip)) || inferUnitsPerStrip(pack);
      const stripsPerBox =
        Math.trunc(numberValue(item.stripsPerBox)) || inferStripsPerBox(pack);

      return {
        localId: `${Date.now()}-${index}`,
        productName: stringValue(item.productName),
        barcode: stringValue(item.barcode),
        genericName: stringValue(item.genericName),
        manufacturer: stringValue(item.manufacturer),
        pack,
        batchNo: stringValue(item.batchNo),
        expiryDate: normalizeExpiry(item.expiryDate),
        qty: Math.trunc(numberValue(item.qty)),
        freeQty: Math.trunc(numberValue(item.freeQty)),
        extraStrips: Math.trunc(numberValue(item.extraStrips)),
        looseQty: Math.trunc(numberValue(item.looseQty)),
        unitsPerStrip: Math.max(1, unitsPerStrip),
        stripsPerBox: Math.max(1, stripsPerBox),
        rate: numberValue(item.rate),
        amount: numberValue(item.amount),
        mrp: numberValue(item.mrp),
        mrpBox: numberValue(item.mrpBox),
        mrpStrip: numberValue(item.mrpStrip),
        mrpTablet: numberValue(item.mrpTablet),
        gstPercent: numberValue(item.gstPercent),
        discountPercent: numberValue(item.discountPercent),
        categoryId: 'other',
        categoryName: 'Other',
        locationName: '',
        medicineType: 'branded' as const,
        storageTags: [],
        labelNotes: '',
      };
    })
    .filter(item => item.productName.length > 0);

  return {header, items};
}

export function normalizeMedicinePackSuggestion(
  value: unknown,
  barcode: string,
  rawText: string,
): MedicinePackSuggestion {
  const record =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const suggestion: MedicinePackSuggestion = {
    barcode: barcode.trim(),
    medicineName: stringValue(record.medicineName),
    genericName: stringValue(record.genericName),
    dosageStrength: stringValue(record.dosageStrength),
    dosageForm: stringValue(record.dosageForm),
    manufacturer: stringValue(record.manufacturer),
    pack: stringValue(record.pack),
    batchNo: stringValue(record.batchNo),
    expiryDate: normalizeExpiry(record.expiryDate),
    mrp: numberValue(record.mrp),
    gstPercent: numberValue(record.gstPercent),
    rawText,
    suggestedFields: [],
  };
  suggestion.suggestedFields = Object.entries(suggestion)
    .filter(
      ([key, fieldValue]) =>
        !['barcode', 'rawText', 'suggestedFields'].includes(key) &&
        fieldValue !== '' &&
        fieldValue !== 0,
    )
    .map(([key]) => key);
  return suggestion;
}

function extractResponseText(response: GeminiResponse): string | null {
  if (typeof response.outputText === 'string' && response.outputText.trim()) {
    return response.outputText.trim();
  }
  if (typeof response.output_text === 'string' && response.output_text.trim()) {
    return response.output_text.trim();
  }

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .map(part => part.text ?? '')
    .join('')
    .trim();

  return text || null;
}

function parseJsonText(text: string): unknown {
  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim());
    }

    const start = trimmed.indexOf('[');
    const end = trimmed.lastIndexOf(']');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }

    throw new Error('Gemini returned text that was not valid JSON.');
  }
}

export async function parseBillText(rawText: string): Promise<ParsedMedicine[]> {
  const apiKey = Config.GEMINI_API_KEY?.trim();

  if (!apiKey || !rawText.trim()) {
    return [];
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model: GEMINI_MODEL,
        input: `${PARSER_PROMPT}\n\nOCR TEXT:\n${rawText
          .trim()
          .slice(0, MAX_OCR_TEXT_LENGTH)}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
        temperature: 0,
      }),
      signal: controller.signal as never,
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as GeminiResponse;
    const text = extractResponseText(payload);

    if (!text) {
      return [];
    }

    return normalizeParsedMedicines(parseJsonText(text));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export async function parsePurchaseInvoiceText(
  rawText: string,
): Promise<ParsedPurchaseInvoice> {
  const apiKey = Config.GEMINI_API_KEY?.trim();

  if (!apiKey || !rawText.trim()) {
    return {...blankInvoice(), rawText};
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model: GEMINI_MODEL,
        input: `${INVOICE_PARSER_PROMPT}\n\nOCR TEXT:\n${rawText
          .trim()
          .slice(0, MAX_OCR_TEXT_LENGTH)}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: INVOICE_RESPONSE_SCHEMA,
        },
        temperature: 0,
      }),
      signal: controller.signal as never,
    });

    if (!response.ok) {
      return {...blankInvoice(), rawText};
    }

    const payload = (await response.json()) as GeminiResponse;
    const text = extractResponseText(payload);

    if (!text) {
      return {...blankInvoice(), rawText};
    }

    return {...normalizeParsedInvoice(parseJsonText(text)), rawText};
  } catch {
    return {...blankInvoice(), rawText};
  } finally {
    clearTimeout(timeout);
  }
}

export async function parseMedicinePackText(
  rawText: string,
  barcode: string,
): Promise<MedicinePackSuggestion> {
  const apiKey = Config.GEMINI_API_KEY?.trim();
  if (!apiKey || !rawText.trim()) {
    return normalizeMedicinePackSuggestion({}, barcode, rawText);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-goog-api-key': apiKey},
      body: JSON.stringify({
        model: GEMINI_MODEL,
        input: `${MEDICINE_PACK_PROMPT}\n\nPACK OCR TEXT:\n${rawText
          .trim()
          .slice(0, MAX_OCR_TEXT_LENGTH)}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MEDICINE_PACK_SCHEMA,
        },
        temperature: 0,
      }),
      signal: controller.signal as never,
    });
    if (!response.ok) {
      return normalizeMedicinePackSuggestion({}, barcode, rawText);
    }
    const payload = (await response.json()) as GeminiResponse;
    const text = extractResponseText(payload);
    return normalizeMedicinePackSuggestion(
      text ? parseJsonText(text) : {},
      barcode,
      rawText,
    );
  } catch {
    return normalizeMedicinePackSuggestion({}, barcode, rawText);
  } finally {
    clearTimeout(timeout);
  }
}

export const geminiService = {
  parseBillText,
  parseMedicinePackText,
  parsePurchaseInvoiceText,
};
