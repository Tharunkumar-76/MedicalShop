const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function generateKeywords(name: string): string[] {
  const normalizedName = name.trim().toLowerCase().replace(/\s+/g, ' ');

  if (!normalizedName) {
    return [];
  }

  const terms = new Set<string>([normalizedName]);
  const words = normalizedName.split(' ');

  for (const term of [normalizedName, ...words]) {
    for (let length = 1; length <= term.length; length += 1) {
      terms.add(term.slice(0, length));
    }
  }

  return [...terms];
}

export function normalizeCompositionKey(composition: string): string {
  return composition
    .trim()
    .toLowerCase()
    .replace(/[`'"]/g, '')
    .replace(/\b(tablet|tab|capsule|cap|syrup|inj|injection|cream|ointment)\b/g, ' ')
    .replace(/\s*(mg|mcg|g|gm|ml|iu|%)\s*/g, '$1 ')
    .replace(/[,+/&|]+/g, ' ')
    .replace(/[^a-z0-9.%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function generateMedicineKeywords(
  brandName: string,
  composition: string,
  genericName = '',
  extraTerms: string[] = [],
): string[] {
  const terms = new Set<string>();

  for (const value of [brandName, genericName, composition, ...extraTerms]) {
    for (const keyword of generateKeywords(value)) {
      terms.add(keyword);
    }
  }

  const compositionKey = normalizeCompositionKey(composition);
  if (compositionKey) {
    terms.add(compositionKey);
    for (const keyword of generateKeywords(compositionKey)) {
      terms.add(keyword);
    }
  }

  return [...terms];
}

export function getTodayStr(): string {
  return formatLocalDate(new Date());
}

export function getDateStr(daysAgo: number): string {
  if (!Number.isInteger(daysAgo)) {
    throw new Error('daysAgo must be an integer.');
  }

  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);

  return formatLocalDate(date);
}

export function getFutureDateStr(daysAhead: number): string {
  if (!Number.isInteger(daysAhead) || daysAhead < 0) {
    throw new Error('daysAhead must be a non-negative integer.');
  }

  return getDateStr(-daysAhead);
}

export function isDateStr(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export function normalizeDateInput(value: string): string {
  const clean = value.trim();

  if (!clean) {
    return '';
  }

  if (isDateStr(clean)) {
    return clean;
  }

  const slashMatch = clean.match(/^(\d{1,2})[/-](\d{2}|\d{4})$/);
  if (slashMatch) {
    const month = slashMatch[1].padStart(2, '0');
    const rawYear = slashMatch[2];
    const year =
      rawYear.length === 2 ? `20${rawYear}` : rawYear.padStart(4, '0');
    const formatted = `${year}-${month}-01`;

    return isDateStr(formatted) ? formatted : clean;
  }

  const digits = clean.replace(/\D/g, '');
  if (digits.length === 4) {
    const formatted = `20${digits.slice(2)}-${digits.slice(0, 2)}-01`;

    return isDateStr(formatted) ? formatted : clean;
  }
  if (digits.length === 6) {
    const formatted = `${digits.slice(2)}-${digits.slice(0, 2)}-01`;

    return isDateStr(formatted) ? formatted : clean;
  }
  if (digits.length === 8) {
    const formatted = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;

    return isDateStr(formatted) ? formatted : clean;
  }

  return clean;
}

export function isExpiryWithinMonths(
  expiryDate: string,
  monthsAhead: number,
): boolean {
  if (!isDateStr(expiryDate) || !Number.isInteger(monthsAhead) || monthsAhead < 0) {
    return false;
  }

  const [year, month, day] = expiryDate.split('-').map(Number);
  const expiry = new Date(year, month - 1, day, 23, 59, 59, 999);
  const threshold = new Date();
  threshold.setHours(23, 59, 59, 999);
  threshold.setMonth(threshold.getMonth() + monthsAhead);

  return expiry <= threshold;
}

export function formatRupees(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '₹0.00';
  }

  return `₹${amount.toFixed(2)}`;
}

export function daysUntilDate(dateString: string): number | null {
  if (!isDateStr(dateString)) {
    return null;
  }

  const [year, month, day] = dateString.split('-').map(Number);
  const target = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Math.round(
    (target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000),
  );
}

export function inferUnitsPerStrip(pack: string): number {
  const normalized = pack.trim().toLowerCase();
  const match =
    normalized.match(/(\d+)\s*(tab|tabs|tablet|tablets|cap|caps|capsule|capsules)/) ??
    normalized.match(/(\d+)\s*[x×]\s*(\d+)/);

  if (!match) {
    return 1;
  }

  if (match.length >= 3 && Number(match[2])) {
    return Math.max(1, Number(match[2]));
  }

  return Math.max(1, Number(match[1]));
}

export function inferStripsPerBox(pack: string): number {
  const normalized = pack.trim().toLowerCase();

  // Pattern: "10x10" or "10 × 10" — first number is strips per box
  const multiMatch = normalized.match(/(\d+)\s*[x×]\s*(\d+)/);
  if (multiMatch) {
    return Math.max(1, Number(multiMatch[1]));
  }

  // Pattern: "10 strips per box" or "10 strips in one box"
  const stripBoxMatch = normalized.match(/(\d+)\s*strip/);
  if (stripBoxMatch) {
    return Math.max(1, Number(stripBoxMatch[1]));
  }

  return 1;
}

export function baseUnitsForPurchase(
  qty: number,
  freeQty: number,
  unitsPerStrip: number,
  stripsPerBox = 1,
): number {
  return (
    Math.max(0, Math.trunc(qty + freeQty)) *
    Math.max(1, Math.trunc(unitsPerStrip)) *
    Math.max(1, Math.trunc(stripsPerBox))
  );
}

export interface StockBreakdown {
  boxes: number;
  strips: number;
  loose: number;
}

export function stockBreakdownToBaseUnits(
  breakdown: StockBreakdown,
  unitsPerStrip: number,
  stripsPerBox = 1,
): number {
  const cleanBoxes = Math.max(0, Math.trunc(breakdown.boxes));
  const cleanStrips = Math.max(0, Math.trunc(breakdown.strips));
  const cleanLoose = Math.max(0, Math.trunc(breakdown.loose));
  const cleanUnitsPerStrip = Math.max(1, Math.trunc(unitsPerStrip));
  const cleanStripsPerBox = Math.max(1, Math.trunc(stripsPerBox));

  return (
    cleanBoxes * cleanStripsPerBox * cleanUnitsPerStrip +
    cleanStrips * cleanUnitsPerStrip +
    cleanLoose
  );
}

export function baseUnitsToStockBreakdown(
  baseUnits: number,
  unitsPerStrip: number,
  stripsPerBox = 1,
): StockBreakdown {
  const cleanBaseUnits = Math.max(0, Math.trunc(baseUnits));
  const cleanUnitsPerStrip = Math.max(1, Math.trunc(unitsPerStrip));
  const cleanStripsPerBox = Math.max(1, Math.trunc(stripsPerBox));
  const unitsPerBox = cleanUnitsPerStrip * cleanStripsPerBox;
  const boxes = Math.floor(cleanBaseUnits / unitsPerBox);
  const afterBoxes = cleanBaseUnits % unitsPerBox;
  const strips = Math.floor(afterBoxes / cleanUnitsPerStrip);
  const loose = afterBoxes % cleanUnitsPerStrip;

  return {boxes, strips, loose};
}

export function baseUnitsForSale(
  unitType: 'box' | 'strip' | 'loose',
  quantity: number,
  unitsPerStrip: number,
  stripsPerBox = 1,
): number {
  const cleanQuantity = Math.max(0, Math.trunc(quantity));
  const cleanUnitsPerStrip = Math.max(1, Math.trunc(unitsPerStrip));
  const cleanStripsPerBox = Math.max(1, Math.trunc(stripsPerBox));

  if (unitType === 'box') {
    return cleanQuantity * cleanStripsPerBox * cleanUnitsPerStrip;
  }

  if (unitType === 'strip') {
    return cleanQuantity * cleanUnitsPerStrip;
  }

  return cleanQuantity;
}

export function formatStockDisplay(
  baseUnits: number,
  unitsPerStrip: number,
  stripsPerBox = 1,
): string {
  const cleanBaseUnits = Math.max(0, Math.trunc(baseUnits));
  const cleanUnitsPerStrip = Math.max(1, Math.trunc(unitsPerStrip));
  const cleanStripsPerBox = Math.max(1, Math.trunc(stripsPerBox));
  const unitsPerBox = cleanUnitsPerStrip * cleanStripsPerBox;
  const boxes = Math.floor(cleanBaseUnits / unitsPerBox);
  const afterBoxes = cleanBaseUnits % unitsPerBox;
  const strips = Math.floor(afterBoxes / cleanUnitsPerStrip);
  const loose = afterBoxes % cleanUnitsPerStrip;
  const parts: string[] = [];

  if (boxes > 0) {
    if (cleanStripsPerBox === 1) {
      parts.push(`${boxes} strip`);
    } else {
      parts.push(`${boxes} box`);
    }
  }
  if (strips > 0) {
    parts.push(`${strips} strip`);
  }
  if (loose > 0 || parts.length === 0) {
    parts.push(`${loose} loose`);
  }

  return parts.join(' + ');
}
