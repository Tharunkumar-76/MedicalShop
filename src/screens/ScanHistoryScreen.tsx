import React, {useCallback, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import type {RootStackParamList} from '../navigation/types';
import {scanService} from '../services/scanService';
import type {AppTimestamp, ScanHistoryEntry} from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'ScanHistory'>;

function formatScannedAt(value: AppTimestamp): string {
  const date =
    value instanceof Date
      ? value
      : value && 'toDate' in value
        ? value.toDate()
        : null;
  if (!date) {
    return 'Time unavailable';
  }
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ScanHistoryScreen({navigation}: Props): React.JSX.Element {
  const [entries, setEntries] = useState<ScanHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refreshing = false) => {
    refreshing ? setIsRefreshing(true) : setIsLoading(true);
    try {
      setEntries(await scanService.getRecentScans());
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Could not load scan history.',
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          onPress={navigation.goBack}
          style={styles.backButton}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>Scan History</Text>
          <Text style={styles.subtitle}>Latest 100 medicine scans</Text>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#16803C" size="large" />
          <Text style={styles.centerText}>Loading scans…</Text>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={entries.length ? styles.list : styles.emptyList}
          data={entries}
          keyExtractor={item => item.id}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl
              colors={['#16803C']}
              onRefresh={() => load(true)}
              refreshing={isRefreshing}
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No scans yet</Text>
              <Text style={styles.centerText}>
                Scan a medicine from Home and it will appear here.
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
              accessibilityRole={item.medicineId ? 'button' : undefined}
              disabled={!item.medicineId}
              onPress={() =>
                item.medicineId &&
                navigation.navigate('MedicineDetail', {medicineId: item.medicineId})
              }
              style={styles.card}>
              <View style={styles.cardTop}>
                <Text numberOfLines={1} style={styles.medicineName}>
                  {item.medicineName ?? 'Medicine not found'}
                </Text>
                <View
                  style={[
                    styles.status,
                    item.resultStatus === 'found' ? styles.found : styles.missing,
                  ]}>
                  <Text
                    style={[
                      styles.statusText,
                      item.resultStatus === 'found'
                        ? styles.foundText
                        : styles.missingText,
                    ]}>
                    {item.resultStatus === 'found' ? 'FOUND' : 'MISSING'}
                  </Text>
                </View>
              </View>
              <Text selectable style={styles.code}>{item.scannedCode}</Text>
              <Text style={styles.meta}>
                {item.scanType.replace(/-/g, ' ')} · {formatScannedAt(item.scannedAt)}
              </Text>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {backgroundColor: '#F5F9FC', flex: 1},
  header: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DDE7EF',
    borderBottomWidth: 1,
    flexDirection: 'row',
    padding: 14,
  },
  backButton: {backgroundColor: '#E8F5E9', borderRadius: 12, minHeight: 48, paddingHorizontal: 16, justifyContent: 'center'},
  backText: {color: '#166534', fontSize: 17, fontWeight: '900'},
  headerText: {marginLeft: 14},
  title: {color: '#102A43', fontSize: 24, fontWeight: '900'},
  subtitle: {color: '#64748B', fontSize: 15, marginTop: 2},
  center: {alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24},
  centerText: {color: '#64748B', fontSize: 16, lineHeight: 23, marginTop: 10, textAlign: 'center'},
  list: {padding: 14, paddingBottom: 32},
  emptyList: {flexGrow: 1, justifyContent: 'center', padding: 24},
  empty: {alignItems: 'center'},
  emptyTitle: {color: '#334155', fontSize: 21, fontWeight: '900'},
  card: {backgroundColor: '#FFFFFF', borderColor: '#DDE7EF', borderRadius: 16, borderWidth: 1, marginBottom: 10, padding: 15},
  cardTop: {alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between'},
  medicineName: {color: '#102A43', flex: 1, fontSize: 18, fontWeight: '900', marginRight: 10},
  status: {borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5},
  found: {backgroundColor: '#DCFCE7'},
  missing: {backgroundColor: '#FEF3C7'},
  statusText: {fontSize: 11, fontWeight: '900'},
  foundText: {color: '#166534'},
  missingText: {color: '#92400E'},
  code: {color: '#334155', fontSize: 15, marginTop: 10},
  meta: {color: '#64748B', fontSize: 13, marginTop: 8, textTransform: 'capitalize'},
  errorBanner: {backgroundColor: '#FEE2E2', borderRadius: 12, marginBottom: 12, padding: 12},
  errorText: {color: '#991B1B', fontSize: 15},
});

