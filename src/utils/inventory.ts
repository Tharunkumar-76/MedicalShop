import type {Medicine} from '../types';
import {isDateStr} from './helpers';
import {filterBySearchScore} from './search';

export type InventorySort = 'name' | 'stock' | 'expiry';

export function filterAndSortMedicines(
  medicines: Medicine[],
  query: string,
  sort: InventorySort,
): Medicine[] {
  const filtered = filterBySearchScore(medicines, query, medicine => [
    medicine.name,
    medicine.brand_name,
    medicine.generic_name,
    medicine.composition,
    medicine.batch_no,
    medicine.manufacturer,
    medicine.categoryName,
    medicine.locationName,
    medicine.medicineType,
    ...(medicine.storageTags ?? []),
  ]);

  return [...filtered].sort((left, right) => {
    switch (sort) {
      case 'stock':
        return (
          (left.currentStockBaseUnits ?? 0) - (right.currentStockBaseUnits ?? 0) ||
          left.name.localeCompare(right.name)
        );
      case 'expiry': {
        const leftValid = isDateStr(left.expiry_date);
        const rightValid = isDateStr(right.expiry_date);

        if (leftValid && rightValid) {
          return (
            left.expiry_date.localeCompare(right.expiry_date) ||
            left.name.localeCompare(right.name)
          );
        }

        if (leftValid) {
          return -1;
        }

        if (rightValid) {
          return 1;
        }

        return left.name.localeCompare(right.name);
      }
      case 'name':
        return left.name.localeCompare(right.name);
    }
  });
}
