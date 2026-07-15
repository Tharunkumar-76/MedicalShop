import React, {useCallback, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {KeyboardAwareBottomSheet} from '../components/KeyboardAwareBottomSheet';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import type {RootStackParamList} from '../navigation/types';
import {customerService} from '../services/customerService';
import type {LegacyKhathaGroup} from '../services/customerService';
import {useStore} from '../store/useStore';
import type {AppTimestamp, Customer, KhathaTransaction, PaymentMethod} from '../types';
import {formatRupees} from '../utils/helpers';

type Props = NativeStackScreenProps<RootStackParamList, 'Khatha'>;

function timestampText(value: AppTimestamp): string {
  const date = value instanceof Date
    ? value
    : value && 'toDate' in value
      ? value.toDate()
      : null;
  return date
    ? date.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Pending sync';
}

export function KhathaScreen({navigation}: Props): React.JSX.Element {
  const settings = useStore(state => state.shopSettings);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [legacyGroups, setLegacyGroups] = useState<LegacyKhathaGroup[]>([]);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [history, setHistory] = useState<KhathaTransaction[]>([]);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isPaying, setIsPaying] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const [legacyToAttach, setLegacyToAttach] = useState<LegacyKhathaGroup | null>(null);
  const [legacyPhone, setLegacyPhone] = useState('');

  const loadCustomers = useCallback(async () => {
    setIsLoading(true);
    try {
      const [nextCustomers, legacy] = await Promise.all([
        customerService.getCustomers(),
        customerService.getLegacyKhathaGroups(),
      ]);
      setCustomers(nextCustomers);
      setLegacyGroups(legacy);
    } catch (error) {
      Alert.alert('Khatha unavailable', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    loadCustomers().catch(() => undefined);
  }, [loadCustomers]));

  const visibleCustomers = useMemo(() => {
    const clean = query.trim().toLowerCase();
    return clean
      ? customers.filter(customer =>
          customer.name.toLowerCase().includes(clean) || customer.phone.includes(clean),
        )
      : customers;
  }, [customers, query]);

  const totalDue =
    customers.reduce((sum, customer) => sum + customer.currentBalance, 0) +
    legacyGroups.reduce((sum, group) => sum + group.totalDue, 0);

  const attachLegacy = async () => {
    if (!legacyToAttach) {
      return;
    }
    setIsPaying(true);
    try {
      await customerService.attachLegacyDues({
        customerName: legacyToAttach.customerName,
        phone: legacyPhone,
        collectorName: settings.defaultCollectorName,
      });
      setLegacyToAttach(null);
      setLegacyPhone('');
      await loadCustomers();
      Alert.alert('Customer verified', 'Old dues are now linked to the customer phone.');
    } catch (error) {
      Alert.alert('Could not attach dues', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setIsPaying(false);
    }
  };

  const openCustomer = async (customer: Customer) => {
    setSelected(customer);
    setHistory([]);
    try {
      setHistory(await customerService.getKhathaHistory(customer.id));
    } catch (error) {
      Alert.alert('History unavailable', error instanceof Error ? error.message : 'Try again.');
    }
  };

  const openPayment = () => {
    if (!selected) {
      return;
    }
    setAmount(String(selected.currentBalance));
    setMethod('cash');
    setNote('');
    setReference('');
    setShowPayment(true);
  };

  const receivePayment = async () => {
    if (!selected || isPaying) {
      return;
    }
    const payment = Number(amount);
    setIsPaying(true);
    try {
      const transaction = await customerService.receivePayment({
        customerId: selected.id,
        amount: payment,
        paymentMethod: method,
        note,
        reference,
        collectorName: settings.defaultCollectorName,
      });
      const receipt = `${settings.businessName}\nKHATHA PAYMENT RECEIPT\nCustomer: ${selected.name}\nPhone: ${selected.phone}\nReceived: ${formatRupees(payment)}\nMethod: ${method.toUpperCase()}\nBalance: ${formatRupees(transaction.balanceAfter)}\nReference: ${reference || '-'}\nCollected by: ${settings.defaultCollectorName}`;
      setShowPayment(false);
      const refreshed = {...selected, currentBalance: transaction.balanceAfter};
      setSelected(refreshed);
      setHistory(current => [transaction, ...current]);
      await loadCustomers();
      Alert.alert('Payment recorded', `${formatRupees(payment)} received.`, [
        {text: 'Done'},
        {text: 'Share Receipt', onPress: () => Share.share({message: receipt})},
      ]);
    } catch (error) {
      Alert.alert('Payment not recorded', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setIsPaying(false);
    }
  };

  if (selected) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => setSelected(null)} style={styles.backButton}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>{selected.name}</Text>
            <Text style={styles.subtitle}>{selected.phone}</Text>
          </View>
        </View>
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Current Khatha Balance</Text>
          <Text style={styles.balanceValue}>{formatRupees(selected.currentBalance)}</Text>
          <Pressable
            accessibilityRole="button"
            disabled={selected.currentBalance <= 0}
            onPress={openPayment}
            style={[styles.primaryButton, selected.currentBalance <= 0 && styles.disabled]}>
            <Text style={styles.primaryButtonText}>Receive Payment</Text>
          </Pressable>
        </View>
        <Text style={styles.sectionTitle}>Complete history</Text>
        <FlatList
          contentContainerStyle={styles.list}
          data={history}
          keyExtractor={item => item.id}
          ListEmptyComponent={<Text style={styles.emptyText}>No ledger entries yet.</Text>}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => (
            <View style={styles.historyCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.historyType}>
                  {item.type === 'credit-sale' ? 'Credit Sale' : item.type === 'repayment' ? 'Payment Received' : item.type}
                </Text>
                <Text style={[styles.historyAmount, item.amount < 0 && styles.creditAmount]}>
                  {item.amount > 0 ? '+' : '−'}{formatRupees(Math.abs(item.amount))}
                </Text>
              </View>
              <Text style={styles.historyMeta}>{timestampText(item.occurredAt)}</Text>
              {item.note ? <Text style={styles.historyNote}>{item.note}</Text> : null}
              <Text style={styles.historyBalance}>Balance after: {formatRupees(item.balanceAfter)}</Text>
            </View>
          )}
        />

        <KeyboardAwareBottomSheet
          visible={showPayment}
          onClose={() => setShowPayment(false)}
          disabled={isPaying}
          footer={
            <View style={styles.modalActions}>
              <Pressable disabled={isPaying} onPress={() => setShowPayment(false)} style={styles.secondaryButton}>
                <Text style={styles.secondaryText}>Cancel</Text>
              </Pressable>
              <Pressable disabled={isPaying} onPress={receivePayment} style={styles.primaryModalButton}>
                {isPaying ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Confirm Payment</Text>}
              </Pressable>
            </View>
          }
        >
          <Text style={styles.modalTitle}>Receive Payment</Text>
          <Text style={styles.modalSubtitle}>Due: {formatRupees(selected.currentBalance)}</Text>
          <Text style={styles.label}>Amount</Text>
          <TextInput keyboardType="decimal-pad" onChangeText={setAmount} style={styles.input} value={amount} />
          <Text style={styles.label}>Method</Text>
          <View style={styles.methodRow}>
            {(['cash', 'upi', 'other'] as PaymentMethod[]).map(value => (
              <Pressable key={value} onPress={() => setMethod(value)} style={[styles.methodChip, method === value && styles.methodChipActive]}>
                <Text style={[styles.methodText, method === value && styles.methodTextActive]}>{value.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Reference (optional)</Text>
          <TextInput onChangeText={setReference} placeholder="UPI reference or receipt number" placeholderTextColor="#94A3B8" style={styles.input} value={reference} />
          <Text style={styles.label}>Note (optional)</Text>
          <TextInput multiline onChangeText={setNote} placeholder="Payment note" placeholderTextColor="#94A3B8" style={[styles.input, styles.noteInput]} value={note} />
        </KeyboardAwareBottomSheet>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={navigation.goBack} style={styles.backButton}><Text style={styles.backText}>Back</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.title}>Khatha Book</Text><Text style={styles.subtitle}>Customers, dues and repayments</Text></View>
      </View>
      <View style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>Total to Collect</Text>
        <Text style={styles.summaryValue}>{formatRupees(totalDue)}</Text>
        <Text style={styles.summaryHint}>{customers.filter(item => item.currentBalance > 0).length + legacyGroups.length} customer(s) with balance</Text>
      </View>
      <TextInput onChangeText={setQuery} placeholder="Search name or phone" placeholderTextColor="#94A3B8" style={styles.search} value={query} />
      {isLoading ? <ActivityIndicator color="#166534" size="large" style={styles.loader} /> : (
        <FlatList
          contentContainerStyle={styles.list}
          data={visibleCustomers}
          keyExtractor={item => item.id}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          ListHeaderComponent={legacyGroups.length ? <View><Text style={styles.legacyTitle}>Old dues need a phone number</Text>{legacyGroups.map(group => <Pressable key={group.customerName.toLowerCase()} onPress={() => {setLegacyToAttach(group);setLegacyPhone('');}} style={styles.legacyCard}><View><Text style={styles.customerName}>{group.customerName}</Text><Text style={styles.customerPhone}>{group.saleIds.length} old bill item(s)</Text></View><View style={styles.customerRight}><Text style={styles.customerBalance}>{formatRupees(group.totalDue)}</Text><Text style={styles.viewText}>Add phone</Text></View></Pressable>)}</View> : null}
          ListEmptyComponent={!legacyGroups.length ? <Text style={styles.emptyText}>No Khatha customers yet.</Text> : null}
          renderItem={({item}) => (
            <Pressable accessibilityRole="button" onPress={() => openCustomer(item)} style={styles.customerCard}>
              <View><Text style={styles.customerName}>{item.name}</Text><Text style={styles.customerPhone}>{item.phone}</Text></View>
              <View style={styles.customerRight}><Text style={styles.customerBalance}>{formatRupees(item.currentBalance)}</Text><Text style={styles.viewText}>View history</Text></View>
            </Pressable>
          )}
        />
      )}
      <KeyboardAwareBottomSheet
        visible={legacyToAttach !== null}
        onClose={() => setLegacyToAttach(null)}
        disabled={isPaying}
        footer={
          <View style={styles.modalActions}>
            <Pressable onPress={() => setLegacyToAttach(null)} style={styles.secondaryButton}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable disabled={isPaying} onPress={attachLegacy} style={styles.primaryModalButton}>
              {isPaying ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Link Dues</Text>}
            </Pressable>
          </View>
        }
      >
        <Text style={styles.modalTitle}>Verify Old Customer</Text>
        <Text style={styles.modalSubtitle}>{legacyToAttach?.customerName} · {formatRupees(legacyToAttach?.totalDue ?? 0)}</Text>
        <Text style={styles.label}>10-digit phone number</Text>
        <TextInput keyboardType="phone-pad" maxLength={14} onChangeText={setLegacyPhone} placeholder="Customer mobile" placeholderTextColor="#94A3B8" style={styles.input} value={legacyPhone}/>
        <Text style={styles.historyNote}>This links existing name-only bills to one verified customer. It runs only once.</Text>
      </KeyboardAwareBottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {backgroundColor: '#F4F7F9', flex: 1},
  header: {alignItems: 'center', backgroundColor: '#FFFFFF', borderBottomColor: '#E2E8F0', borderBottomWidth: 1, flexDirection: 'row', minHeight: 72, paddingHorizontal: 14},
  backButton: {alignItems: 'center', backgroundColor: '#ECFDF5', borderRadius: 12, justifyContent: 'center', minHeight: 46, paddingHorizontal: 14},
  backText: {color: '#166534', fontSize: 16, fontWeight: '900'},
  headerCopy: {marginLeft: 12},
  title: {color: '#102A43', fontSize: 23, fontWeight: '900'},
  subtitle: {color: '#64748B', fontSize: 14, marginTop: 2},
  summaryCard: {backgroundColor: '#163A2D', borderRadius: 20, margin: 14, padding: 18},
  summaryLabel: {color: '#D1FAE5', fontSize: 15, fontWeight: '800'},
  summaryValue: {color: '#FFFFFF', fontSize: 31, fontWeight: '900', marginTop: 5},
  summaryHint: {color: '#A7F3D0', fontSize: 13, marginTop: 6},
  search: {backgroundColor: '#FFFFFF', borderColor: '#CBD5E1', borderRadius: 13, borderWidth: 1, color: '#102A43', fontSize: 17, marginHorizontal: 14, minHeight: 54, paddingHorizontal: 15},
  loader: {marginTop: 50},
  list: {padding: 14, paddingBottom: 40},
  customerCard: {alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: 16, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10, minHeight: 84, padding: 15},
  customerName: {color: '#102A43', fontSize: 18, fontWeight: '900'},
  customerPhone: {color: '#64748B', fontSize: 15, marginTop: 5},
  customerRight: {alignItems: 'flex-end'},
  customerBalance: {color: '#B91C1C', fontSize: 18, fontWeight: '900'},
  viewText: {color: '#166534', fontSize: 12, fontWeight: '800', marginTop: 5},
  balanceCard: {backgroundColor: '#FFFFFF', borderColor: '#D1FAE5', borderRadius: 20, borderWidth: 1, margin: 14, padding: 18},
  balanceLabel: {color: '#64748B', fontSize: 15, fontWeight: '800'},
  balanceValue: {color: '#B91C1C', fontSize: 31, fontWeight: '900', marginTop: 5},
  primaryButton: {alignItems: 'center', backgroundColor: '#166534', borderRadius: 13, justifyContent: 'center', marginTop: 16, minHeight: 54},
  primaryButtonText: {color: '#FFFFFF', fontSize: 17, fontWeight: '900'},
  disabled: {opacity: 0.45},
  sectionTitle: {color: '#102A43', fontSize: 19, fontWeight: '900', marginHorizontal: 16, marginTop: 4},
  historyCard: {backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: 15, borderWidth: 1, marginBottom: 10, padding: 14},
  rowBetween: {alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between'},
  historyType: {color: '#102A43', fontSize: 16, fontWeight: '900', textTransform: 'capitalize'},
  historyAmount: {color: '#B91C1C', fontSize: 17, fontWeight: '900'},
  creditAmount: {color: '#15803D'},
  historyMeta: {color: '#64748B', fontSize: 13, marginTop: 6},
  historyNote: {color: '#334155', fontSize: 14, marginTop: 7},
  historyBalance: {color: '#475569', fontSize: 13, fontWeight: '700', marginTop: 8},
  emptyText: {color: '#64748B', fontSize: 16, marginTop: 40, textAlign: 'center'},
  legacyTitle: {color: '#92400E', fontSize: 15, fontWeight: '900', marginBottom: 8},
  legacyCard: {alignItems: 'center', backgroundColor: '#FFFBEB', borderColor: '#FCD34D', borderRadius: 15, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10, minHeight: 80, padding: 14},
  modalOverlay: {backgroundColor: 'rgba(15,23,42,0.55)', flex: 1, justifyContent: 'flex-end'},
  modalCard: {backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 30},
  modalTitle: {color: '#102A43', fontSize: 24, fontWeight: '900'},
  modalSubtitle: {color: '#B91C1C', fontSize: 17, fontWeight: '800', marginTop: 5},
  label: {color: '#334155', fontSize: 15, fontWeight: '800', marginBottom: 6, marginTop: 15},
  input: {backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 12, borderWidth: 1, color: '#102A43', fontSize: 17, minHeight: 52, paddingHorizontal: 13},
  noteInput: {minHeight: 72, paddingTop: 12, textAlignVertical: 'top'},
  methodRow: {flexDirection: 'row', gap: 8},
  methodChip: {alignItems: 'center', backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 11, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 48},
  methodChipActive: {backgroundColor: '#DCFCE7', borderColor: '#166534'},
  methodText: {color: '#64748B', fontSize: 14, fontWeight: '800'},
  methodTextActive: {color: '#166534'},
  modalActions: {flexDirection: 'row', gap: 10, marginTop: 20},
  secondaryButton: {alignItems: 'center', backgroundColor: '#F1F5F9', borderRadius: 12, flex: 1, justifyContent: 'center', minHeight: 54},
  secondaryText: {color: '#475569', fontSize: 16, fontWeight: '900'},
  primaryModalButton: {alignItems: 'center', backgroundColor: '#166534', borderRadius: 12, flex: 2, justifyContent: 'center', minHeight: 54},
});
