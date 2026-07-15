import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

import type {TopMedicine} from '../types';
import {formatRupees} from '../utils/helpers';

interface TopMedicinesListProps {
  data: TopMedicine[];
}

export function TopMedicinesList({
  data,
}: TopMedicinesListProps): React.JSX.Element {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Top 5 Medicines — This Week</Text>
      {data.length === 0 ? (
        <Text style={styles.emptyText}>No medicine sales this week</Text>
      ) : (
        data.map((medicine, index) => (
          <View
            key={medicine.name}
            style={[styles.row, index === data.length - 1 && styles.lastRow]}>
            <View style={styles.rank}>
              <Text style={styles.rankText}>{index + 1}</Text>
            </View>
            <View style={styles.nameColumn}>
              <Text numberOfLines={2} style={styles.name}>
                {medicine.name}
              </Text>
              <Text style={styles.units}>{medicine.quantity} units</Text>
            </View>
            <Text style={styles.revenue}>
              {formatRupees(medicine.revenue)}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 14,
    padding: 16,
  },
  title: {
    color: '#102A43',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 8,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 16,
    paddingVertical: 34,
    textAlign: 'center',
  },
  row: {
    alignItems: 'center',
    borderBottomColor: '#E2E8F0',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 66,
    paddingVertical: 9,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  rank: {
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    marginRight: 12,
    width: 36,
  },
  rankText: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '800',
  },
  nameColumn: {
    flex: 1,
  },
  name: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '700',
  },
  units: {
    color: '#64748B',
    fontSize: 14,
    marginTop: 2,
  },
  revenue: {
    color: '#16803C',
    fontSize: 16,
    fontWeight: '700',
    marginLeft: 10,
  },
});
