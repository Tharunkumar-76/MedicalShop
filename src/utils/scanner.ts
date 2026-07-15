export type ScanPayloadKind = 'product-code' | 'url' | 'structured-qr';

export interface ParsedScanPayload {
  displayValue: string;
  lookupCode: string;
  payloadKind: ScanPayloadKind;
}

const PRODUCT_ID_KEYS = [
  'barcode',
  'barcode_value',
  'code',
  'gtin',
  'id',
  'product_id',
  'qr_value',
];

function firstProductId(value: Record<string, unknown>): string | null {
  for (const key of PRODUCT_ID_KEYS) {
    const candidate = value[key];
    if (
      (typeof candidate === 'string' || typeof candidate === 'number') &&
      String(candidate).trim()
    ) {
      return String(candidate).trim();
    }
  }
  return null;
}

export function parseScanPayload(rawValue: string): ParsedScanPayload {
  const displayValue = rawValue.trim();
  if (!displayValue) {
    throw new Error('The scanned code is empty. Please try again.');
  }

  if (displayValue.startsWith('{')) {
    try {
      const parsed = JSON.parse(displayValue) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          displayValue,
          lookupCode:
            firstProductId(parsed as Record<string, unknown>) ?? displayValue,
          payloadKind: 'structured-qr',
        };
      }
    } catch {
      // A QR code may contain ordinary text beginning with "{". Use it as-is.
    }
  }

  try {
    const url = new URL(displayValue);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      const lookupCode = PRODUCT_ID_KEYS.map(key => url.searchParams.get(key))
        .find(value => value?.trim())
        ?.trim();
      return {
        displayValue,
        lookupCode: lookupCode ?? displayValue,
        payloadKind: 'url',
      };
    }
  } catch {
    // Not a URL; treat it as a product code.
  }

  return {displayValue, lookupCode: displayValue, payloadKind: 'product-code'};
}

