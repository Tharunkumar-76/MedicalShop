import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

import type {Medicine, MedicineType, StorageTag} from '../types';

export const STORAGE_TAGS: StorageTag[] = [
  'Fridge',
  'Shelf',
  'Fast Moving',
  'Prescription',
];

export const MEDICINE_TYPES: MedicineType[] = ['branded', 'generic'];

interface MetadataChipsProps {
  medicine: Pick<
    Medicine,
    'categoryName' | 'locationName' | 'medicineType' | 'storageTags'
  >;
  compact?: boolean;
}

function labelForType(type: MedicineType | undefined): string {
  return type === 'generic' ? 'Generic' : 'Branded';
}

export function MetadataChips({
  medicine,
  compact = false,
}: MetadataChipsProps): React.JSX.Element {
  const chips = [
    medicine.categoryName || 'Other',
    medicine.locationName || 'Location not set',
    labelForType(medicine.medicineType),
    ...(medicine.storageTags ?? []),
  ].filter(Boolean);

  return (
    <View style={[styles.row, compact && styles.compactRow]}>
      {chips.map(chip => (
        <View key={chip} style={[styles.chip, compact && styles.compactChip]}>
          <Text
            numberOfLines={1}
            style={[styles.chipText, compact && styles.compactChipText]}>
            {chip}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 10,
  },
  compactRow: {
    gap: 5,
    marginTop: 8,
  },
  chip: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8DFC8',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  compactChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipText: {
    color: '#1B5E20',
    fontSize: 13,
    fontWeight: '800',
  },
  compactChipText: {
    fontSize: 12,
  },
});
