import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import type {RootStackParamList} from '../navigation/types';
import {
  distributorService,
  type DistributorBatchFilter,
} from '../services/distributorService';
import type {MedicineBatch, PurchaseInvoice} from '../types';
import {formatRupees} from '../utils/helpers';

type Props = NativeStackScreenProps<RootStackParamList, 'DistributorDetail'>;

const FILTERS: Array<{label: string; value: DistributorBatchFilter}> = [
  {label: 'All', value: 'all'},
  {label: 'Expiry Soon', value: 'expirySoon'},
  {label: 'Out of Stock', value: 'outOfStock'},
  {label: 'Recent', value: 'recentlyPurchased'},
];

export function DistributorDetailScreen({
  navigation,
  route,
}: Props): React.JSX.Element {
  const [filter, setFilter] = useState<DistributorBatchFilter>('all');
  const [invoices, setInvoices] = useState<PurchaseInvoice[]>([]);
  const [batches, setBatches] = useState<MedicineBatch[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);

    try {
      const [nextInvoices, nextBatches] = await Promise.all([
        distributorService.getDistributorInvoices(route.params.distributorId),
        distributorService.getDistributorBatches(route.params.distributorId, filter),
      ]);

      setInvoices(nextInvoices);
      setBatches(nextBatches);
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Could not load distributor.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [filter, route.params.distributorId]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const totals = useMemo(
    () => ({
      purchaseAmount: invoices.reduce(
        (sum, invoice) => sum + invoice.totalAmount,
        0,
      ),
      batches: batches.length,
      availableUnits: batches.reduce(
        (sum, batch) => sum + batch.availableBaseUnits,
        0,
      ),
    }),
    [batches, invoices],
  );
  const title =
    invoices[0]?.distributorName ?? batches[0]?.distributorName ?? 'Distributor';

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <View style={styles.backButton} />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#1565C0" size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {error && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.summaryGrid}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Purchase</Text>
              <Text style={styles.summaryValue}>
                {formatRupees(totals.purchaseAmount)}
              </Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Batches</Text>
              <Text style={styles.summaryValue}>{totals.batches}</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Units</Text>
              <Text style={styles.summaryValue}>{totals.availableUnits}</Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Stock Filters</Text>
          <View style={styles.filterRow}>
            {FILTERS.map(item => (
              <Pressable
                key={item.value}
                onPress={() => setFilter(item.value)}
                style={[
                  styles.filterChip,
                  filter === item.value && styles.filterChipActive,
                ]}>
                <Text
                  style={[
                    styles.filterText,
                    filter === item.value && styles.filterTextActive,
                  ]}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.sectionTitle}>Live Stock by Batch</Text>
          {batches.length === 0 ? (
            <Text style={styles.emptyText}>No batches for this filter.</Text>
          ) : (
            batches.map(batch => (
              <View key={batch.id} style={styles.batchCard}>
                <Text style={styles.batchName}>{batch.medicineName}</Text>
                <Text style={styles.batchMeta}>
                  Batch {batch.batchNo || 'Not set'} • Exp {batch.expiryDate || 'Not set'}
                </Text>
                <Text style={styles.batchStock}>
                  Available: {batch.availableBaseUnits} loose unit(s)
                </Text>
              </View>
            ))
          )}

          <Text style={styles.sectionTitle}>Invoice History</Text>
          {invoices.length === 0 ? (
            <Text style={styles.emptyText}>No invoices found.</Text>
          ) : (
            invoices.map(invoice => (
              <View key={invoice.id} style={styles.invoiceCard}>
                <Text style={styles.invoiceNo}>
                  Invoice {invoice.invoiceNumber}
                </Text>
                <Text style={styles.invoiceMeta}>
                  {invoice.invoiceDate} • {invoice.itemCount} items
                </Text>
                <Text style={styles.invoiceAmount}>
                  {formatRupees(invoice.totalAmount)}
                </Text>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F5F9FC',
    flex: 1,
  },
  header: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DDE7EF',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 60,
    paddingHorizontal: 12,
  },
  backButton: {
    justifyContent: 'center',
    minHeight: 48,
    width: 64,
  },
  backText: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '800',
  },
  title: {
    color: '#102A43',
    flex: 1,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  content: {
    padding: 14,
    paddingBottom: 34,
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    padding: 12,
  },
  summaryLabel: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '800',
  },
  summaryValue: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '900',
    marginTop: 4,
  },
  sectionTitle: {
    color: '#102A43',
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 8,
    marginTop: 18,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filterChipActive: {
    backgroundColor: '#E3F2FD',
    borderColor: '#1565C0',
  },
  filterText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '800',
  },
  filterTextActive: {
    color: '#1565C0',
  },
  batchCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    padding: 13,
  },
  batchName: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '900',
  },
  batchMeta: {
    color: '#64748B',
    fontSize: 14,
    marginTop: 4,
  },
  batchStock: {
    color: '#16803C',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 6,
  },
  invoiceCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    padding: 13,
  },
  invoiceNo: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '900',
  },
  invoiceMeta: {
    color: '#64748B',
    fontSize: 14,
    marginTop: 4,
  },
  invoiceAmount: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '900',
    marginTop: 5,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 15,
    lineHeight: 22,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    marginBottom: 12,
    padding: 10,
  },
  errorText: {
    color: '#991B1B',
    fontSize: 14,
  },
});
