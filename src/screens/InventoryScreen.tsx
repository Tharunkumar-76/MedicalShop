import React, {
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {InventoryMedicineCard} from '../components/InventoryMedicineCard';
import {SortDropdown} from '../components/SortDropdown';
import {
  medicineService,
  type MedicinePage,
} from '../services/medicineService';
import type {Medicine} from '../types';
import {
  filterAndSortMedicines,
  type InventorySort,
} from '../utils/inventory';

interface InventoryScreenProps {
  onOpenMedicine: (medicineId: string) => void;
}

export function InventoryScreen({
  onOpenMedicine,
}: InventoryScreenProps): React.JSX.Element {
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [cursor, setCursor] = useState<MedicinePage['cursor']>(null);
  const [hasMore, setHasMore] = useState(true);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<InventorySort>('name');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const loadingMoreRef = useRef(false);

  // Debounce the search query to avoid spamming Firestore on every keystroke
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 350);

    return () => clearTimeout(timer);
  }, [query]);

  const loadFirstPage = useCallback(async (refreshing = false) => {
    const currentRequestId = requestId.current + 1;
    requestId.current = currentRequestId;

    if (refreshing) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const trimmed = debouncedQuery.trim();
      let nextMedicines: Medicine[] = [];
      let nextCursor: MedicinePage['cursor'] = null;
      let nextHasMore = false;

      if (trimmed) {
        // Query matched medicines from database
        nextMedicines = await medicineService.searchMedicines(trimmed);
      } else {
        // Load first page of browsing
        const page = await medicineService.getMedicinesPage();
        nextMedicines = page.medicines;
        nextCursor = page.cursor;
        nextHasMore = page.hasMore;
      }

      if (currentRequestId === requestId.current) {
        setMedicines(nextMedicines);
        setCursor(nextCursor);
        setHasMore(nextHasMore);
        setError(null);
      }
    } catch (loadError) {
      if (currentRequestId === requestId.current) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Could not load inventory.',
        );
      }
    } finally {
      if (currentRequestId === requestId.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [debouncedQuery]);

  useFocusEffect(
    useCallback(() => {
      loadFirstPage().catch(() => undefined);
    }, [loadFirstPage]),
  );

  const loadNextPage = useCallback(async () => {
    // If a search query is active, we don't do infinite scroll browsing
    if (debouncedQuery.trim() || !hasMore || !cursor || loadingMoreRef.current || isLoading) {
      return;
    }

    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    const currentRequestId = requestId.current;

    try {
      const page = await medicineService.getMedicinesPage(cursor);

      if (currentRequestId !== requestId.current) {
        return;
      }

      setMedicines(current => {
        const existingIds = new Set(current.map(item => item.id));
        return [
          ...current,
          ...page.medicines.filter(item => !existingIds.has(item.id)),
        ];
      });
      setCursor(page.cursor);
      setHasMore(page.hasMore);
      setError(null);
    } catch (loadError) {
      if (currentRequestId === requestId.current) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Could not load more medicines.',
        );
      }
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [cursor, hasMore, isLoading, debouncedQuery]);

  const displayedMedicines = useMemo(
    () => filterAndSortMedicines(medicines, '', sort),
    [medicines, sort],
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>Inventory</Text>
        <Text style={styles.subtitle}>{medicines.length} medicines loaded</Text>
        <TextInput
          accessibilityLabel="Filter loaded inventory"
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setQuery}
          placeholder="Filter by medicine, generic, batch, rack or category"
          placeholderTextColor="#7B8794"
          style={styles.searchInput}
          value={query}
        />
        <SortDropdown onChange={setSort} value={sort} />
      </View>

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#1565C0" size="large" />
          <Text style={styles.loadingText}>Loading inventory…</Text>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={[
            styles.listContent,
            displayedMedicines.length === 0 && styles.emptyListContent,
          ]}
          data={displayedMedicines}
          keyExtractor={item => item.id}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No medicines found</Text>
              <Text style={styles.emptySubtitle}>
                {query.trim()
                  ? 'No loaded medicines match this name.'
                  : 'Add stock to create your inventory.'}
              </Text>
            </View>
          }
          ListFooterComponent={
            isLoadingMore ? (
              <ActivityIndicator
                color="#1565C0"
                size="small"
                style={styles.footerSpinner}
              />
            ) : null
          }
          onEndReached={() => loadNextPage().catch(() => undefined)}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              colors={['#1565C0']}
              onRefresh={() => loadFirstPage(true)}
              refreshing={isRefreshing}
            />
          }
          renderItem={({item}) => (
            <InventoryMedicineCard
              medicine={item}
              onPress={medicine => onOpenMedicine(medicine.id)}
            />
          )}
        />
      )}

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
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
    backgroundColor: '#F5F9FC',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  title: {
    color: '#102A43',
    fontSize: 24,
    fontWeight: '800',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 15,
    marginTop: 2,
  },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#B8C8D8',
    borderRadius: 10,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 17,
    marginTop: 12,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  listContent: {
    padding: 14,
    paddingTop: 4,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  empty: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  emptyTitle: {
    color: '#334155',
    fontSize: 19,
    fontWeight: '800',
  },
  emptySubtitle: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 6,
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
  footerSpinner: {
    marginVertical: 18,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderRadius: 8,
    borderWidth: 1,
    bottom: 10,
    left: 14,
    padding: 10,
    position: 'absolute',
    right: 14,
  },
  errorText: {
    color: '#991B1B',
    fontSize: 15,
    textAlign: 'center',
  },
});
