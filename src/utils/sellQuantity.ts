import type {SellUnitType} from '../types';
import {baseUnitsForSale} from './helpers';

export function remainingSellableBaseUnits(input: {
  medicineAvailableBaseUnits: number;
  batchAvailableBaseUnits?: number;
  reservedMedicineBaseUnits?: number;
  reservedBatchBaseUnits?: number;
}): number {
  const medicineRemaining = Math.max(
    0,
    Math.trunc(input.medicineAvailableBaseUnits) -
      Math.max(0, Math.trunc(input.reservedMedicineBaseUnits ?? 0)),
  );
  if (input.batchAvailableBaseUnits === undefined) {
    return medicineRemaining;
  }
  const batchRemaining = Math.max(
    0,
    Math.trunc(input.batchAvailableBaseUnits) -
      Math.max(0, Math.trunc(input.reservedBatchBaseUnits ?? 0)),
  );
  return Math.min(medicineRemaining, batchRemaining);
}

export function maximumSellQuantity(
  availableBaseUnits: number,
  unitType: SellUnitType,
  unitsPerStrip: number,
  stripsPerBox: number,
): number {
  const baseUnitsPerSelectedUnit = baseUnitsForSale(
    unitType,
    1,
    unitsPerStrip,
    stripsPerBox,
  );
  return Math.floor(
    Math.max(0, Math.trunc(availableBaseUnits)) /
      Math.max(1, baseUnitsPerSelectedUnit),
  );
}
