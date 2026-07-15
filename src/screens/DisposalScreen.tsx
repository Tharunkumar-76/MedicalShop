import React, {useCallback, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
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
import {disposalService} from '../services/disposalService';
import {useStore} from '../store/useStore';
import type {DisposalMethod, DisposalRecord, MedicineBatch} from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'Disposal'>;
type Workspace = 'pending' | 'history';
const METHODS: DisposalMethod[] = [
  'supplier-return',
  'destroyed',
  'authorized-collector',
  'damaged',
  'recalled',
  'stock-correction',
];

export function DisposalScreen({navigation}: Props): React.JSX.Element {
  const settings = useStore(state => state.shopSettings);
  const [workspace, setWorkspace] = useState<Workspace>('pending');
  const [items, setItems] = useState<MedicineBatch[]>([]);
  const [history, setHistory] = useState<DisposalRecord[]>([]);
  const [selected, setSelected] = useState<MedicineBatch | null>(null);
  const [reversing, setReversing] = useState<DisposalRecord | null>(null);
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('Expired stock');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<DisposalMethod>('authorized-collector');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pending, records] = await Promise.all([
        disposalService.getExpiredBatches(),
        disposalService.getDisposals(),
      ]);
      setItems(pending);
      setHistory(records);
    } catch (error) {
      Alert.alert(
        'Could not load disposal stock',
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

  const open = (item: MedicineBatch) => {
    setSelected(item);
    setQuantity(String(item.availableBaseUnits));
    setReason('Expired stock');
    setNote('');
    setMethod('authorized-collector');
  };

  const save = async () => {
    if (!selected || saving) {
      return;
    }
    setSaving(true);
    try {
      await disposalService.disposeBatchStock({
        medicineId: selected.medicineId,
        batchId: selected.id,
        quantityBaseUnits: Number(quantity),
        reason,
        method,
        note,
        operatorName: settings.defaultCollectorName,
      });
      setSelected(null);
      await load();
      Alert.alert('Disposal recorded', 'Stock was removed and added to audit history.');
    } catch (error) {
      Alert.alert(
        'Disposal not saved',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const reverse = async () => {
    if (!reversing || saving) {
      return;
    }
    setSaving(true);
    try {
      await disposalService.reverseDisposal({
        disposalId: reversing.id,
        reason,
        operatorName: settings.defaultCollectorName,
      });
      setReversing(null);
      await load();
      Alert.alert('Correction recorded', 'A linked reversal was added to audit history.');
    } catch (error) {
      Alert.alert(
        'Correction not saved',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={navigation.goBack} style={styles.back}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <View>
          <Text style={styles.title}>Expired & Damaged</Text>
          <Text style={styles.subtitle}>Dispose stock with permanent history</Text>
        </View>
      </View>
      <View style={styles.tabs}>
        {(['pending', 'history'] as Workspace[]).map(value => (
          <Pressable
            key={value}
            onPress={() => setWorkspace(value)}
            style={[styles.tab, workspace === value && styles.tabActive]}>
            <Text style={[styles.tabText, workspace === value && styles.tabTextActive]}>
              {value === 'pending' ? `Pending (${items.length})` : `History (${history.length})`}
            </Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator color="#166534" size="large" style={styles.loader} />
      ) : workspace === 'pending' ? (
        <FlatList
          contentContainerStyle={styles.list}
          data={items}
          keyExtractor={item => item.id}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No expired stock pending</Text>
              <Text style={styles.emptyText}>Expired batches with stock appear here.</Text>
            </View>
          }
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => (
            <View style={styles.card}>
              <Text style={styles.name}>{item.medicineName}</Text>
              <Text style={styles.meta}>Batch {item.batchNo} · Exp {item.expiryDate}</Text>
              <Text style={styles.stock}>{item.availableBaseUnits} loose unit(s) pending</Text>
              <Pressable onPress={() => open(item)} style={styles.disposeButton}>
                <Text style={styles.disposeText}>Record Disposal</Text>
              </Pressable>
            </View>
          )}
        />
      ) : (
        <FlatList
          contentContainerStyle={styles.list}
          data={history}
          keyExtractor={item => item.id}
          ListEmptyComponent={<Text style={styles.emptyText}>No disposal records yet.</Text>}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => (
            <View style={[styles.card, item.reversedAt && styles.reversedCard]}>
              <View style={styles.historyTop}>
                <View style={styles.historyCopy}>
                  <Text style={styles.name}>{item.medicineName}</Text>
                  <Text style={styles.meta}>Batch {item.batchNo} · {item.method.replace(/-/g, ' ')}</Text>
                </View>
                <View style={[styles.statusChip, item.reversedAt && styles.reversedChip]}>
                  <Text style={[styles.statusText, item.reversedAt && styles.reversedText]}>
                    {item.reversedAt ? 'reversed' : 'completed'}
                  </Text>
                </View>
              </View>
              <Text style={styles.stock}>{item.quantityBaseUnits} loose · {item.reason}</Text>
              <Text style={styles.operator}>Recorded by {item.operatorName}</Text>
              {!!item.reversalReason && (
                <Text style={styles.reversalReason}>Correction: {item.reversalReason}</Text>
              )}
              {!item.reversedAt && (
                <Pressable
                  onPress={() => {
                    setReason('Incorrect disposal entry');
                    setReversing(item);
                  }}
                  style={styles.correctionButton}>
                  <Text style={styles.correctionText}>Create Correction / Reversal</Text>
                </Pressable>
              )}
            </View>
          )}
        />
      )}

      <Modal
        animationType="slide"
        transparent
        visible={selected !== null}
        onRequestClose={() => setSelected(null)}>
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Dispose Stock</Text>
            <Text style={styles.modalSub}>{selected?.medicineName} · {selected?.batchNo}</Text>
            <Text style={styles.label}>Loose units *</Text>
            <TextInput keyboardType="number-pad" onChangeText={setQuantity} style={styles.input} value={quantity} />
            <Text style={styles.label}>Method *</Text>
            <View style={styles.wrap}>
              {METHODS.map(value => (
                <Pressable key={value} onPress={() => setMethod(value)} style={[styles.chip, method === value && styles.chipActive]}>
                  <Text style={[styles.chipText, method === value && styles.chipTextActive]}>{value.replace(/-/g, ' ')}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Reason *</Text>
            <TextInput onChangeText={setReason} style={styles.input} value={reason} />
            <Text style={styles.label}>Note</Text>
            <TextInput multiline onChangeText={setNote} placeholder="Collector reference or handling note" placeholderTextColor="#94A3B8" style={[styles.input, styles.note]} value={note} />
            <View style={styles.actions}>
              <Pressable onPress={() => setSelected(null)} style={styles.cancel}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable disabled={saving} onPress={save} style={styles.confirm}>
                {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.confirmText}>Confirm Disposal</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="slide"
        transparent
        visible={reversing !== null}
        onRequestClose={() => setReversing(null)}>
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Correct Disposal</Text>
            <Text style={styles.modalSub}>{reversing?.medicineName} · {reversing?.batchNo}</Text>
            <Text style={styles.warning}>
              The original record stays permanent. This creates a linked reversal and restores the quantity.
            </Text>
            <Text style={styles.label}>Correction reason *</Text>
            <TextInput onChangeText={setReason} style={styles.input} value={reason} />
            <View style={styles.actions}>
              <Pressable onPress={() => setReversing(null)} style={styles.cancel}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable disabled={saving} onPress={reverse} style={styles.confirm}>
                {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.confirmText}>Create Reversal</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  loader: {marginTop: 60},
  list: {padding: 14, paddingBottom: 40},
  card: {backgroundColor: '#FFF', borderColor: '#FCA5A5', borderRadius: 16, borderWidth: 1, marginBottom: 11, padding: 15},
  reversedCard: {borderColor: '#CBD5E1'},
  name: {color: '#102A43', fontSize: 18, fontWeight: '900'},
  meta: {color: '#B91C1C', fontSize: 14, fontWeight: '800', marginTop: 6, textTransform: 'capitalize'},
  stock: {color: '#475569', fontSize: 15, marginTop: 7},
  operator: {color: '#64748B', fontSize: 12, marginTop: 5},
  reversalReason: {color: '#475569', fontSize: 13, fontWeight: '700', marginTop: 7},
  historyTop: {alignItems: 'center', flexDirection: 'row', gap: 8},
  historyCopy: {flex: 1},
  statusChip: {backgroundColor: '#DCFCE7', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7},
  statusText: {color: '#166534', fontSize: 11, fontWeight: '900', textTransform: 'capitalize'},
  reversedChip: {backgroundColor: '#F1F5F9'},
  reversedText: {color: '#64748B'},
  disposeButton: {alignItems: 'center', backgroundColor: '#991B1B', borderRadius: 11, justifyContent: 'center', marginTop: 13, minHeight: 50},
  disposeText: {color: '#FFF', fontSize: 16, fontWeight: '900'},
  correctionButton: {alignItems: 'center', borderColor: '#64748B', borderRadius: 11, borderWidth: 1, justifyContent: 'center', marginTop: 13, minHeight: 48},
  correctionText: {color: '#475569', fontSize: 14, fontWeight: '900'},
  emptyCard: {alignItems: 'center', marginTop: 70},
  emptyTitle: {color: '#166534', fontSize: 20, fontWeight: '900'},
  emptyText: {color: '#64748B', fontSize: 15, marginTop: 7, textAlign: 'center'},
  overlay: {backgroundColor: 'rgba(15,23,42,.55)', flex: 1, justifyContent: 'flex-end'},
  modal: {backgroundColor: '#FFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 30},
  modalTitle: {color: '#102A43', fontSize: 24, fontWeight: '900'},
  modalSub: {color: '#B91C1C', fontSize: 15, fontWeight: '700', marginTop: 5},
  warning: {backgroundColor: '#FFF7ED', borderRadius: 12, color: '#9A3412', fontSize: 14, lineHeight: 20, marginTop: 14, padding: 12},
  label: {color: '#334155', fontSize: 14, fontWeight: '800', marginBottom: 6, marginTop: 14},
  input: {backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 11, borderWidth: 1, color: '#102A43', fontSize: 16, minHeight: 50, paddingHorizontal: 12},
  note: {minHeight: 70, paddingTop: 11, textAlignVertical: 'top'},
  wrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  chip: {backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 999, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9},
  chipActive: {backgroundColor: '#FEE2E2', borderColor: '#B91C1C'},
  chipText: {color: '#64748B', fontSize: 12, fontWeight: '800', textTransform: 'capitalize'},
  chipTextActive: {color: '#991B1B'},
  actions: {flexDirection: 'row', gap: 10, marginTop: 20},
  cancel: {alignItems: 'center', backgroundColor: '#F1F5F9', borderRadius: 12, flex: 1, justifyContent: 'center', minHeight: 54},
  cancelText: {color: '#475569', fontSize: 16, fontWeight: '900'},
  confirm: {alignItems: 'center', backgroundColor: '#991B1B', borderRadius: 12, flex: 2, justifyContent: 'center', minHeight: 54},
  confirmText: {color: '#FFF', fontSize: 16, fontWeight: '900'},
});
