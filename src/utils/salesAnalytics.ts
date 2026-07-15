import type {DailySales, SaleSummary, TopMedicine} from '../types';
import {getDateStr} from './helpers';

export interface SaleAnalyticsRecord {
  medicineName: string;
  soldQuantity: number;
  totalAmount: number;
  saleDateStr: string;
}

export function aggregateSalesSummary(
  sales: SaleAnalyticsRecord[],
): SaleSummary {
  return sales.reduce<SaleSummary>(
    (summary, sale) => ({
      revenue: summary.revenue + sale.totalAmount,
      units: summary.units + sale.soldQuantity,
      count: summary.count + 1,
    }),
    {revenue: 0, units: 0, count: 0},
  );
}

export function aggregateDailySales(
  sales: SaleAnalyticsRecord[],
  days: number,
): DailySales[] {
  if (sales.length === 0) {
    return [];
  }

  if (!Number.isInteger(days) || days < 1) {
    throw new Error('days must be a positive integer.');
  }

  const revenueByDate = new Map<string, number>();

  for (const sale of sales) {
    revenueByDate.set(
      sale.saleDateStr,
      (revenueByDate.get(sale.saleDateStr) ?? 0) + sale.totalAmount,
    );
  }

  return Array.from({length: days}, (_, index) => {
    const date = getDateStr(days - index - 1);
    return {
      date,
      revenue: revenueByDate.get(date) ?? 0,
    };
  });
}

export function aggregateTopMedicines(
  sales: SaleAnalyticsRecord[],
  limit = 5,
): TopMedicine[] {
  const totals = new Map<string, TopMedicine>();

  for (const sale of sales) {
    const current = totals.get(sale.medicineName) ?? {
      name: sale.medicineName,
      quantity: 0,
      revenue: 0,
    };

    current.quantity += sale.soldQuantity;
    current.revenue += sale.totalAmount;
    totals.set(sale.medicineName, current);
  }

  return [...totals.values()]
    .sort(
      (left, right) =>
        right.quantity - left.quantity || right.revenue - left.revenue,
    )
    .slice(0, Math.max(0, limit));
}
