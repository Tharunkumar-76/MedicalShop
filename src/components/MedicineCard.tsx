import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

import type {Medicine} from '../types';
import {formatRupees, formatStockDisplay, isExpiryWithinMonths} from '../utils/helpers';
import {MetadataChips} from './MetadataChips';

interface MedicineCardProps {
  medicine: Medicine;
  onSell: (medicine: Medicine) => void;
}

function stockColor(quantity: number): string {
  if (quantity > 10) {
    return '#15803D';
  }

  if (quantity < 10) {
    return '#B91C1C';
  }

  return '#B45309';
}

export function MedicineCard({
  medicine,
  onSell,
}: MedicineCardProps): React.JSX.Element {
  const expiryIsNear = isExpiryWithinMonths(medicine.expiry_date, 3);
  const hasStock = (medicine.currentStockBaseUnits ?? 0) > 0;

  // Show price of one tablet/unit
  const tabletPrice = medicine.mrp_tablet && medicine.mrp_tablet > 0
    ? medicine.mrp_tablet
    : (medicine.units_per_strip && medicine.units_per_strip > 0
        ? medicine.mrp / medicine.units_per_strip
        : medicine.mrp);

  // Show stock breakdown (e.g. "88 strip + 7 loose")
  const stockDisplay = formatStockDisplay(
    (medicine.currentStockBaseUnits ?? 0),
    medicine.units_per_strip ?? 10,
    medicine.strips_per_box ?? 1
  );

  // Use generic name if available, otherwise fallback to composition
  const compositionDisplay = medicine.generic_name && medicine.generic_name.trim().length > 0 
    ? medicine.generic_name 
    : (medicine.composition || 'Composition not set');

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleContainer}>
          <Text style={styles.name} numberOfLines={2}>
            {medicine.name}
          </Text>
          <View style={styles.priceBadge}>
            <Text style={styles.price}>{formatRupees(tabletPrice)}</Text>
          </View>
        </View>
      </View>

      <Text style={styles.composition} numberOfLines={2}>
        {compositionDisplay}
      </Text>
      
      <View style={styles.chipsContainer}>
        <MetadataChips compact medicine={medicine} />
      </View>

      <View style={styles.divider} />

      <View style={styles.detailsRow}>
        <View style={styles.detailItem}>
          <Text style={styles.detailLabel}>Stock</Text>
          <Text style={[styles.stock, {color: stockColor((medicine.currentStockBaseUnits ?? 0))}]}>
            {stockDisplay}
          </Text>
        </View>
        <View style={styles.detailItem}>
          <Text style={styles.detailLabel}>Expiry</Text>
          <Text style={[styles.expiry, expiryIsNear && styles.expiryNear]}>
            {medicine.expiry_date || 'Not set'}
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sell ${medicine.name}`}
        disabled={!hasStock}
        onPress={() => onSell(medicine)}
        style={({pressed}) => [
          styles.sellButton,
          !hasStock && styles.sellButtonDisabled,
          pressed && hasStock && styles.sellButtonPressed,
        ]}>
        <Text style={styles.sellButtonText}>
          {hasStock ? 'Sell Item' : 'Out of Stock'}
        </Text>
      </Pressable>
    </View>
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
  headerRow: {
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
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  price: {
    color: '#166534',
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
    marginBottom: 16,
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
    fontSize: 16,
    fontWeight: '700',
  },
  expiry: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '600',
  },
  expiryNear: {
    color: '#DC2626',
  },
  sellButton: {
    alignItems: 'center',
    backgroundColor: '#16A34A',
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 52,
    shadowColor: '#16A34A',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  sellButtonDisabled: {
    backgroundColor: '#CBD5E1',
    shadowOpacity: 0,
    elevation: 0,
  },
  sellButtonPressed: {
    backgroundColor: '#15803D',
    transform: [{scale: 0.98}],
  },
  sellButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
