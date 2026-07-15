import React, {useCallback, useState} from 'react';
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
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import {queryDocuments} from '../firebase/firestoreRest';
import type {RootStackParamList} from '../navigation/types';
import {returnService} from '../services/returnService';
import {useStore} from '../store/useStore';
import type {MedicineBatch, ReturnRecord, ReturnStatus} from '../types';
import {formatRupees} from '../utils/helpers';

type Props = NativeStackScreenProps<RootStackParamList, 'SupplierReturns'>;
type Workspace = 'new' | 'history';
const STATUSES: ReturnStatus[] = ['draft', 'sent', 'accepted', 'rejected', 'settled'];

export function SupplierReturnsScreen({navigation}: Props): React.JSX.Element {
  const settings = useStore(state => state.shopSettings);
  const [workspace, setWorkspace] = useState<Workspace>('new');
  const [items, setItems] = useState<MedicineBatch[]>([]);
  const [history, setHistory] = useState<ReturnRecord[]>([]);
  const [selected, setSelected] = useState<MedicineBatch | null>(null);
  const [updating, setUpdating] = useState<ReturnRecord | null>(null);
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('Short expiry');
  const [credit, setCredit] = useState('');
  const [reference, setReference] = useState('');
  const [status, setStatus] = useState<ReturnStatus>('draft');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, returns] = await Promise.all([
        queryDocuments<Omit<MedicineBatch, 'id'>>('batches', {
          allDescendants: true,
          limit: 1000,
        }),
        returnService.getReturns('supplier'),
      ]);
      setItems(
        docs
          .map(doc => ({id: doc.id, ...doc.data}))
          .filter(item => (item.availableBaseUnits ?? 0) > 0),
      );
      setHistory(returns);
    } catch (error) {
      Alert.alert(
        'Could not load supplier returns',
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
    setReason('Short expiry');
    setCredit(String(Math.round((item.rate || 0) * 100) / 100));
    setReference('');
  };

  const openUpdate = (item: ReturnRecord) => {
    setUpdating(item);
    setStatus(item.status);
    setCredit(String(item.settledAmount || item.expectedCredit || 0));
    setReference(item.creditNoteReference ?? '');
  };

  const save = async () => {
    if (!selected || saving) {
      return;
    }
    setSaving(true);
    try {
      const result = await returnService.createSupplierReturn({
        medicineId: selected.medicineId,
        batchId: selected.id,
        quantityBaseUnits: Number(quantity),
        reason,
        expectedCredit: Number(credit) || 0,
        creditNoteReference: reference,
        operatorName: settings.defaultCollectorName,
        status: 'draft',
      });
      setSelected(null);
      await load();
      Alert.alert(
        'Return draft saved',
        'Stock was removed from sale and the supplier return was audited.',
        [
          {text: 'Done'},
          {
            text: 'Share Note',
            onPress: () =>
              Share.share({
                message: `SUPPLIER RETURN\n${result.distributorName}\n${result.medicineName}\nBatch: ${result.batchNo}\nQuantity: ${result.quantityBaseUnits} loose\nExpected credit: ${formatRupees(result.expectedCredit)}\nReason: ${result.reason}`,
              }),
          },
        ],
      );
    } catch (error) {
      Alert.alert(
        'Return not saved',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const update = async () => {
    if (!updating || saving) {
      return;
    }
    setSaving(true);
    try {
      await returnService.updateSupplierReturnStatus({
        returnId: updating.id,
        status,
        settledAmount: status === 'settled' ? Number(credit) || 0 : undefined,
        creditNoteReference: reference,
      });
      setUpdating(null);
      await load();
      Alert.alert('Return updated', `Status changed to ${status.replace(/-/g, ' ')}.`);
    } catch (error) {
      Alert.alert(
        'Return not updated',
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
          <Text style={styles.title}>Supplier Returns</Text>
          <Text style={styles.subtitle}>Return stock and track credits</Text>
        </View>
      </View>
      <View style={styles.tabs}>
        {(['new', 'history'] as Workspace[]).map(value => (
          <Pressable
            key={value}
            onPress={() => setWorkspace(value)}
            style={[styles.tab, workspace === value && styles.tabActive]}>
            <Text style={[styles.tabText, workspace === value && styles.tabTextActive]}>
              {value === 'new' ? 'New Return' : `History (${history.length})`}
            </Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator color="#166534" size="large" style={styles.loader} />
      ) : workspace === 'new' ? (
        <FlatList
          contentContainerStyle={styles.list}
          data={items}
          keyExtractor={item => `${item.medicineId}-${item.id}`}
          ListEmptyComponent={<Text style={styles.empty}>No batch stock is available.</Text>}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => (
            <View style={styles.card}>
              <Text style={styles.name}>{item.medicineName}</Text>
              <Text style={styles.meta}>
                {item.distributorName || 'Supplier not set'} · Batch {item.batchNo}
              </Text>
              <Text style={styles.stock}>
                {item.availableBaseUnits} loose · Exp {item.expiryDate || 'not set'}
              </Text>
              <Pressable onPress={() => open(item)} style={styles.returnButton}>
                <Text style={styles.returnText}>Return to Supplier</Text>
              </Pressable>
            </View>
          )}
        />
      ) : (
        <FlatList
          contentContainerStyle={styles.list}
          data={history}
          keyExtractor={item => item.id}
          ListEmptyComponent={<Text style={styles.empty}>No supplier returns recorded.</Text>}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => (
            <View style={styles.card}>
              <View style={styles.historyTop}>
                <View style={styles.historyCopy}>
                  <Text style={styles.name}>{item.medicineName}</Text>
                  <Text style={styles.meta}>{item.distributorName || 'Supplier not set'}</Text>
                </View>
                <View style={styles.statusChip}>
                  <Text style={styles.statusText}>{item.status}</Text>
                </View>
              </View>
              <Text style={styles.stock}>
                Batch {item.batchNo || 'not set'} · {item.quantityBaseUnits} loose
              </Text>
              <Text style={styles.creditText}>
                Expected {formatRupees(item.expectedCredit)} · Settled {formatRupees(item.settledAmount)}
              </Text>
              {!!item.creditNoteReference && (
                <Text style={styles.reference}>Ref: {item.creditNoteReference}</Text>
              )}
              <Pressable onPress={() => openUpdate(item)} style={styles.returnButton}>
                <Text style={styles.returnText}>Update Status / Credit</Text>
              </Pressable>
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
            <Text style={styles.modalTitle}>Supplier Return</Text>
            <Text style={styles.modalSub}>
              {selected?.medicineName} · {selected?.batchNo}
            </Text>
            <Text style={styles.label}>Loose units *</Text>
            <TextInput keyboardType="number-pad" onChangeText={setQuantity} style={styles.input} value={quantity} />
            <Text style={styles.label}>Reason *</Text>
            <TextInput onChangeText={setReason} style={styles.input} value={reason} />
            <Text style={styles.label}>Expected credit ₹</Text>
            <TextInput keyboardType="decimal-pad" onChangeText={setCredit} style={styles.input} value={credit} />
            <Text style={styles.label}>Credit note / reference</Text>
            <TextInput onChangeText={setReference} placeholder="Optional" placeholderTextColor="#94A3B8" style={styles.input} value={reference} />
            <View style={styles.actions}>
              <Pressable onPress={() => setSelected(null)} style={styles.cancel}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable disabled={saving} onPress={save} style={styles.confirm}>
                {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.confirmText}>Save Return Draft</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="slide"
        transparent
        visible={updating !== null}
        onRequestClose={() => setUpdating(null)}>
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Update Supplier Return</Text>
            <Text style={styles.modalSub}>{updating?.medicineName}</Text>
            <Text style={styles.label}>Status *</Text>
            <View style={styles.chips}>
              {STATUSES.map(value => (
                <Pressable
                  key={value}
                  onPress={() => setStatus(value)}
                  style={[styles.chip, status === value && styles.chipActive]}>
                  <Text style={[styles.chipText, status === value && styles.chipTextActive]}>
                    {value}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Final settled amount ₹</Text>
            <TextInput keyboardType="decimal-pad" onChangeText={setCredit} style={styles.input} value={credit} />
            <Text style={styles.label}>Credit note / reference</Text>
            <TextInput onChangeText={setReference} placeholder="Optional" placeholderTextColor="#94A3B8" style={styles.input} value={reference} />
            <View style={styles.actions}>
              <Pressable onPress={() => setUpdating(null)} style={styles.cancel}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable disabled={saving} onPress={update} style={styles.confirm}>
                {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.confirmText}>Save Update</Text>}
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
  card: {backgroundColor: '#FFF', borderColor: '#E2E8F0', borderRadius: 16, borderWidth: 1, marginBottom: 11, padding: 15},
  name: {color: '#102A43', fontSize: 18, fontWeight: '900'},
  meta: {color: '#166534', fontSize: 14, fontWeight: '800', marginTop: 6},
  stock: {color: '#475569', fontSize: 14, marginTop: 6},
  creditText: {color: '#102A43', fontSize: 14, fontWeight: '800', marginTop: 8},
  reference: {color: '#64748B', fontSize: 13, marginTop: 5},
  historyTop: {alignItems: 'center', flexDirection: 'row', gap: 8},
  historyCopy: {flex: 1},
  statusChip: {backgroundColor: '#ECFDF5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7},
  statusText: {color: '#166534', fontSize: 12, fontWeight: '900', textTransform: 'capitalize'},
  returnButton: {alignItems: 'center', borderColor: '#B45309', borderRadius: 11, borderWidth: 1, justifyContent: 'center', marginTop: 13, minHeight: 50},
  returnText: {color: '#B45309', fontSize: 16, fontWeight: '900'},
  empty: {color: '#64748B', fontSize: 16, marginTop: 60, textAlign: 'center'},
  overlay: {backgroundColor: 'rgba(15,23,42,.55)', flex: 1, justifyContent: 'flex-end'},
  modal: {backgroundColor: '#FFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 30},
  modalTitle: {color: '#102A43', fontSize: 24, fontWeight: '900'},
  modalSub: {color: '#166534', fontSize: 15, fontWeight: '700', marginTop: 5},
  label: {color: '#334155', fontSize: 14, fontWeight: '800', marginBottom: 6, marginTop: 14},
  input: {backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 11, borderWidth: 1, color: '#102A43', fontSize: 16, minHeight: 50, paddingHorizontal: 12},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  chip: {backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10},
  chipActive: {backgroundColor: '#ECFDF5', borderColor: '#166534'},
  chipText: {color: '#64748B', fontSize: 13, fontWeight: '800', textTransform: 'capitalize'},
  chipTextActive: {color: '#166534'},
  actions: {flexDirection: 'row', gap: 10, marginTop: 20},
  cancel: {alignItems: 'center', backgroundColor: '#F1F5F9', borderRadius: 12, flex: 1, justifyContent: 'center', minHeight: 54},
  cancelText: {color: '#475569', fontSize: 16, fontWeight: '900'},
  confirm: {alignItems: 'center', backgroundColor: '#B45309', borderRadius: 12, flex: 2, justifyContent: 'center', minHeight: 54},
  confirmText: {color: '#FFF', fontSize: 16, fontWeight: '900'},
});
