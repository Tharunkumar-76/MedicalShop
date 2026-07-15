import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {distributorService} from '../services/distributorService';
import type {Distributor} from '../types';
import {formatRupees} from '../utils/helpers';

interface DistributorsScreenProps {
  onOpenDistributor: (distributorId: string) => void;
}

export function DistributorsScreen({
  onOpenDistributor,
}: DistributorsScreenProps): React.JSX.Element {
  const [distributors, setDistributors] = useState<Distributor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    distributorService
      .getDistributors()
      .then(setDistributors)
      .then(() => setError(null))
      .catch(loadError =>
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Could not load distributors.',
        ),
      )
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>Distributors</Text>
        <Text style={styles.subtitle}>Supplier-wise stock and invoices</Text>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#1565C0" size="large" />
        </View>
      ) : (
        <FlatList
          contentContainerStyle={[
            styles.list,
            distributors.length === 0 && styles.emptyList,
          ]}
          data={distributors}
          keyExtractor={item => item.id}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>No distributors yet</Text>
              <Text style={styles.emptyText}>
                Scan or save a purchase invoice to create distributor records.
              </Text>
            </View>
          }
          ListHeaderComponent={
            error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null
          }
          renderItem={({item}) => (
            <Pressable
              onPress={() => onOpenDistributor(item.id)}
              style={({pressed}) => [
                styles.card,
                pressed && styles.cardPressed,
              ]}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.meta}>GST: {item.gstNumber || 'Not set'}</Text>
              <View style={styles.row}>
                <Text style={styles.stat}>Invoices: {item.invoiceCount}</Text>
                <Text style={styles.stat}>
                  Medicines: {item.medicinesSuppliedCount}
                </Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.stock}>
                  Stock units: {item.currentStockBaseUnits}
                </Text>
                <Text style={styles.amount}>
                  {formatRupees(item.totalPurchaseAmount)}
                </Text>
              </View>
            </Pressable>
          )}
        />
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
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DDE7EF',
    borderBottomWidth: 1,
    padding: 16,
  },
  title: {
    color: '#102A43',
    fontSize: 26,
    fontWeight: '900',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 3,
  },
  list: {
    padding: 14,
  },
  emptyList: {
    flexGrow: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  emptyTitle: {
    color: '#334155',
    fontSize: 19,
    fontWeight: '900',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 16,
    lineHeight: 23,
    marginTop: 6,
    textAlign: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
    padding: 16,
  },
  cardPressed: {
    backgroundColor: '#EFF6FF',
  },
  name: {
    color: '#102A43',
    fontSize: 19,
    fontWeight: '900',
  },
  meta: {
    color: '#64748B',
    fontSize: 14,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  stat: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '800',
  },
  stock: {
    color: '#16803C',
    fontSize: 15,
    fontWeight: '900',
  },
  amount: {
    color: '#1565C0',
    fontSize: 15,
    fontWeight: '900',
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
