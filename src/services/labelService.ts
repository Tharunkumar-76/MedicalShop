import {Share} from 'react-native';
import {FileSystem, Dirs} from 'react-native-file-access';

import type {Medicine} from '../types';
import {formatRupees, formatStockDisplay} from '../utils/helpers';

function safeFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Medicine';
}

export function generateMedicineLabel(medicine: Medicine): string {
  const unitsPerStrip = medicine.units_per_strip ?? 1;
  const stripsPerBox = medicine.strips_per_box ?? 1;
  const stockDisplay =
    medicine.currentStockDisplay ||
    formatStockDisplay((medicine.currentStockBaseUnits ?? 0), unitsPerStrip, stripsPerBox);

  return [
    'VELANGINI MEDICALS',
    '------------------------------',
    `Name: ${medicine.name}`,
    `Generic: ${medicine.generic_name || medicine.composition || 'Not set'}`,
    `Category: ${medicine.categoryName || 'Other'}`,
    `Location: ${medicine.locationName || 'Not set'}`,
    `Type: ${medicine.medicineType === 'generic' ? 'Generic' : 'Branded'}`,
    `Tags: ${(medicine.storageTags ?? []).join(', ') || 'None'}`,
    `Batch: ${medicine.batch_no || 'Not set'}`,
    `Expiry: ${medicine.expiry_date || 'Not set'}`,
    `MRP: ${formatRupees(medicine.mrp)}`,
    `Stock: ${stockDisplay}`,
    medicine.labelNotes ? `Note: ${medicine.labelNotes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function shareMedicineLabel(medicine: Medicine): Promise<void> {
  await Share.share({message: generateMedicineLabel(medicine)});
}

export async function saveMedicineLabel(medicine: Medicine): Promise<string> {
  const fileName = `Label_${safeFileName(medicine.name)}_${Date.now()}.txt`;
  const path = `${Dirs.DocumentDir}/${fileName}`;
  await FileSystem.writeFile(path, generateMedicineLabel(medicine), 'utf8');
  return path;
}

export const labelService = {
  generateMedicineLabel,
  shareMedicineLabel,
  saveMedicineLabel,
};
