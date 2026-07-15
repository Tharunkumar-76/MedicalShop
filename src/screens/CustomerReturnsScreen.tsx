import React, {useCallback, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import type {RootStackParamList} from '../navigation/types';
import {returnService} from '../services/returnService';
import {salesService} from '../services/salesService';
import {customerService} from '../services/customerService';
import {useStore} from '../store/useStore';
import type {Customer, PaymentMethod, ReturnCondition, ReturnRecord, Sale} from '../types';
import {formatRupees} from '../utils/helpers';
import {KeyboardAwareBottomSheet} from '../components/KeyboardAwareBottomSheet';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerReturns'>;
type RefundMethod = PaymentMethod | 'khatha-adjustment' | 'original';

export function CustomerReturnsScreen({navigation}: Props): React.JSX.Element {
  const settings = useStore(state => state.shopSettings);
  const [workspace, setWorkspace] = useState<'new' | 'history'>('new');
  const [sales, setSales] = useState<Sale[]>([]);
  const [history, setHistory] = useState<ReturnRecord[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Sale | null>(null);
  const [query, setQuery] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('Customer returned sealed medicine');
  const [condition, setCondition] = useState<ReturnCondition>('resalable');
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('original');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [page, returns, customerList] = await Promise.all([
        salesService.getSalesHistory({}, null, 200),
        returnService.getReturns('customer'),
        customerService.getCustomers(),
      ]);
      setSales(
        page.sales.filter(
          sale => (sale.baseUnitsDeducted ?? 0) - (sale.returnedBaseUnits ?? 0) > 0,
        ),
      );
      setHistory(returns);
      setCustomers(customerList);
    } catch (error) {
      Alert.alert(
        'Could not load returns data',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const getCustomerNameForSale = useCallback(
    (sale: Sale) => {
      if (sale.customerName && sale.customerName.trim() !== '') {
        return sale.customerName;
      }
      if (sale.customerId) {
        const cust = customers.find(c => c.id === sale.customerId);
        if (cust) return cust.name;
      }
      return 'Walk-in customer';
    },
    [customers],
  );

  const getCustomerNameForReturn = useCallback(
    (ret: ReturnRecord) => {
      if (ret.customerName && ret.customerName.trim() !== '') {
        return ret.customerName;
      }
      if (ret.customerId) {
        const cust = customers.find(c => c.id === ret.customerId);
        if (cust) return cust.name;
      }
      const sale = sales.find(
        s => s.id === ret.sourceSaleId || s.sourceSaleId === ret.sourceSaleId,
      );
      if (sale) {
        return getCustomerNameForSale(sale);
      }
      return 'Walk-in customer';
    },
    [customers, sales, getCustomerNameForSale],
  );

  const visibleSales = useMemo(() => {
    const clean = query.trim().toLowerCase();
    return clean
      ? sales.filter(
          sale =>
            (sale.medicineName ?? '').toLowerCase().includes(clean) ||
            getCustomerNameForSale(sale).toLowerCase().includes(clean) ||
            (sale.transactionId ?? '').toLowerCase().includes(clean),
        )
      : sales;
  }, [query, sales, getCustomerNameForSale]);

  const visibleHistory = useMemo(() => {
    const clean = query.trim().toLowerCase();
    return clean
      ? history.filter(
          item =>
            (item.medicineName ?? '').toLowerCase().includes(clean) ||
            getCustomerNameForReturn(item).toLowerCase().includes(clean) ||
            (item.sourceSaleId ?? '').toLowerCase().includes(clean),
        )
      : history;
  }, [query, history, getCustomerNameForReturn]);

  const open = (sale: Sale) => {
    const refundable = (sale.baseUnitsDeducted ?? 0) - (sale.returnedBaseUnits ?? 0);
    setSelected(sale);
    setQuantity(String(refundable));
    setReason('Customer returned sealed medicine');
    setCondition('resalable');
    setRefundMethod((sale.dueAmount ?? 0) > 0 ? 'khatha-adjustment' : 'original');
  };

  const save = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const result = await returnService.createCustomerReturn({
        saleId: selected.id,
        quantityBaseUnits: Number(quantity),
        condition,
        reason,
        refundMethod,
        operatorName: settings.defaultCollectorName,
      });
      setSelected(null);
      await load();
      Alert.alert(
        'Return recorded',
        result.refundAmount > 0
          ? `Refund ${formatRupees(result.refundAmount)} by ${result.refundMethod}.`
          : 'The customer’s Khatha balance was adjusted.',
      );
    } catch (error) {
      Alert.alert(
        'Return not recorded',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable onPress={navigation.goBack} style={s.back}>
          <Text style={s.backText}>Back</Text>
        </Pressable>
        <View>
          <Text style={s.title}>Customer Returns</Text>
          <Text style={s.subtitle}>Return against an original bill</Text>
        </View>
      </View>
      <View style={s.tabs}>
        {(['new', 'history'] as const).map(value => (
          <Pressable
            key={value}
            onPress={() => setWorkspace(value)}
            style={[s.tab, workspace === value && s.tabActive]}>
            <Text style={[s.tabText, workspace === value && s.tabTextActive]}>
              {value === 'new' ? 'New Return' : `History (${history.length})`}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        onChangeText={setQuery}
        placeholder="Search medicine, customer or bill"
        placeholderTextColor="#94A3B8"
        style={s.search}
        value={query}
      />
      {loading ? (
        <ActivityIndicator color="#166534" size="large" style={s.loader} />
      ) : workspace === 'new' ? (
        <FlatList
          contentContainerStyle={s.list}
          data={visibleSales}
          keyExtractor={item => item.id}
          ListEmptyComponent={<Text style={s.empty}>No refundable sale items found.</Text>}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => {
            const available = (item.baseUnitsDeducted ?? 0) - (item.returnedBaseUnits ?? 0);
            return (
              <View style={s.card}>
                <Text style={s.name}>{item.medicineName}</Text>
                <Text style={s.meta}>
                  {getCustomerNameForSale(item)} · Bill {item.transactionId ?? item.id}
                </Text>
                <View style={s.row}>
                  <Text style={s.stock}>{available} loose refundable</Text>
                  <Text style={s.amount}>{formatRupees(item.totalAmount ?? 0)}</Text>
                </View>
                <Pressable onPress={() => open(item)} style={s.returnButton}>
                  <Text style={s.returnText}>Return Item</Text>
                </Pressable>
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          contentContainerStyle={s.list}
          data={visibleHistory}
          keyExtractor={item => item.id}
          ListEmptyComponent={<Text style={s.empty}>No customer returns recorded.</Text>}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => (
            <View style={s.card}>
              <View style={s.historyTop}>
                <View style={s.historyCopy}>
                  <Text style={s.name}>{item.medicineName}</Text>
                  <Text style={s.meta}>
                    {getCustomerNameForReturn(item)} · Bill {item.sourceSaleId}
                  </Text>
                </View>
                <View style={s.statusChip}>
                  <Text style={s.statusText}>{item.condition.toUpperCase()}</Text>
                </View>
              </View>
              <Text style={s.stock}>
                Returned {item.quantityBaseUnits} loose · Refund {formatRupees(item.refundAmount)} ({item.refundMethod})
              </Text>
              {item.reason ? <Text style={s.reasonText}>Reason: {item.reason}</Text> : null}
            </View>
          )}
        />
      )}
      <KeyboardAwareBottomSheet
        visible={selected !== null}
        onClose={() => setSelected(null)}
        disabled={saving}
        footer={
          <View style={s.actions}>
            <Pressable onPress={() => setSelected(null)} style={s.cancel}>
              <Text style={s.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable disabled={saving} onPress={save} style={s.confirm}>
              {saving ? <ActivityIndicator color="#FFF" /> : <Text style={s.confirmText}>Confirm Return</Text>}
            </Pressable>
          </View>
        }
      >
        <Text style={s.modalTitle}>Return Medicine</Text>
        <Text style={s.modalSub}>{selected?.medicineName}</Text>
        <Text style={s.label}>Loose units *</Text>
        <TextInput
          keyboardType="number-pad"
          onChangeText={setQuantity}
          style={s.input}
          value={quantity}
        />
        <Text style={s.label}>Condition *</Text>
        <View style={s.wrap}>
          {(['resalable', 'damaged', 'expired'] as ReturnCondition[]).map(value => (
            <Pressable
              key={value}
              onPress={() => setCondition(value)}
              style={[s.chip, condition === value && s.chipActive]}>
              <Text style={[s.chipText, condition === value && s.chipTextActive]}>{value}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.label}>Refund *</Text>
        <View style={s.wrap}>
          {(['original', 'cash', 'upi', 'khatha-adjustment'] as RefundMethod[]).map(value => (
            <Pressable
              key={value}
              onPress={() => setRefundMethod(value)}
              style={[s.chip, refundMethod === value && s.chipActive]}>
              <Text style={[s.chipText, refundMethod === value && s.chipTextActive]}>
                {value.replace(/-/g, ' ')}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.label}>Reason *</Text>
        <TextInput
          multiline
          onChangeText={setReason}
          style={[s.input, s.note]}
          value={reason}
        />
      </KeyboardAwareBottomSheet>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: {backgroundColor: '#F4F7F9', flex: 1},
  header: {
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderBottomColor: '#E2E8F0',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 72,
    paddingHorizontal: 14,
  },
  back: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 14,
  },
  backText: {color: '#166534', fontSize: 16, fontWeight: '900'},
  title: {color: '#102A43', fontSize: 23, fontWeight: '900'},
  subtitle: {color: '#64748B', fontSize: 14},
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {borderBottomColor: '#166534'},
  tabText: {color: '#64748B', fontSize: 15, fontWeight: '700'},
  tabTextActive: {color: '#166534', fontWeight: '900'},
  search: {
    backgroundColor: '#FFF',
    borderColor: '#CBD5E1',
    borderRadius: 13,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 16,
    margin: 14,
    marginBottom: 0,
    minHeight: 52,
    paddingHorizontal: 13,
  },
  loader: {marginTop: 60},
  list: {padding: 14, paddingBottom: 40},
  card: {
    backgroundColor: '#FFF',
    borderColor: '#E2E8F0',
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 11,
    padding: 15,
  },
  name: {color: '#102A43', fontSize: 18, fontWeight: '900'},
  meta: {color: '#64748B', fontSize: 13, marginTop: 6},
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  stock: {color: '#475569', fontSize: 14, fontWeight: '700', marginTop: 8},
  amount: {color: '#166534', fontSize: 16, fontWeight: '900'},
  returnButton: {
    alignItems: 'center',
    borderColor: '#B45309',
    borderRadius: 11,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 13,
    minHeight: 50,
  },
  returnText: {color: '#B45309', fontSize: 16, fontWeight: '900'},
  empty: {color: '#64748B', fontSize: 16, marginTop: 60, textAlign: 'center'},
  actions: {flexDirection: 'row', gap: 10, marginTop: 20},
  cancel: {
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    flex: 1,
    justifyContent: 'center',
    minHeight: 54,
  },
  cancelText: {color: '#475569', fontSize: 16, fontWeight: '900'},
  confirm: {
    alignItems: 'center',
    backgroundColor: '#166534',
    borderRadius: 12,
    flex: 2,
    justifyContent: 'center',
    minHeight: 54,
  },
  confirmText: {color: '#FFF', fontSize: 16, fontWeight: '900'},
  historyTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  historyCopy: {flex: 1},
  statusChip: {
    backgroundColor: '#ECFDF5',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusText: {color: '#15803D', fontSize: 11, fontWeight: '800'},
  reasonText: {color: '#64748B', fontSize: 13, marginTop: 6, fontStyle: 'italic'},
  modalTitle: {color: '#102A43', fontSize: 24, fontWeight: '900'},
  modalSub: {color: '#166534', fontSize: 15, fontWeight: '700', marginTop: 5},
  label: {color: '#334155', fontSize: 14, fontWeight: '800', marginBottom: 6, marginTop: 14},
  input: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderRadius: 11,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 12,
  },
  note: {minHeight: 74, paddingTop: 11, textAlignVertical: 'top'},
  wrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  chip: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chipActive: {backgroundColor: '#ECFDF5', borderColor: '#166534'},
  chipText: {color: '#64748B', fontSize: 12, fontWeight: '800', textTransform: 'capitalize'},
  chipTextActive: {color: '#166534'},
});
