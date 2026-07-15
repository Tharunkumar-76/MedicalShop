import React, {useCallback, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import type {RootStackParamList} from '../navigation/types';
import {reorderService} from '../services/reorderService';
import {useStore} from '../store/useStore';
import type {
  PurchaseOrderDraft,
  PurchaseOrderStatus,
  ReorderSuggestion,
} from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'Reorder'>;
type Workspace = 'suggestions' | 'orders';

function orderMessage(order: PurchaseOrderDraft): string {
  return [
    `PURCHASE ORDER - ${order.supplierName}`,
    ...order.items.map(item => {
      const remaining = Math.max(0, item.orderedBaseUnits - item.receivedBaseUnits);
      return `${item.medicineName}: ${item.orderedBaseUnits} loose (${remaining} pending)`;
    }),
  ].join('\n');
}

export function ReorderScreen({navigation}: Props): React.JSX.Element {
  const settings = useStore(state => state.shopSettings);
  const [workspace, setWorkspace] = useState<Workspace>('suggestions');
  const [items, setItems] = useState<ReorderSuggestion[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderDraft[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [next, savedOrders] = await Promise.all([
        reorderService.getReorderSuggestions(settings),
        reorderService.getPurchaseOrderDrafts(),
      ]);
      setItems(next);
      setOrders(savedOrders);
      setSelected(Object.fromEntries(next.map(item => [item.medicineId, true])));
      setQuantities(
        Object.fromEntries(
          next.map(item => [item.medicineId, String(item.suggestedBaseUnits)]),
        ),
      );
    } catch (error) {
      Alert.alert(
        'Reorder unavailable',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const chosen = useMemo(
    () => items.filter(item => selected[item.medicineId]),
    [items, selected],
  );

  const shareSuggestions = () =>
    Share.share({
      message: [
        'SUPPLIER REORDER LIST',
        ...chosen.map(
          item =>
            `${item.medicineName} - ${
              quantities[item.medicineId] || item.suggestedBaseUnits
            } loose - ${item.supplierName}`,
        ),
      ].join('\n'),
    });

  const createDrafts = async () => {
    if (!chosen.length) {
      Alert.alert('Nothing selected', 'Select at least one medicine.');
      return;
    }
    setSaving(true);
    try {
      const groups = new Map<string, ReorderSuggestion[]>();
      for (const item of chosen) {
        const group = groups.get(item.supplierName) ?? [];
        group.push({
          ...item,
          suggestedBaseUnits: Math.max(
            1,
            Math.trunc(
              Number(quantities[item.medicineId]) || item.suggestedBaseUnits,
            ),
          ),
        });
        groups.set(item.supplierName, group);
      }
      for (const [supplier, suggestions] of groups) {
        await reorderService.createPurchaseOrderDraft(supplier, suggestions);
      }
      await load();
      setWorkspace('orders');
      Alert.alert('Drafts created', `${groups.size} supplier order draft(s) saved.`);
    } catch (error) {
      Alert.alert(
        'Could not create drafts',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const updateOrder = async (
    order: PurchaseOrderDraft,
    status: PurchaseOrderStatus,
  ) => {
    try {
      await reorderService.setPurchaseOrderStatus(order.id, status);
      if (status === 'shared') {
        await Share.share({message: orderMessage(order)});
      }
      await load();
    } catch (error) {
      Alert.alert(
        'Order not updated',
        error instanceof Error ? error.message : 'Try again.',
      );
    }
  };

  const renderSuggestion = ({item}: {item: ReorderSuggestion}) => (
    <View style={styles.card}>
      <Pressable
        onPress={() =>
          setSelected(current => ({
            ...current,
            [item.medicineId]: !current[item.medicineId],
          }))
        }
        style={styles.row}>
        <View style={[styles.check, selected[item.medicineId] && styles.checked]}>
          <Text style={styles.checkText}>{selected[item.medicineId] ? '✓' : ''}</Text>
        </View>
        <View style={styles.copy}>
          <Text style={styles.name}>{item.medicineName}</Text>
          <Text style={styles.supplier}>{item.supplierName}</Text>
        </View>
        <View style={styles.priority}>
          <Text style={styles.priorityText}>{item.priority.replace(/-/g, ' ')}</Text>
        </View>
      </Pressable>
      <View style={styles.metrics}>
        <Text style={styles.metric}>Stock: {item.usableStockBaseUnits}</Text>
        <Text style={styles.metric}>Daily sale: {item.averageDailySales}</Text>
      </View>
      <Text style={styles.label}>Order loose units</Text>
      <TextInput
        keyboardType="number-pad"
        onChangeText={value =>
          setQuantities(current => ({...current, [item.medicineId]: value}))
        }
        style={styles.input}
        value={quantities[item.medicineId]}
      />
      <Text style={styles.suggestion}>Suggested: {item.suggestedDisplay}</Text>
    </View>
  );

  const renderOrder = ({item}: {item: PurchaseOrderDraft}) => {
    const ordered = item.items.reduce((sum, line) => sum + line.orderedBaseUnits, 0);
    const received = item.items.reduce((sum, line) => sum + line.receivedBaseUnits, 0);
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.copy}>
            <Text style={styles.name}>{item.supplierName}</Text>
            <Text style={styles.supplier}>{item.items.length} medicine(s)</Text>
          </View>
          <View style={styles.statusChip}>
            <Text style={styles.statusText}>{item.status.replace(/-/g, ' ')}</Text>
          </View>
        </View>
        {item.items.map(line => (
          <View key={line.medicineId} style={styles.orderLine}>
            <Text style={styles.orderMedicine}>{line.medicineName}</Text>
            <Text style={styles.orderQty}>
              {line.receivedBaseUnits}/{line.orderedBaseUnits} received
            </Text>
          </View>
        ))}
        <Text style={styles.progress}>
          Total progress: {received} of {ordered} loose units
        </Text>
        {!!item.linkedPurchaseInvoiceIds?.length && (
          <Text style={styles.linked}>
            Linked to {item.linkedPurchaseInvoiceIds.length} purchase bill(s)
          </Text>
        )}
        <View style={styles.orderActions}>
          <Pressable
            onPress={() => Share.share({message: orderMessage(item)})}
            style={styles.smallSecondary}>
            <Text style={styles.smallSecondaryText}>Share</Text>
          </Pressable>
          {item.status === 'draft' && (
            <Pressable
              onPress={() => updateOrder(item, 'shared')}
              style={styles.smallPrimary}>
              <Text style={styles.smallPrimaryText}>Share & Mark Shared</Text>
            </Pressable>
          )}
          {item.status === 'shared' && (
            <Pressable
              onPress={() => updateOrder(item, 'ordered')}
              style={styles.smallPrimary}>
              <Text style={styles.smallPrimaryText}>Mark Ordered</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={navigation.goBack} style={styles.back}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <View>
          <Text style={styles.title}>Reorder</Text>
          <Text style={styles.subtitle}>Suggestions and supplier orders</Text>
        </View>
      </View>
      <View style={styles.tabs}>
        {(['suggestions', 'orders'] as Workspace[]).map(value => (
          <Pressable
            key={value}
            onPress={() => setWorkspace(value)}
            style={[styles.tab, workspace === value && styles.tabActive]}>
            <Text style={[styles.tabText, workspace === value && styles.tabTextActive]}>
              {value === 'suggestions' ? `Suggestions (${items.length})` : `Orders (${orders.length})`}
            </Text>
          </Pressable>
        ))}
      </View>
      {workspace === 'suggestions' && (
        <View style={styles.info}>
          <Text style={styles.infoText}>
            {settings.reorderAnalysisDays}-day sales · {settings.reorderLeadTimeDays}-day
            lead · {settings.reorderSafetyStockDays}-day safety
          </Text>
        </View>
      )}
      {loading ? (
        <ActivityIndicator color="#166534" size="large" style={styles.loader} />
      ) : workspace === 'suggestions' ? (
        <FlatList
          contentContainerStyle={styles.list}
          data={items}
          keyExtractor={item => item.medicineId}
          ListEmptyComponent={<Text style={styles.empty}>No medicines need ordering.</Text>}
          renderItem={renderSuggestion}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
        />
      ) : (
        <FlatList
          contentContainerStyle={styles.list}
          data={orders}
          keyExtractor={item => item.id}
          ListEmptyComponent={<Text style={styles.empty}>No supplier order drafts yet.</Text>}
          renderItem={renderOrder}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
        />
      )}
      {workspace === 'suggestions' && (
        <View style={styles.footer}>
          <Pressable
            disabled={!chosen.length}
            onPress={shareSuggestions}
            style={styles.secondary}>
            <Text style={styles.secondaryText}>Share List</Text>
          </Pressable>
          <Pressable
            disabled={saving || !chosen.length}
            onPress={createDrafts}
            style={styles.primary}>
            {saving ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.primaryText}>Create Order Drafts</Text>
            )}
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {backgroundColor: '#F4F7F9', flex: 1},
  header: {alignItems: 'center', backgroundColor: '#FFF', borderBottomColor: '#E2E8F0', borderBottomWidth: 1, flexDirection: 'row', gap: 12, minHeight: 72, paddingHorizontal: 14},
  back: {backgroundColor: '#ECFDF5', borderRadius: 12, justifyContent: 'center', minHeight: 46, paddingHorizontal: 14},
  backText: {color: '#166534', fontSize: 16, fontWeight: '900'},
  title: {color: '#102A43', fontSize: 23, fontWeight: '900'},
  subtitle: {color: '#64748B', fontSize: 14},
  tabs: {backgroundColor: '#FFF', flexDirection: 'row', gap: 8, padding: 12},
  tab: {alignItems: 'center', backgroundColor: '#F1F5F9', borderRadius: 11, flex: 1, justifyContent: 'center', minHeight: 46},
  tabActive: {backgroundColor: '#166534'},
  tabText: {color: '#475569', fontSize: 14, fontWeight: '800'},
  tabTextActive: {color: '#FFF'},
  info: {backgroundColor: '#ECFDF5', borderRadius: 12, margin: 14, marginBottom: 0, padding: 12},
  infoText: {color: '#166534', fontSize: 13, fontWeight: '700'},
  loader: {marginTop: 60},
  list: {padding: 14, paddingBottom: 110},
  card: {backgroundColor: '#FFF', borderColor: '#E2E8F0', borderRadius: 16, borderWidth: 1, marginBottom: 11, padding: 15},
  row: {alignItems: 'center', flexDirection: 'row', gap: 10},
  check: {alignItems: 'center', borderColor: '#94A3B8', borderRadius: 7, borderWidth: 2, height: 27, justifyContent: 'center', width: 27},
  checked: {backgroundColor: '#166534', borderColor: '#166534'},
  checkText: {color: '#FFF', fontSize: 17, fontWeight: '900'},
  copy: {flex: 1},
  name: {color: '#102A43', fontSize: 17, fontWeight: '900'},
  supplier: {color: '#64748B', fontSize: 13, marginTop: 3},
  priority: {backgroundColor: '#FFF7ED', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6},
  priorityText: {color: '#B45309', fontSize: 11, fontWeight: '900', textTransform: 'capitalize'},
  statusChip: {backgroundColor: '#ECFDF5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7},
  statusText: {color: '#166534', fontSize: 11, fontWeight: '900', textTransform: 'capitalize'},
  metrics: {flexDirection: 'row', gap: 18, marginTop: 13},
  metric: {color: '#475569', fontSize: 13, fontWeight: '700'},
  label: {color: '#334155', fontSize: 13, fontWeight: '800', marginTop: 12},
  input: {backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 10, borderWidth: 1, color: '#102A43', fontSize: 17, marginTop: 6, minHeight: 48, paddingHorizontal: 12},
  suggestion: {color: '#166534', fontSize: 12, fontWeight: '700', marginTop: 6},
  orderLine: {borderBottomColor: '#E2E8F0', borderBottomWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'space-between', paddingVertical: 10},
  orderMedicine: {color: '#334155', flex: 1, fontSize: 14, fontWeight: '700'},
  orderQty: {color: '#475569', fontSize: 13},
  progress: {color: '#102A43', fontSize: 14, fontWeight: '900', marginTop: 12},
  linked: {color: '#166534', fontSize: 12, fontWeight: '700', marginTop: 5},
  orderActions: {flexDirection: 'row', gap: 8, marginTop: 14},
  smallSecondary: {alignItems: 'center', borderColor: '#166534', borderRadius: 10, borderWidth: 1, justifyContent: 'center', minHeight: 46, paddingHorizontal: 13},
  smallSecondaryText: {color: '#166534', fontSize: 13, fontWeight: '900'},
  smallPrimary: {alignItems: 'center', backgroundColor: '#166534', borderRadius: 10, flex: 1, justifyContent: 'center', minHeight: 46, paddingHorizontal: 12},
  smallPrimaryText: {color: '#FFF', fontSize: 13, fontWeight: '900', textAlign: 'center'},
  empty: {color: '#64748B', fontSize: 16, marginTop: 60, textAlign: 'center'},
  footer: {backgroundColor: '#FFF', borderTopColor: '#E2E8F0', borderTopWidth: 1, bottom: 0, flexDirection: 'row', gap: 10, left: 0, padding: 12, position: 'absolute', right: 0},
  secondary: {alignItems: 'center', borderColor: '#166534', borderRadius: 12, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 56},
  secondaryText: {color: '#166534', fontSize: 15, fontWeight: '900'},
  primary: {alignItems: 'center', backgroundColor: '#166534', borderRadius: 12, flex: 1.4, justifyContent: 'center', minHeight: 56},
  primaryText: {color: '#FFF', fontSize: 15, fontWeight: '900'},
});
