import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

import type {Medicine} from '../types';
import {daysUntilDate} from '../utils/helpers';

interface ExpiryAlertCardProps {
  medicine: Medicine;
}

function expiryMessage(days: number | null): string {
  if (days === null) {
    return 'Expiry date unavailable';
  }
  if (days < 0) {
    return `Expired ${Math.abs(days)} days ago`;
  }
  if (days === 0) {
    return 'Expires today';
  }
  return `${days} days remaining`;
}

export function ExpiryAlertCard({
  medicine,
}: ExpiryAlertCardProps): React.JSX.Element {
  const days = daysUntilDate(medicine.expiry_date);
  const severity =
    days !== null && days < 30 ? styles.red : days !== null && days < 60 ? styles.yellow : null;

  return (
    <View style={[styles.card, severity]}>
      <Text style={styles.name}>{medicine.name}</Text>
      <View style={styles.row}>
        <Text style={styles.detail}>Batch: {medicine.batch_no || 'Not set'}</Text>
        <Text style={styles.detail}>Stock: {(medicine.currentStockBaseUnits ?? 0)}</Text>
      </View>
      <Text style={styles.expiry}>Expiry: {medicine.expiry_date}</Text>
      <Text style={styles.remaining}>{expiryMessage(days)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    padding: 14,
  },
  yellow: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
  },
  red: {
    backgroundColor: '#FEE2E2',
    borderColor: '#EF4444',
  },
  name: {
    color: '#102A43',
    fontSize: 17,
    fontWeight: '800',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  detail: {
    color: '#475569',
    fontSize: 15,
  },
  expiry: {
    color: '#334155',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 8,
  },
  remaining: {
    color: '#991B1B',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 3,
  },
});
