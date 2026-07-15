import React, {useCallback, useRef, useState} from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {ExpiryAlertCard} from '../components/ExpiryAlertCard';
import {LowStockCard} from '../components/LowStockCard';
import {ReorderBottomSheet} from '../components/ReorderBottomSheet';
import {medicineService} from '../services/medicineService';
import {purchaseService} from '../services/purchaseService';
import {useStore} from '../store/useStore';
import type {Medicine} from '../types';
import {showSuccessToast} from '../utils/toast';

export function AlertsScreen(): React.JSX.Element {
  const shopSettings = useStore(state => state.shopSettings);
  const [lowStock, setLowStock] = useState<Medicine[]>([]);
  const [nearExpiry, setNearExpiry] = useState<Medicine[]>([]);
  const [selectedMedicine, setSelectedMedicine] = useState<Medicine | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadAlerts = useCallback(async (refreshing = false) => {
    const currentRequestId = requestId.current + 1;
    requestId.current = currentRequestId;

    if (refreshing) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const [nextLowStock, nextNearExpiry] = await Promise.all([
        medicineService.getLowStockMedicines(shopSettings.defaultLowStockThreshold),
        medicineService.getNearExpiryMedicines(shopSettings.defaultExpiryWarningDays),
      ]);

      if (currentRequestId === requestId.current) {
        setLowStock(nextLowStock);
        setNearExpiry(nextNearExpiry);
        setError(null);
      }
    } catch (loadError) {
      if (currentRequestId === requestId.current) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Could not load alerts.',
        );
      }
    } finally {
      if (currentRequestId === requestId.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [
    shopSettings.defaultExpiryWarningDays,
    shopSettings.defaultLowStockThreshold,
  ]);

  useFocusEffect(
    useCallback(() => {
      loadAlerts().catch(() => undefined);
    }, [loadAlerts]),
  );

  const saveReorder = async (input: {
    distributorName: string;
    quantity: number;
    freeQuantity: number;
    extraStrips: number;
    looseQuantity: number;
    batchNo: string;
    expiryDate: string;
    purchaseRate: number;
    mrp: number;
    invoiceNumber?: string;
    notes?: string;
  }) => {
    if (!selectedMedicine) {
      throw new Error('Select a medicine before logging a purchase.');
    }

    await purchaseService.addReorderPurchase({
      medicine: selectedMedicine,
      ...input,
    });
    showSuccessToast('Stock added');
    loadAlerts(true).catch(() => undefined);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>Need Action</Text>
        <Text style={styles.subtitle}>Medicines to order or check</Text>
      </View>

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#1565C0" size="large" />
          <Text style={styles.loadingText}>Checking inventory…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              colors={['#1565C0']}
              onRefresh={() => loadAlerts(true)}
              refreshing={isRefreshing}
            />
          }>
          {error && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Need Order</Text>
            <Text style={styles.count}>{lowStock.length}</Text>
          </View>
          {lowStock.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Stock looks good</Text>
              <Text style={styles.emptySubtitle}>
                No medicines are below their alert level.
              </Text>
            </View>
          ) : (
            lowStock.map(medicine => (
              <LowStockCard
                key={medicine.id}
                medicine={medicine}
                onReorder={setSelectedMedicine}
              />
            ))
          )}

          <View style={[styles.sectionHeader, styles.expiryHeader]}>
            <Text style={styles.sectionTitle}>Expiry Soon</Text>
            <Text style={styles.count}>{nearExpiry.length}</Text>
          </View>
          {nearExpiry.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No expiry warnings</Text>
              <Text style={styles.emptySubtitle}>
                No medicines expire within {shopSettings.defaultExpiryWarningDays} days.
              </Text>
            </View>
          ) : (
            nearExpiry.map(medicine => (
              <ExpiryAlertCard key={medicine.id} medicine={medicine} />
            ))
          )}
        </ScrollView>
      )}

      <ReorderBottomSheet
        medicine={selectedMedicine}
        onClose={() => setSelectedMedicine(null)}
        onConfirm={saveReorder}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F5F9FC',
    flex: 1,
  },
  header: {
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DDE7EF',
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: {
    color: '#102A43',
    fontSize: 24,
    fontWeight: '800',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 3,
  },
  content: {
    padding: 14,
    paddingBottom: 32,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: 10,
  },
  expiryHeader: {
    marginTop: 22,
  },
  sectionTitle: {
    color: '#102A43',
    fontSize: 20,
    fontWeight: '800',
  },
  count: {
    backgroundColor: '#E3F2FD',
    borderRadius: 13,
    color: '#1565C0',
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
    minWidth: 26,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 4,
    textAlign: 'center',
  },
  empty: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 12,
    borderWidth: 1,
    padding: 24,
  },
  emptyTitle: {
    color: '#334155',
    fontSize: 17,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: '#64748B',
    fontSize: 15,
    marginTop: 5,
    textAlign: 'center',
  },
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  loadingText: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 10,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
    padding: 12,
  },
  errorText: {
    color: '#991B1B',
    fontSize: 15,
  },
});
