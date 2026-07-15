import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

import type {Medicine} from '../types';
import {formatStockDisplay} from '../utils/helpers';

interface LowStockCardProps {
  medicine: Medicine;
  onReorder: (medicine: Medicine) => void;
}

export function LowStockCard({
  medicine,
  onReorder,
}: LowStockCardProps): React.JSX.Element {
  const stock = medicine.currentStockBaseUnits ?? 0;
  const unitsPerStrip = medicine.units_per_strip ?? 1;
  const stripsPerBox = medicine.strips_per_box ?? 1;
  const alertAt = medicine.reorderPointBaseUnits ?? 10;

  return (
    <View style={styles.card}>
      <View style={styles.details}>
        <Text numberOfLines={2} style={styles.name}>
          {medicine.name}
        </Text>
        <Text style={styles.stock}>
          Only {formatStockDisplay(stock, unitsPerStrip, stripsPerBox)} left
        </Text>
        <Text style={styles.alertText}>
          Alert at {formatStockDisplay(alertAt, unitsPerStrip, stripsPerBox)}
        </Text>
      </View>
      <Pressable
        accessibilityLabel={`Reorder ${medicine.name}`}
        accessibilityRole="button"
        onPress={() => onReorder(medicine)}
        style={styles.button}>
        <Text style={styles.buttonText}>Add Stock</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#FCA5A5',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: 10,
    minHeight: 82,
    padding: 13,
  },
  details: {
    flex: 1,
  },
  name: {
    color: '#102A43',
    fontSize: 17,
    fontWeight: '800',
  },
  stock: {
    color: '#B91C1C',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 4,
  },
  alertText: {
    color: '#92400E',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 3,
  },
  button: {
    alignItems: 'center',
    backgroundColor: '#1565C0',
    borderRadius: 9,
    justifyContent: 'center',
    marginLeft: 12,
    minHeight: 48,
    paddingHorizontal: 15,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
