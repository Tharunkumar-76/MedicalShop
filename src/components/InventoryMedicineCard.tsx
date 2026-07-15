import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

import type {Medicine} from '../types';
import {formatRupees} from '../utils/helpers';
import {MetadataChips} from './MetadataChips';

interface InventoryMedicineCardProps {
  medicine: Medicine;
  onPress: (medicine: Medicine) => void;
}

export function InventoryMedicineCard({
  medicine,
  onPress,
}: InventoryMedicineCardProps): React.JSX.Element {
  const compositionDisplay = medicine.generic_name && medicine.generic_name.trim().length > 0 
    ? medicine.generic_name 
    : (medicine.composition || 'Composition not set');

  return (
    <Pressable
      accessibilityLabel={`Open ${medicine.name}`}
      accessibilityRole="button"
      onPress={() => onPress(medicine)}
      style={({pressed}) => [styles.card, pressed && styles.pressed]}>
      
      <View style={styles.header}>
        <View style={styles.titleContainer}>
          <Text numberOfLines={2} style={styles.name}>
            {medicine.name}
          </Text>
          <View style={styles.priceBadge}>
            <Text style={styles.price}>{formatRupees(medicine.mrp)}</Text>
          </View>
        </View>
      </View>

      <Text numberOfLines={2} style={styles.composition}>
        {compositionDisplay}
      </Text>
      
      <View style={styles.chipsContainer}>
        <MetadataChips compact medicine={medicine} />
      </View>

      <View style={styles.divider} />

      <View style={styles.detailsRow}>
        <View style={styles.detailItem}>
          <Text style={styles.detailLabel}>Stock</Text>
          <Text
            style={[
              styles.stock,
              (medicine.currentStockBaseUnits ?? 0) < 10 && styles.lowStock,
            ]}>
            {(medicine.currentStockBaseUnits ?? 0)}
          </Text>
        </View>
        <View style={styles.detailItem}>
          <Text style={styles.detailLabel}>Expiry</Text>
          <Text style={styles.expiry}>
            {medicine.expiry_date || 'Not set'}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    borderRadius: 16,
    borderWidth: 1,
    elevation: 3,
    marginBottom: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  pressed: {
    backgroundColor: '#F8FAFC',
    transform: [{scale: 0.99}],
  },
  header: {
    marginBottom: 6,
  },
  titleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  name: {
    color: '#0F172A',
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  priceBadge: {
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  price: {
    color: '#0369A1',
    fontSize: 16,
    fontWeight: '800',
  },
  composition: {
    color: '#64748B',
    fontSize: 14,
    lineHeight: 20,
    fontStyle: 'italic',
    marginBottom: 12,
  },
  chipsContainer: {
    marginBottom: 14,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginBottom: 14,
    marginHorizontal: -4,
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  detailItem: {
    flex: 1,
  },
  detailLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  stock: {
    color: '#166534',
    fontSize: 16,
    fontWeight: '700',
  },
  lowStock: {
    color: '#DC2626',
  },
  expiry: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '600',
  },
});
