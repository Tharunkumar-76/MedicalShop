import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {BarcodeScannerView} from '../components/BarcodeScannerView';
import {MedicineCard} from '../components/MedicineCard';
import {SellBottomSheet} from '../components/SellBottomSheet';
import {dashboardService} from '../services/dashboardService';
import {medicineService} from '../services/medicineService';
import {scanService} from '../services/scanService';
import {useStore} from '../store/useStore';
import {useCartStore} from '../store/cartStore';
import type {Medicine} from '../types';
import {getFirebaseErrorMessage} from '../utils/errors';
import {formatRupees} from '../utils/helpers';
import {parseScanPayload} from '../utils/scanner';
import {showErrorToast} from '../utils/toast';

const SEARCH_DEBOUNCE_MS = 300;

interface SearchScreenProps {
  startScanner?: boolean;
  onOpenAddStock?: () => void;
  onOpenCart?: () => void;
  onOpenKhatha?: () => void;
  onOpenCustomerReturns?: () => void;
  onAddUnknownCode?: (barcode: string) => void;
  onOpenScanHistory?: () => void;
  onOpenSellHistory?: () => void;
  onOpenSettings?: () => void;
}

function getErrorMessage(error: unknown): string {
  return getFirebaseErrorMessage(
    error,
    'Could not search medicines. Please try again.',
  );
}

export function SearchScreen({
  startScanner = false,
  onOpenAddStock,
  onOpenCart,
  onOpenKhatha,
  onOpenCustomerReturns,
  onAddUnknownCode,
  onOpenScanHistory,
  onOpenSellHistory,
  onOpenSettings,
}: SearchScreenProps = {}): React.JSX.Element {
  const shopSettings = useStore(state => state.shopSettings);
  const cartCount = useCartStore(state => state.items.length);
  const [query, setQuery] = useState('');
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [selectedMedicine, setSelectedMedicine] = useState<Medicine | null>(
    null,
  );
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [isFromCache, setIsFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(startScanner);
  const [isProcessingScan, setIsProcessingScan] = useState(false);
  const [homeSummary, setHomeSummary] = useState({
    todaySales: 0,
    lowStock: 0,
    expirySoon: 0,
  });
  const [isHomeSummaryLoading, setIsHomeSummaryLoading] = useState(false);
  const searchInputRef = useRef<TextInput | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const scanBarcode = useCallback(async (rawValue: string, scanType: string) => {
    setIsProcessingScan(true);
    setCameraActive(false);

    try {
      const payload = parseScanPayload(rawValue);
      const matchedMedicine = await medicineService.getMedicineByBarcode(
        payload.lookupCode,
      );
      scanService
        .recordScan({
          scannedCode: payload.displayValue,
          scanType,
          payloadKind: payload.payloadKind,
          medicineId: matchedMedicine?.id,
          medicineName: matchedMedicine?.name,
          resultStatus: matchedMedicine ? 'found' : 'not-found',
        })
        .catch(() => undefined);

      if (matchedMedicine) {
        setSelectedMedicine(matchedMedicine);
      } else {
        Alert.alert(
          'Medicine not found',
          `Code: ${payload.lookupCode}\n\nThis code is not in your inventory yet.`,
          [
            {text: 'Scan Again', onPress: () => setCameraActive(true)},
            {
              text: 'Add Medicine',
              onPress: () => onAddUnknownCode?.(payload.lookupCode),
            },
          ],
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scan failed';
      showErrorToast(msg);
    } finally {
      setIsProcessingScan(false);
    }
  }, [onAddUnknownCode]);

  const executeSearch = useCallback(
    async (searchQuery: string, currentRequestId: number) => {
      try {
        const results = await medicineService.searchMedicines(
          searchQuery,
          fromCache => {
            if (currentRequestId === requestId.current) {
              setIsFromCache(fromCache);
            }
          },
        );

        if (currentRequestId === requestId.current) {
          setMedicines(results);
          setError(null);
          setHasSearched(true);
        }
      } catch (searchError) {
        if (currentRequestId === requestId.current) {
          setMedicines([]);
          setError(getErrorMessage(searchError));
          setHasSearched(true);
          setIsFromCache(false);
        }
      } finally {
        if (currentRequestId === requestId.current) {
          setIsSearching(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    const normalizedQuery = query.trim();
    const currentRequestId = requestId.current + 1;
    requestId.current = currentRequestId;
    setError(null);
    setIsFromCache(false);

    if (!normalizedQuery) {
      setMedicines([]);
      setHasSearched(false);
      setIsSearching(false);
      return;
    }

    setMedicines([]);
    setHasSearched(false);
    setIsSearching(true);
    debounceTimer.current = setTimeout(() => {
      executeSearch(normalizedQuery, currentRequestId).catch(() => undefined);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [executeSearch, query]);

  useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      setIsHomeSummaryLoading(true);
      Promise.all([
        dashboardService.getTodaySummary(),
        medicineService.getLowStockMedicines(shopSettings.defaultLowStockThreshold),
        medicineService.getNearExpiryMedicines(shopSettings.defaultExpiryWarningDays),
      ])
        .then(([todaySummary, lowStock, expirySoon]) => {
          if (!isMounted) {
            return;
          }

          setHomeSummary({
            todaySales: todaySummary.revenue,
            lowStock: lowStock.length,
            expirySoon: expirySoon.length,
          });
        })
        .catch(() => undefined)
        .finally(() => {
          if (isMounted) {
            setIsHomeSummaryLoading(false);
          }
        });
    }, 350);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [shopSettings.defaultExpiryWarningDays, shopSettings.defaultLowStockThreshold]);

  const renderContent = () => {
    if (isSearching) {
      return (
        <View style={styles.centerState}>
          <ActivityIndicator color="#1B5E20" size="large" />
          <Text style={styles.stateSubtitle}>Searching medicines…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.centerState}>
          <Text style={styles.errorTitle}>Search unavailable</Text>
          <Text style={styles.stateSubtitle}>{error}</Text>
        </View>
      );
    }

    if (hasSearched && medicines.length === 0) {
      return (
        <View style={styles.centerState}>
          <Text style={styles.emptyTitle}>No medicines found.</Text>
          <Text style={styles.stateSubtitle}>Try different name.</Text>
        </View>
      );
    }

    if (!hasSearched) {
      return (
        <ScrollView
          contentContainerStyle={styles.homeContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.welcomeCard}>
            <Text style={styles.welcomeTitle}>{shopSettings.businessName}</Text>
            <Text style={styles.welcomeSubtitle}>
              Fast search, barcode scan and quick sale.
            </Text>
            <Text style={styles.homeHint}>
              Search by brand, generic, batch, barcode, rack or category.
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Today Sales</Text>
              <Text style={styles.summaryValue}>
                {isHomeSummaryLoading
                  ? '...'
                  : formatRupees(homeSummary.todaySales)}
              </Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Need Order</Text>
              <Text style={styles.summaryValue}>
                {isHomeSummaryLoading ? '...' : homeSummary.lowStock}
              </Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Expiry Soon</Text>
              <Text style={styles.summaryValue}>
                {isHomeSummaryLoading ? '...' : homeSummary.expirySoon}
              </Text>
            </View>
          </View>

          <Text style={styles.quickTitle}>Quick actions</Text>
          <View style={styles.quickGrid}>
            <Pressable
              accessibilityRole="button"
              onPress={() => searchInputRef.current?.focus()}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Find Medicine</Text>
              <Text style={styles.quickActionSubtitle}>
                Type brand, generic or batch.
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenCart}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Current Bill</Text>
              <Text style={styles.quickActionSubtitle}>
                {cartCount} item(s) ready for checkout.
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenCustomerReturns}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Customer Return</Text>
              <Text style={styles.quickActionSubtitle}>
                Return an item against its bill.
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setCameraActive(true)}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Scan Barcode</Text>
              <Text style={styles.quickActionSubtitle}>
                Find by pack barcode.
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenAddStock}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Add Stock</Text>
              <Text style={styles.quickActionSubtitle}>
                Manual entry or scan bill.
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenSellHistory}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Khatha Book</Text>
              <Text style={styles.quickActionSubtitle}>
                Review customer sales.
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenSettings}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Shop Settings</Text>
              <Text style={styles.quickActionSubtitle}>
                Alerts, defaults and store name.
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenScanHistory}
              style={styles.quickAction}>
              <Text style={styles.quickActionTitle}>Scan History</Text>
              <Text style={styles.quickActionSubtitle}>
                Review found and missing codes.
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      );
    }

    return (
      <FlatList
        contentContainerStyle={styles.listContent}
        data={medicines}
        keyboardShouldPersistTaps="handled"
        keyExtractor={item => item.id}
        renderItem={({item}) => (
          <MedicineCard medicine={item} onSell={setSelectedMedicine} />
        )}
        showsVerticalScrollIndicator={false}
        initialNumToRender={15}
        maxToRenderPerBatch={15}
        windowSize={11}
        removeClippedSubviews={Platform.OS === 'android'}
      />
    );
  };

  if (cameraActive) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.cameraSafe}>
        <View style={styles.cameraHeader}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setCameraActive(false)}
            style={styles.backButton}>
            <Text style={styles.backText}>Cancel</Text>
          </Pressable>
          <Text style={styles.cameraTitle}>Scan Barcode</Text>
          <View style={styles.headerSpacer} />
        </View>
        <View style={styles.cameraBody}>
          <BarcodeScannerView
            disabled={isProcessingScan}
            isActive={cameraActive}
            onScan={scanBarcode}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.title}>Find Medicine</Text>
            <Text style={styles.subtitle}>Price, stock and quick sale</Text>
          </View>
          <View style={styles.headerActions}>
            {isFromCache && (
              <View style={styles.offlineBadge}>
                <Text style={styles.offlineBadgeText}>Cached</Text>
              </View>
            )}
            <Pressable
              accessibilityLabel="Open current bill"
              accessibilityRole="button"
              onPress={onOpenCart}
              style={styles.settingsButton}>
              <Text style={styles.settingsButtonText}>Bill {cartCount}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Open Khatha book"
              accessibilityRole="button"
              onPress={onOpenKhatha}
              style={styles.settingsButton}>
              <Text style={styles.settingsButtonText}>Khatha</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            accessibilityLabel="Search medicines"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder="Search medicine, salt, batch, barcode, rack"
            placeholderTextColor="#7B8794"
            ref={searchInputRef}
            returnKeyType="search"
            style={styles.searchInput}
            value={query}
          />
          <Pressable
            accessibilityLabel="Scan Barcode"
            accessibilityRole="button"
            onPress={() => setCameraActive(true)}
            style={styles.scanButton}>
            <Text style={styles.scanButtonText}>📷 Scan</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.content}>{renderContent()}</View>

      <SellBottomSheet
        medicine={selectedMedicine}
        onClose={() => setSelectedMedicine(null)}
        visible={selectedMedicine !== null}
      />

      {isProcessingScan && (
        <View style={styles.scanOverlay}>
          <ActivityIndicator color="#1B5E20" size="large" />
          <Text style={styles.scanTitle}>Checking inventory…</Text>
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
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DDE7EF',
    borderBottomWidth: 1,
    paddingBottom: 16,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  headerActions: {alignItems: 'center', flexDirection: 'row', gap: 8},
  title: {
    color: '#102A43',
    fontSize: 24,
    fontWeight: '800',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 2,
  },
  offlineBadge: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  offlineBadgeText: {
    color: '#1B5E20',
    fontSize: 14,
    fontWeight: '700',
  },
  settingsButton: {
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 10,
  },
  settingsButtonText: {color: '#334155', fontSize: 12, fontWeight: '900'},
  searchInput: {
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 12,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 17,
    flex: 1,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  scanButton: {
    backgroundColor: '#E8F5E9',
    borderColor: '#1B5E20',
    borderWidth: 1,
    borderRadius: 12,
    height: 52,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  scanButtonText: {
    color: '#1B5E20',
    fontSize: 15,
    fontWeight: '800',
  },
  cameraSafe: {
    backgroundColor: '#0F172A',
    flex: 1,
  },
  cameraHeader: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    minHeight: 58,
    paddingHorizontal: 12,
  },
  backButton: {
    justifyContent: 'center',
    minHeight: 48,
    width: 64,
  },
  backText: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '800',
  },
  cameraTitle: {
    color: '#102A43',
    flex: 1,
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
  },
  headerSpacer: {
    width: 64,
  },
  cameraBody: {
    flex: 1,
  },
  scanOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    gap: 12,
  },
  scanTitle: {
    color: '#1B5E20',
    fontSize: 18,
    fontWeight: '800',
  },
  content: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  centerState: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  emptyIconCircle: {
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    borderRadius: 34,
    height: 68,
    justifyContent: 'center',
    marginBottom: 16,
    width: 68,
  },
  emptyIcon: {
    color: '#1B5E20',
    fontSize: 36,
    fontWeight: '900',
  },
  homeContent: {
    padding: 16,
    paddingBottom: 32,
  },
  welcomeCard: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8DFC8',
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  welcomeTitle: {
    color: '#14532D',
    fontSize: 24,
    fontWeight: '900',
  },
  welcomeSubtitle: {
    color: '#2F6B3B',
    fontSize: 16,
    lineHeight: 22,
    marginTop: 6,
  },
  homeHint: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    color: '#334155',
    fontSize: 15,
    lineHeight: 21,
    marginTop: 14,
    padding: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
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
    fontSize: 18,
    fontWeight: '900',
    marginTop: 6,
  },
  quickTitle: {
    color: '#102A43',
    fontSize: 18,
    fontWeight: '900',
    marginTop: 20,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
  },
  quickAction: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 16,
    borderWidth: 1,
    minHeight: 96,
    padding: 14,
    width: '48%',
  },
  quickActionTitle: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '900',
  },
  quickActionSubtitle: {
    color: '#64748B',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  emptyTitle: {
    color: '#334155',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorTitle: {
    color: '#B91C1C',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateSubtitle: {
    color: '#64748B',
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
    textAlign: 'center',
  },
});
