import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import type {Medicine} from '../types';
import {
  baseUnitsToStockBreakdown,
  formatRupees,
  formatStockDisplay,
  normalizeDateInput,
  stockBreakdownToBaseUnits,
} from '../utils/helpers';

interface ReorderBottomSheetProps {
  medicine: Medicine | null;
  onClose: () => void;
  onConfirm: (input: {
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
  }) => Promise<void>;
}

export function ReorderBottomSheet({
  medicine,
  onClose,
  onConfirm,
}: ReorderBottomSheetProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const [quantity, setQuantity] = useState('1');
  const [freeQuantity, setFreeQuantity] = useState('0');
  const [extraStrips, setExtraStrips] = useState('0');
  const [looseQuantity, setLooseQuantity] = useState('0');
  const [distributorName, setDistributorName] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [mrp, setMrp] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const applySuggestedOrder = (target: Medicine) => {
    const unitsPerStrip = Math.max(1, target.units_per_strip ?? 1);
    const stripsPerBox = Math.max(1, target.strips_per_box ?? 1);
    const suggested = baseUnitsToStockBreakdown(
      target.preferredReorderBaseUnits ?? stripsPerBox * unitsPerStrip,
      unitsPerStrip,
      stripsPerBox,
    );
    setQuantity(String(suggested.boxes || 1));
    setFreeQuantity('0');
    setExtraStrips(String(suggested.strips));
    setLooseQuantity(String(suggested.loose));
    setDistributorName(target.preferredSupplierName ?? '');
    setBatchNo(target.batch_no ?? '');
    setExpiryDate(target.expiry_date ?? '');
    setPurchaseRate(String(target.purchase_price ?? 0));
    setMrp(String(target.mrp ?? 0));
  };

  useEffect(() => {
    if (medicine) {
      applySuggestedOrder(medicine);
      setInvoiceNumber('');
      setNotes('');
      setIsSaving(false);
    }
    // The selected medicine is the only trigger. This setup intentionally
    // does not reset the form while the user is typing.
  }, [medicine]);

  const stockToAdd = medicine
    ? stockBreakdownToBaseUnits(
        {
          boxes: (Number(quantity) || 0) + (Number(freeQuantity) || 0),
          strips: Number(extraStrips) || 0,
          loose: Number(looseQuantity) || 0,
        },
        medicine.units_per_strip ?? 1,
        medicine.strips_per_box ?? 1,
      )
    : 0;
  const purchaseTotal = (Number(quantity) || 0) * (Number(purchaseRate) || 0);

  const save = async () => {
    const parsedQuantity = Number(quantity);
    const parsedFreeQuantity = Number(freeQuantity);
    const parsedExtraStrips = Number(extraStrips);
    const parsedLooseQuantity = Number(looseQuantity);
    const parsedPurchaseRate = Number(purchaseRate);
    const parsedMrp = Number(mrp);
    const cleanExpiry = normalizeDateInput(expiryDate);

    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity <= 0 ||
      !Number.isInteger(parsedFreeQuantity) ||
      parsedFreeQuantity < 0 ||
      !Number.isInteger(parsedExtraStrips) ||
      parsedExtraStrips < 0 ||
      !Number.isInteger(parsedLooseQuantity) ||
      parsedLooseQuantity < 0 ||
      !distributorName.trim() ||
      !Number.isFinite(parsedPurchaseRate) ||
      parsedPurchaseRate < 0 ||
      !Number.isFinite(parsedMrp) ||
      parsedMrp < 0
    ) {
      Alert.alert(
        'Check purchase',
        'Enter distributor, positive quantity, valid free quantity, purchase rate and MRP.',
      );
      return;
    }

    setIsSaving(true);

    try {
      await onConfirm({
        distributorName: distributorName.trim(),
        quantity: parsedQuantity,
        freeQuantity: parsedFreeQuantity,
        extraStrips: parsedExtraStrips,
        looseQuantity: parsedLooseQuantity,
        batchNo: batchNo.trim(),
        expiryDate: cleanExpiry,
        purchaseRate: parsedPurchaseRate,
        mrp: parsedMrp,
        invoiceNumber: invoiceNumber.trim(),
        notes: notes.trim(),
      });
      onClose();
    } catch (error) {
      Alert.alert(
        'Purchase not saved',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={() => !isSaving && onClose()}
      statusBarTranslucent
      transparent
      visible={medicine !== null}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}>
        <Pressable
          disabled={isSaving}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.sheet, {paddingBottom: Math.max(20, insets.bottom)}]}>
          <View style={styles.handle} />
          <Text style={styles.title}>Replenish stock</Text>
          <Text style={styles.name}>{medicine?.name ?? ''}</Text>
          <Text style={styles.stock}>
            Current stock:{' '}
            {medicine
              ? formatStockDisplay(
                  (medicine.currentStockBaseUnits ?? 0) ,
                  medicine.units_per_strip ?? 1,
                  medicine.strips_per_box ?? 1,
                )
              : '0 loose'}
          </Text>

          {medicine ? (
            <View style={styles.suggestionCard}>
              <View style={styles.suggestionCopy}>
                <Text style={styles.suggestionTitle}>Suggested order</Text>
                <Text style={styles.suggestionText}>
                  {formatStockDisplay(
                    medicine.preferredReorderBaseUnits ??
                      (medicine.units_per_strip ?? 1) * (medicine.strips_per_box ?? 1),
                    medicine.units_per_strip ?? 1,
                    medicine.strips_per_box ?? 1,
                  )}
                  {medicine.preferredSupplierName
                    ? ` from ${medicine.preferredSupplierName}`
                    : ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => applySuggestedOrder(medicine)}
                style={styles.useSuggestionButton}>
                <Text style={styles.useSuggestionText}>Use</Text>
              </Pressable>
            </View>
          ) : null}

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={styles.formScroll}>
            <Text style={styles.sectionLabel}>Supplier & quantity</Text>
            <Text style={styles.label}>Supplier Name *</Text>
            <TextInput
              autoCapitalize="words"
              editable={!isSaving}
              onChangeText={setDistributorName}
              placeholder="Maheshwara Medical Distributors"
              placeholderTextColor="#7B8794"
              style={styles.input}
              value={distributorName}
            />

            <View style={styles.row}>
              <View style={styles.column}>
                <Text style={styles.label}>Boxes *</Text>
                <TextInput
                  editable={!isSaving}
                  keyboardType="number-pad"
                  onChangeText={setQuantity}
                  placeholder="10"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={quantity}
                />
              </View>
              <View style={styles.column}>
                <Text style={styles.label}>Free Boxes</Text>
                <TextInput
                  editable={!isSaving}
                  keyboardType="number-pad"
                  onChangeText={setFreeQuantity}
                  placeholder="0"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={freeQuantity}
                />
              </View>
            </View>
            <View style={styles.row}>
              <View style={styles.column}>
                <Text style={styles.label}>Extra Strips</Text>
                <TextInput
                  editable={!isSaving}
                  keyboardType="number-pad"
                  onChangeText={setExtraStrips}
                  placeholder="0"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={extraStrips}
                />
              </View>
              <View style={styles.column}>
                <Text style={styles.label}>Loose</Text>
                <TextInput
                  editable={!isSaving}
                  keyboardType="number-pad"
                  onChangeText={setLooseQuantity}
                  placeholder="0"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={looseQuantity}
                />
              </View>
            </View>
            <View style={styles.amountCard}>
              <Text style={styles.amountLabel}>Stock to Add</Text>
              <Text style={styles.amountValue}>
                {medicine
                  ? formatStockDisplay(
                      stockToAdd,
                      medicine.units_per_strip ?? 1,
                      medicine.strips_per_box ?? 1,
                    )
                  : '0 loose'}
              </Text>
            </View>

            <Text style={styles.sectionLabel}>Batch & price</Text>
            <View style={styles.row}>
              <View style={styles.column}>
                <Text style={styles.label}>Batch</Text>
                <TextInput
                  autoCapitalize="characters"
                  editable={!isSaving}
                  onChangeText={setBatchNo}
                  placeholder="LHT26002RH"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={batchNo}
                />
              </View>
              <View style={styles.column}>
                <Text style={styles.label}>Expiry</Text>
                <TextInput
                  editable={!isSaving}
                  onChangeText={value => setExpiryDate(normalizeDateInput(value))}
                  placeholder="YYYY-MM-DD or 07/30"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={expiryDate}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.column}>
                <Text style={styles.label}>Purchase Rate ₹</Text>
                <TextInput
                  editable={!isSaving}
                  keyboardType="decimal-pad"
                  onChangeText={setPurchaseRate}
                  placeholder="6.50"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={purchaseRate}
                />
              </View>
              <View style={styles.column}>
                <Text style={styles.label}>MRP ₹</Text>
                <TextInput
                  editable={!isSaving}
                  keyboardType="decimal-pad"
                  onChangeText={setMrp}
                  placeholder="89.00"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={mrp}
                />
              </View>
            </View>

            <View style={styles.amountCard}>
              <Text style={styles.amountLabel}>Amount</Text>
              <Text style={styles.amountValue}>
                {formatRupees(purchaseTotal)}
              </Text>
            </View>

            <Text style={styles.label}>Bill / Reference</Text>
            <TextInput
              editable={!isSaving}
              onChangeText={setInvoiceNumber}
              placeholder="Optional bill number"
              placeholderTextColor="#7B8794"
              style={styles.input}
              value={invoiceNumber}
            />

            <Text style={styles.label}>Notes</Text>
            <TextInput
              editable={!isSaving}
              multiline
              onChangeText={setNotes}
              placeholder="Optional reorder note"
              placeholderTextColor="#7B8794"
              style={[styles.input, styles.notesInput]}
              value={notes}
            />
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              disabled={isSaving}
              onPress={save}
              style={[styles.saveButton, isSaving && styles.disabled]}>
              {isSaving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                  <Text style={styles.saveButtonText}>Add stock to inventory</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  handle: {
    alignSelf: 'center',
    backgroundColor: '#CBD5E1',
    borderRadius: 2,
    height: 4,
    marginBottom: 14,
    width: 48,
  },
  title: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  name: {
    color: '#102A43',
    fontSize: 22,
    fontWeight: '800',
    marginTop: 6,
  },
  stock: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 4,
  },
  suggestionCard: {
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 13,
    padding: 12,
  },
  suggestionCopy: {flex: 1, paddingRight: 10},
  suggestionTitle: {color: '#166534', fontSize: 13, fontWeight: '900'},
  suggestionText: {color: '#166534', fontSize: 13, lineHeight: 18, marginTop: 3},
  useSuggestionButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#22C55E',
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 12,
  },
  useSuggestionText: {color: '#166534', fontSize: 13, fontWeight: '900'},
  label: {
    color: '#334155',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 16,
  },
  sectionLabel: {
    color: '#102A43',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 20,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 10,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 17,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  formScroll: {
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    flex: 1,
  },
  amountCard: {
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    borderColor: '#C8DFC8',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    padding: 12,
  },
  amountLabel: {
    color: '#1B5E20',
    fontSize: 15,
    fontWeight: '800',
  },
  amountValue: {
    color: '#102A43',
    fontSize: 18,
    fontWeight: '900',
  },
  notesInput: {
    minHeight: 72,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  footer: {
    backgroundColor: '#FFFFFF',
    paddingTop: 10,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: '#16803C',
    borderRadius: 11,
    justifyContent: 'center',
    marginTop: 22,
    minHeight: 56,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.6,
  },
});
