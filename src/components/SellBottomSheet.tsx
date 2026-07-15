import React, {useEffect, useMemo, useState} from 'react';
import {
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

import {KeyboardAwareBottomSheet} from './KeyboardAwareBottomSheet';
import type {Medicine, SellUnitType} from '../types';
import {
  baseUnitsForSale,
  formatRupees,
  formatStockDisplay,
  isExpiryWithinMonths,
} from '../utils/helpers';
import {useCartStore} from '../store/cartStore';
import {salesService} from '../services/salesService';
import {showSuccessToast} from '../utils/toast';
import {
  maximumSellQuantity,
  remainingSellableBaseUnits,
} from '../utils/sellQuantity';

interface SellBottomSheetProps {
  medicine: Medicine | null;
  visible: boolean;
  onClose: () => void;
}

const UNIT_LABELS: Record<SellUnitType, string> = {
  box: 'Box',
  strip: 'Strip',
  loose: 'Loose',
};

export function SellBottomSheet({
  medicine,
  visible,
  onClose,
}: SellBottomSheetProps): React.JSX.Element {
  const [unitType, setUnitType] = useState<SellUnitType>('loose');
  const [quantity, setQuantity] = useState(1);
  const [priceText, setPriceText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Batch states
  const [batches, setBatches] = useState<Array<{
    id: string;
    batchNo: string;
    expiryDate: string;
    availableBaseUnits: number;
  }>>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [showBatchPicker, setShowBatchPicker] = useState(false);
  const [isLoadingBatches, setIsLoadingBatches] = useState(false);

  const cartStore = useCartStore();

  const unitsPerStrip = Math.max(1, medicine?.units_per_strip ?? 1);
  const stripsPerBox = Math.max(1, medicine?.strips_per_box ?? 1);
  const availableStock =
    medicine?.currentStockBaseUnits ?? 0;

  // Load batches on open
  useEffect(() => {
    let active = true;
    if (visible && medicine?.id) {
      setIsLoadingBatches(true);
      salesService.getBatchesForMedicine(medicine.id).then(res => {
        if (!active) return;
        setBatches(res);
        if (res.length > 0) {
          setSelectedBatchId(res[0].id); // First in FEFO
        } else {
          setSelectedBatchId('');
        }
      }).catch(() => {
        if (!active) return;
        setBatches([]);
        setSelectedBatchId('');
      }).finally(() => active && setIsLoadingBatches(false));
    } else {
      setBatches([]);
      setSelectedBatchId('');
      setIsLoadingBatches(false);
    }
    return () => {active = false;};
  }, [medicine, visible]);

  const selectedBatch = useMemo(() => {
    return batches.find(b => b.id === selectedBatchId);
  }, [batches, selectedBatchId]);

  const reservedMedicineBaseUnits = useMemo(
    () =>
      medicine
        ? cartStore.items
            .filter(item => item.medicineId === medicine.id)
            .reduce((sum, item) => sum + item.baseUnitsDeducted, 0)
        : 0,
    [cartStore.items, medicine],
  );
  const reservedBatchBaseUnits = useMemo(
    () =>
      medicine && selectedBatch
        ? cartStore.items
            .filter(
              item =>
                item.medicineId === medicine.id &&
                (item.selectedBatchId === selectedBatch.id ||
                  (!item.selectedBatchId && item.batchNo === selectedBatch.batchNo)),
            )
            .reduce((sum, item) => sum + item.baseUnitsDeducted, 0)
        : 0,
    [cartStore.items, medicine, selectedBatch],
  );
  const remainingAvailableStock = remainingSellableBaseUnits({
    medicineAvailableBaseUnits: availableStock,
    batchAvailableBaseUnits: selectedBatch?.availableBaseUnits ?? 0,
    reservedMedicineBaseUnits,
    reservedBatchBaseUnits,
  });

  const isNearExpiry = useMemo(() => {
    if (!selectedBatch) {
      return false;
    }
    return isExpiryWithinMonths(selectedBatch.expiryDate, 3);
  }, [selectedBatch]);

  // Default pricing based on unitType
  const defaultPrice = useMemo(() => {
    if (!medicine) {
      return 0;
    }
    
    if (unitType === 'box') {
      if (medicine.mrp_box !== undefined && medicine.mrp_box > 0) {
        return medicine.mrp_box;
      }
      if (medicine.mrp_strip !== undefined && medicine.mrp_strip > 0) {
        return medicine.mrp_strip * stripsPerBox;
      }
      return medicine.mrp * stripsPerBox;
    }
    
    if (unitType === 'strip') {
      if (medicine.mrp_strip !== undefined && medicine.mrp_strip > 0) {
        return medicine.mrp_strip;
      }
      return medicine.mrp;
    }
    
    // Loose
    if (medicine.mrp_tablet !== undefined && medicine.mrp_tablet > 0) {
      return medicine.mrp_tablet;
    }
    const stripPrice = medicine.mrp_strip || medicine.mrp || 0;
    return stripPrice / unitsPerStrip;
  }, [medicine, unitType, stripsPerBox, unitsPerStrip]);

  const baseUnitsDeducted = useMemo(
    () => baseUnitsForSale(unitType, quantity, unitsPerStrip, stripsPerBox),
    [quantity, stripsPerBox, unitType, unitsPerStrip],
  );
  const maxQuantity = maximumSellQuantity(
    remainingAvailableStock,
    unitType,
    unitsPerStrip,
    stripsPerBox,
  );
  const stockAfter = Math.max(0, remainingAvailableStock - baseUnitsDeducted);
  const pricePerUnit = Number(priceText);
  const total =
    Number.isFinite(pricePerUnit) && pricePerUnit >= 0
      ? quantity * pricePerUnit
      : 0;

  useEffect(() => {
    if (visible && medicine) {
      setUnitType('loose');
      setQuantity(1);
      setIsSubmitting(false);
    }
  }, [medicine, visible]);

  useEffect(() => {
    setQuantity(current => {
      if (maxQuantity < 1) {
        return 0;
      }
      return Math.min(Math.max(1, current), maxQuantity);
    });
  }, [maxQuantity]);

  useEffect(() => {
    if (visible && medicine) {
      setPriceText(String(Math.round(defaultPrice)));
    }
  }, [defaultPrice, visible, medicine]);

  const changeQuantity = (change: number) => {
    setQuantity(current =>
      Math.min(maxQuantity, Math.max(maxQuantity > 0 ? 1 : 0, current + change)),
    );
  };

  const handleAddToCart = () => {
    if (!medicine) {
      return;
    }

    if (!Number.isFinite(pricePerUnit) || pricePerUnit < 0) {
      Alert.alert('Check price', 'Enter a valid price.');
      return;
    }

    if (!selectedBatch) {
      Alert.alert('Batch required', 'Choose an available, unexpired batch before selling.');
      return;
    }

    if (quantity < 1 || baseUnitsDeducted > remainingAvailableStock) {
      Alert.alert(
        'Not enough stock',
        `Only ${remainingAvailableStock} loose unit(s) are available after items already added to this bill.`,
      );
      return;
    }

    cartStore.addItem({
      medicineId: medicine.id,
      medicineName: medicine.name,
      soldUnitType: unitType,
      soldQuantity: quantity,
      pricePerUnit,
      baseUnitsDeducted,
      batchNo: selectedBatch ? selectedBatch.batchNo : 'Unknown',
      selectedBatchId: selectedBatchId || undefined,
      mrp: medicine.mrp,
    });

    showSuccessToast('Added to Cart!');
    onClose();
  };

  const footer = (
    <View>
      <Pressable
        accessibilityRole="button"
        disabled={isSubmitting || isLoadingBatches || !medicine || !selectedBatch || maxQuantity < 1}
        onPress={handleAddToCart}
        style={[
          styles.confirmButton,
          (isSubmitting || isLoadingBatches || !selectedBatch || maxQuantity < 1) && styles.buttonDisabled,
        ]}>
        <Text style={styles.confirmButtonText}>Add to Bill</Text>
      </Pressable>
    </View>
  );

  return (
    <KeyboardAwareBottomSheet
      disabled={isSubmitting}
      footer={footer}
      onClose={onClose}
      visible={visible}>
      <Text style={styles.title}>Unit-aware Sell</Text>
      <Text style={styles.medicineName}>{medicine?.name ?? ''}</Text>
      
      {/* Batch Information Chip */}
      {isLoadingBatches ? (
        <Text style={styles.stockText}>Checking available batches...</Text>
      ) : selectedBatch ? (
        <View style={styles.batchChipContainer}>
          <View style={[styles.batchChip, isNearExpiry && styles.batchChipWarning]}>
            <Text style={[styles.batchChipText, isNearExpiry && styles.batchChipTextWarning]}>
              {isNearExpiry ? '⚠️ ' : ''}Batch: {selectedBatch.batchNo} • Exp: {selectedBatch.expiryDate || 'N/A'}
            </Text>
          </View>
          {batches.length > 1 && (
            <Pressable onPress={() => setShowBatchPicker(true)} style={styles.changeBatchButton}>
              <Text style={styles.changeBatchText}>Change Batch</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <Text style={styles.stockText}>No batches available</Text>
      )}

      <Text style={styles.stockText}>
        Stock before:{' '}
        {formatStockDisplay(availableStock, unitsPerStrip, stripsPerBox)}
      </Text>
      <Text style={styles.stockLimitText}>
        Available for this bill: {remainingAvailableStock} loose unit(s)
      </Text>

      <Text style={styles.label}>Sell unit</Text>
      <View style={styles.unitRow}>
        {(['box', 'strip', 'loose'] as SellUnitType[]).map(unit => (
          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            key={unit}
            onPress={() => setUnitType(unit)}
            style={[
              styles.unitButton,
              unitType === unit && styles.unitButtonActive,
            ]}>
            <Text
              style={[
                styles.unitButtonText,
                unitType === unit && styles.unitButtonTextActive,
              ]}>
              {UNIT_LABELS[unit]}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.quantitySection}>
        <Text style={styles.label}>Quantity</Text>
        <View style={styles.stepper}>
          <Pressable
            accessibilityLabel="Decrease quantity"
            accessibilityRole="button"
            disabled={quantity <= 1 || isSubmitting}
            onPress={() => changeQuantity(-1)}
            style={[
              styles.stepperButton,
              (quantity <= 1 || isSubmitting) && styles.stepperButtonDisabled,
            ]}>
            <Text style={styles.stepperButtonText}>−</Text>
          </Pressable>

          <Text accessibilityLiveRegion="polite" style={styles.quantity}>
            {quantity}
          </Text>

          <Pressable
            accessibilityLabel="Increase quantity"
            accessibilityRole="button"
            disabled={isSubmitting || quantity >= maxQuantity || maxQuantity < 1}
            onPress={() => changeQuantity(1)}
            style={[
              styles.stepperButton,
              (isSubmitting || quantity >= maxQuantity || maxQuantity < 1) &&
                styles.stepperButtonDisabled,
            ]}>
            <Text style={styles.stepperButtonText}>+</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.previewCard}>
        <Text style={styles.previewText}>
          {quantity} {UNIT_LABELS[unitType].toLowerCase()}
          {quantity > 1 ? 's' : ''} = {baseUnitsDeducted} loose unit(s)
        </Text>
        <Text style={styles.previewSubtext}>
          Stock after: {formatStockDisplay(stockAfter, unitsPerStrip, stripsPerBox)}
        </Text>
        <Text style={styles.maximumText}>
          Maximum: {maxQuantity} {UNIT_LABELS[unitType].toLowerCase()}
          {maxQuantity === 1 ? '' : 's'}
        </Text>
      </View>

      <Text style={styles.label}>Price per {UNIT_LABELS[unitType]}</Text>
      <View style={styles.priceInputWrap}>
        <Text style={styles.rupee}>₹</Text>
        <TextInput
          editable={!isSubmitting}
          keyboardType="decimal-pad"
          onChangeText={setPriceText}
          selectTextOnFocus
          style={styles.priceInput}
          value={priceText}
        />
      </View>

      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>Total</Text>
        <Text style={styles.totalAmount}>{formatRupees(total)}</Text>
      </View>

      {/* Batch Selector Modal */}
      <Modal
        visible={showBatchPicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowBatchPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Batch</Text>
            <FlatList
              data={batches}
              keyExtractor={item => item.id}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              windowSize={11}
              removeClippedSubviews={Platform.OS === 'android'}
              renderItem={({item}) => {
                const nearExp = isExpiryWithinMonths(item.expiryDate, 3);
                return (
                  <Pressable
                    style={[
                      styles.batchModalItem,
                      selectedBatchId === item.id && styles.batchModalItemActive,
                    ]}
                    onPress={() => {
                      setSelectedBatchId(item.id);
                      setShowBatchPicker(false);
                    }}
                  >
                    <View style={styles.modalItemLeft}>
                      <Text style={styles.batchModalNo}>{item.batchNo}</Text>
                      <Text style={[styles.batchModalExp, nearExp && styles.textRed]}>
                        Exp: {item.expiryDate || 'N/A'} {nearExp && '(Near Expiry)'}
                      </Text>
                    </View>
                    <Text style={styles.batchModalStock}>
                      {item.availableBaseUnits} loose
                    </Text>
                  </Pressable>
                );
              }}
            />
            <Pressable
              style={styles.modalCloseButton}
              onPress={() => setShowBatchPicker(false)}
            >
              <Text style={styles.modalCloseText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAwareBottomSheet>
  );
}

const styles = StyleSheet.create({
  title: {
    color: '#1B5E20',
    fontSize: 14,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  medicineName: {
    color: '#102A43',
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 29,
    marginTop: 6,
  },
  batchChipContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  batchChip: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8DFC8',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  batchChipWarning: {
    backgroundColor: '#FFF3E0',
    borderColor: '#FFE0B2',
  },
  batchChipText: {
    color: '#2E7D32',
    fontSize: 13,
    fontWeight: '800',
  },
  batchChipTextWarning: {
    color: '#E65100',
  },
  changeBatchButton: {
    paddingVertical: 4,
  },
  changeBatchText: {
    color: '#1B5E20',
    fontSize: 14,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  stockText: {
    color: '#4A6741',
    fontSize: 15,
    marginTop: 6,
  },
  stockLimitText: {
    color: '#166534',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 5,
  },
  label: {
    color: '#1A2E1A',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 16,
  },
  unitRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  unitButton: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 46,
  },
  unitButtonActive: {
    backgroundColor: '#E8F5E9',
    borderColor: '#1B5E20',
  },
  unitButtonText: {
    color: '#64748B',
    fontSize: 15,
    fontWeight: '800',
  },
  unitButtonTextActive: {
    color: '#1B5E20',
  },
  quantitySection: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  stepper: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    marginTop: 10,
  },
  stepperButton: {
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  stepperButtonDisabled: {
    backgroundColor: '#E2E8F0',
    opacity: 0.55,
  },
  stepperButtonText: {
    color: '#1B5E20',
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 32,
  },
  quantity: {
    color: '#102A43',
    fontSize: 24,
    fontWeight: '900',
    minWidth: 36,
    textAlign: 'center',
  },
  previewCard: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8DFC8',
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 14,
    padding: 12,
  },
  previewText: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '900',
  },
  previewSubtext: {
    color: '#2E7D32',
    fontSize: 14,
    marginTop: 3,
  },
  maximumText: {
    color: '#166534',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 5,
  },
  priceInputWrap: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 8,
    minHeight: 52,
    paddingHorizontal: 12,
  },
  rupee: {
    color: '#334155',
    fontSize: 18,
    fontWeight: '900',
  },
  priceInput: {
    color: '#102A43',
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    paddingHorizontal: 8,
  },
  totalRow: {
    alignItems: 'center',
    borderTopColor: '#C8DFC8',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 16,
  },
  totalLabel: {
    color: '#334155',
    fontSize: 18,
    fontWeight: '800',
  },
  totalAmount: {
    color: '#1B5E20',
    fontSize: 25,
    fontWeight: '900',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cartButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#1B5E20',
    borderWidth: 1.5,
    borderRadius: 12,
    flex: 1,
    justifyContent: 'center',
    minHeight: 56,
  },
  cartButtonText: {
    color: '#1B5E20',
    fontSize: 18,
    fontWeight: '900',
  },
  confirmButton: {
    alignItems: 'center',
    backgroundColor: '#1B5E20',
    borderRadius: 12,
    flex: 1,
    justifyContent: 'center',
    minHeight: 56,
  },
  confirmButtonPressed: {
    backgroundColor: '#2E7D32',
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    borderRadius: 16,
    padding: 20,
    maxHeight: '70%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#102A43',
    marginBottom: 16,
    textAlign: 'center',
  },
  batchModalItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  batchModalItemActive: {
    backgroundColor: '#E8F5E9',
    borderRadius: 8,
    paddingHorizontal: 8,
  },
  modalItemLeft: {
    flex: 1,
  },
  batchModalNo: {
    fontSize: 16,
    fontWeight: '800',
    color: '#102A43',
  },
  batchModalExp: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  batchModalStock: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  textRed: {
    color: '#C62828',
    fontWeight: '700',
  },
  modalCloseButton: {
    marginTop: 16,
    backgroundColor: '#F1F5F9',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  modalCloseText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#475569',
  },
});
