import {queryDocuments} from '../firebase/firestoreRest';
import type {DailySales, Sale, SaleSummary, TopMedicine} from '../types';
import {getDateStr, getTodayStr} from '../utils/helpers';
import {getFirebaseErrorMessage} from '../utils/errors';
import {
  aggregateDailySales,
  aggregateSalesSummary,
  aggregateTopMedicines,
  type SaleAnalyticsRecord,
} from '../utils/salesAnalytics';

const SALES = 'sales';

function errorMessage(error: unknown): string {
  return getFirebaseErrorMessage(error);
}

function toAnalyticsRecord(sale: Omit<Sale, 'id'>): SaleAnalyticsRecord {
  return {
    medicineName: sale.medicineName ?? 'Unknown medicine',
    soldQuantity: sale.baseUnitsDeducted ?? sale.soldQuantity ?? 0,
    totalAmount: sale.totalAmount ?? 0,
    saleDateStr: sale.saleDateStr ?? '',
  };
}

function validateDays(days: number): void {
  if (!Number.isInteger(days) || days < 1) {
    throw new Error('days must be a positive integer.');
  }
}

function chunkArray<T>(array: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
}

async function getSalesForDays(days: number): Promise<SaleAnalyticsRecord[]> {
  validateDays(days);
  const documents = await queryDocuments<Omit<Sale, 'id'>>(SALES, {
    filters: [
      {
        field: 'saleDateStr',
        op: 'GREATER_THAN_OR_EQUAL',
        value: getDateStr(days - 1),
      },
    ],
    orderBy: [{field: 'saleDateStr'}],
  });

  const legacySales = documents.filter(doc => !(doc.data.transactionId || (doc.data as any).operationId));
  const multiItemSales = documents.filter(doc => !!(doc.data.transactionId || (doc.data as any).operationId));

  const records: SaleAnalyticsRecord[] = legacySales.map(document => toAnalyticsRecord(document.data));

  if (multiItemSales.length > 0) {
    const saleIds = new Set(multiItemSales.map(doc => doc.id));
    const lineDocuments = await queryDocuments<Record<string, any>>('saleLines', {
      limit: 1000,
    });
    for (const lineDoc of lineDocuments) {
      const line = lineDoc.data;
      if (line.saleId && saleIds.has(String(line.saleId))) {
        const header = multiItemSales.find(doc => doc.id === String(line.saleId))?.data;
        if (header) {
          records.push({
            medicineName: line.medicineName ?? 'Unknown medicine',
            soldQuantity: Number(line.baseUnits ?? line.soldQuantity ?? 0),
            totalAmount: Number(line.totalPaise ?? 0) / 100,
            saleDateStr: header.saleDateStr ?? '',
          });
        }
      }
    }
  }

  return records;
}

export async function getTodaySummary(): Promise<SaleSummary> {
  try {
    return aggregateSalesSummary(await getSalesForDays(1));
  } catch (error) {
    throw new Error(
      `Unable to load today's sales summary: ${errorMessage(error)}`,
    );
  }
}

export async function getPeriodSummary(days: number): Promise<SaleSummary> {
  try {
    return aggregateSalesSummary(await getSalesForDays(days));
  } catch (error) {
    throw new Error(`Unable to load sales summary: ${errorMessage(error)}`);
  }
}

export async function getWeeklyData(): Promise<DailySales[]> {
  try {
    return aggregateDailySales(await getSalesForDays(7), 7);
  } catch (error) {
    throw new Error(`Unable to load weekly sales: ${errorMessage(error)}`);
  }
}

export async function getMonthlyData(): Promise<DailySales[]> {
  try {
    return aggregateDailySales(await getSalesForDays(30), 30);
  } catch (error) {
    throw new Error(`Unable to load monthly sales: ${errorMessage(error)}`);
  }
}

export async function getTopMedicines(days: number): Promise<TopMedicine[]> {
  try {
    return aggregateTopMedicines(await getSalesForDays(days), 5);
  } catch (error) {
    throw new Error(`Unable to load top medicines: ${errorMessage(error)}`);
  }
}

export const dashboardService = {
  getTodaySummary,
  getPeriodSummary,
  getWeeklyData,
  getMonthlyData,
  getTopMedicines,
};
