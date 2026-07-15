import {readFile} from 'node:fs/promises';
import path from 'node:path';

import {applicationDefault, getApps, initializeApp} from 'firebase-admin/app';
import {FieldValue, getFirestore} from 'firebase-admin/firestore';
import {parse} from 'csv-parse/sync';

type CsvRow = Record<string, string | undefined>;

interface SeedMedicine {
  name: string;
  composition: string;
  manufacturer: string;
  mrp: number;
  purchase_price: number;
  currentStockBaseUnits: number;
  batch_no: string;
  expiry_date: string;
  search_keywords: string[];
}

const BATCH_SIZE = 500;

function getColumn(row: CsvRow, aliases: string[]): string {
  for (const alias of aliases) {
    const value = row[alias];

    if (value?.trim()) {
      return value.trim();
    }
  }

  return '';
}

function parseNumber(value: string, fallback = 0): number {
  const normalized = value.replace(/[₹,\s]/g, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeDate(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    return '';
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);

  if (!match) {
    throw new Error(`Unsupported expiry date "${value}". Use YYYY-MM-DD.`);
  }

  const [, day, month, rawYear] = match;
  const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;

  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function generateKeywords(name: string): string[] {
  const normalizedName = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const terms = new Set<string>([normalizedName]);

  for (const term of [normalizedName, ...normalizedName.split(' ')]) {
    for (let length = 1; length <= term.length; length += 1) {
      terms.add(term.slice(0, length));
    }
  }

  return [...terms];
}

function mapRow(row: CsvRow, rowNumber: number): SeedMedicine {
  const name = getColumn(row, ['name', 'medicineName', 'medicine']);

  if (!name) {
    throw new Error(`Row ${rowNumber}: medicine name is required.`);
  }

  return {
    name,
    composition: getColumn(row, ['composition', 'salt_composition', 'salt']),
    manufacturer: getColumn(row, [
      'manufacturer',
      'manufacturer_name',
      'company',
    ]),
    mrp: parseNumber(getColumn(row, ['mrp', 'price'])),
    purchase_price: parseNumber(
      getColumn(row, ['purchase_price', 'cost_price', 'buy_price']),
    ),
    currentStockBaseUnits: Math.max(
      0,
      Math.trunc(
        parseNumber(getColumn(row, ['currentStockBaseUnits', 'stock', 'quantity'])),
      ),
    ),
    batch_no: getColumn(row, ['batch_no', 'batch_number', 'batch']),
    expiry_date: normalizeDate(
      getColumn(row, ['expiry_date', 'expiry', 'exp_date']),
    ),
    search_keywords: generateKeywords(name),
  };
}

async function main(): Promise<void> {
  const csvArgument = process.argv[2];

  if (!csvArgument) {
    throw new Error(
      'CSV path missing. Run: npm run seed:medicines -- ./data/medicines.csv',
    );
  }

  const csvPath = path.resolve(process.cwd(), csvArgument);
  const csv = await readFile(csvPath, 'utf8');
  const rows = parse(csv, {
    bom: true,
    columns: header =>
      header.map((column: string) => column.trim().toLowerCase()),
    skip_empty_lines: true,
    trim: true,
  }) as CsvRow[];
  const medicines = rows.map((row, index) => mapRow(row, index + 2));

  if (!getApps().length) {
    initializeApp({
      credential: applicationDefault(),
      projectId: process.env.FIREBASE_PROJECT_ID,
    });
  }

  const database = getFirestore();
  let written = 0;

  for (let offset = 0; offset < medicines.length; offset += BATCH_SIZE) {
    const chunk = medicines.slice(offset, offset + BATCH_SIZE);
    const batch = database.batch();

    for (const medicine of chunk) {
      const document = database.collection('medicines').doc();
      batch.set(document, {
        ...medicine,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();
    written += chunk.length;
    console.log(`Seeded ${written} of ${medicines.length} medicines.`);
  }

  console.log(`Finished. Added ${written} medicines from ${csvPath}.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
