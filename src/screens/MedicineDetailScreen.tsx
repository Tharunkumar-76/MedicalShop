import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import {
  MedicineEditForm,
  type MedicineDraft,
} from '../components/MedicineEditForm';
import {MetadataChips} from '../components/MetadataChips';
import {ReorderBottomSheet} from '../components/ReorderBottomSheet';
import type {RootStackParamList} from '../navigation/types';
import {labelService} from '../services/labelService';
import {medicineService} from '../services/medicineService';
import {purchaseService} from '../services/purchaseService';
import type {Medicine} from '../types';
import {
  baseUnitsToStockBreakdown,
  formatRupees,
  formatStockDisplay,
  isDateStr,
} from '../utils/helpers';
import {showErrorToast, showSuccessToast} from '../utils/toast';

type MedicineDetailProps = NativeStackScreenProps<
  RootStackParamList,
  'MedicineDetail'
>;

function textValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function numberDraftValue(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : '';
}

function requiredNumberDraftValue(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : '0';
}

function isBlankOptional(value: string): boolean {
  const clean = value.trim().toLowerCase();
  return clean === '' || clean === 'null' || clean === 'undefined';
}

function parseOptionalMoney(value: string, label: string): number | undefined {
  if (isBlankOptional(value)) {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${label} must be a valid amount.`);
  }

  return parsed;
}

function parseOptionalPositiveInteger(
  value: string,
  label: string,
): number | undefined {
  if (isBlankOptional(value)) {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive whole number.`);
  }

  return parsed;
}

function parseOptionalNonNegativeInteger(
  value: string,
  label: string,
): number | undefined {
  if (isBlankOptional(value)) {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${label} must be zero or a whole number.`);
  }

  return parsed;
}

function createDraft(medicine: Medicine): MedicineDraft {
  const unitsPerStrip = medicine.units_per_strip ?? 1;
  const stripsPerBox = medicine.strips_per_box ?? 1;
  const stock = baseUnitsToStockBreakdown(
    medicine.currentStockBaseUnits ?? 0,
    unitsPerStrip,
    stripsPerBox,
  );
  const reorder = baseUnitsToStockBreakdown(
    medicine.reorderPointBaseUnits ?? 0,
    unitsPerStrip,
    stripsPerBox,
  );
  const usualOrder = baseUnitsToStockBreakdown(
    medicine.preferredReorderBaseUnits ?? 0,
    unitsPerStrip,
    stripsPerBox,
  );

  return {
    batch_no: textValue(medicine.batch_no),
    composition: textValue(medicine.composition),
    expiry_date: textValue(medicine.expiry_date),
    generic_name: textValue(medicine.generic_name ?? medicine.composition),
    manufacturer: textValue(medicine.manufacturer),
    mrp: requiredNumberDraftValue(medicine.mrp),
    name: medicine.name,
    purchase_price: requiredNumberDraftValue(medicine.purchase_price),
    stock_boxes: String(stock.boxes),
    stock_strips: String(stock.strips),
    stock_loose: String(stock.loose),
    mrp_box: numberDraftValue(medicine.mrp_box),
    mrp_strip: numberDraftValue(medicine.mrp_strip),
    mrp_tablet: numberDraftValue(medicine.mrp_tablet),
    strips_per_box: numberDraftValue(medicine.strips_per_box),
    units_per_strip: numberDraftValue(medicine.units_per_strip),
    barcode: textValue(medicine.barcode),
    categoryId: medicine.categoryId ?? 'other',
    categoryName: medicine.categoryName ?? 'Other',
    locationName: textValue(medicine.locationName),
    medicineType: medicine.medicineType ?? 'branded',
    storageTags: medicine.storageTags ?? [],
    labelNotes: textValue(medicine.labelNotes),
    reorderPointBaseUnits: numberDraftValue(medicine.reorderPointBaseUnits),
    preferredReorderBaseUnits: numberDraftValue(
      medicine.preferredReorderBaseUnits,
    ),
    preferredSupplierName: textValue(medicine.preferredSupplierName),
    reorderNotes: textValue(medicine.reorderNotes),
    reorder_boxes: reorder.boxes > 0 ? String(reorder.boxes) : '',
    reorder_strips: reorder.strips > 0 ? String(reorder.strips) : '',
    reorder_loose: reorder.loose > 0 ? String(reorder.loose) : '',
    usual_order_boxes:
      usualOrder.boxes > 0 ? String(usualOrder.boxes) : '',
    usual_order_strips:
      usualOrder.strips > 0 ? String(usualOrder.strips) : '',
    usual_order_loose:
      usualOrder.loose > 0 ? String(usualOrder.loose) : '',
  };
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.JSX.Element {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text selectable style={styles.detailValue}>
        {value || 'Not set'}
      </Text>
    </View>
  );
}

export function MedicineDetailScreen({
  navigation,
  route,
}: MedicineDetailProps): React.JSX.Element {
  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [alternatives, setAlternatives] = useState<Medicine[]>([]);
  const [draft, setDraft] = useState<MedicineDraft | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMedicine = useCallback(async () => {
    setIsLoading(true);

    try {
      const loaded = await medicineService.getMedicineById(
        route.params.medicineId,
      );

      if (!loaded) {
        setError('Medicine no longer exists.');
        setMedicine(null);
        return;
      }

      setMedicine(loaded);
      setDraft(createDraft(loaded));
      setAlternatives(
        await medicineService.getBrandAlternatives(loaded).catch(() => []),
      );
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Could not load medicine.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [route.params.medicineId]);

  useEffect(() => {
    loadMedicine().catch(() => undefined);
  }, [loadMedicine]);

  const save = async () => {
    if (!medicine || !draft || !draft.name.trim()) {
      showErrorToast('Medicine name is required.');
      return;
    }

    const mrp = Number(draft.mrp);
    const purchasePrice = Number(draft.purchase_price);
    const stock = Number(draft.currentStockBaseUnits);

    if (
      !Number.isFinite(mrp) ||
      mrp < 0 ||
      !Number.isFinite(purchasePrice) ||
      purchasePrice < 0 ||
      !Number.isInteger(stock) ||
      stock < 0
    ) {
      showErrorToast('Check MRP, purchase price, and stock quantity.');
      return;
    }

    if (draft.expiry_date.trim() && !isDateStr(draft.expiry_date.trim())) {
      showErrorToast('Expiry date must use YYYY-MM-DD.');
      return;
    }

    let mrpBox: number | undefined;
    let mrpStrip: number | undefined;
    let mrpTablet: number | undefined;
    let stripsPerBox: number | undefined;
    let unitsPerStrip: number | undefined;
    let reorderPointBaseUnits: number | undefined;
    let preferredReorderBaseUnits: number | undefined;

    try {
      mrpBox = parseOptionalMoney(draft.mrp_box ?? '', 'MRP per box');
      mrpStrip = parseOptionalMoney(draft.mrp_strip ?? '', 'MRP per strip');
      mrpTablet = parseOptionalMoney(
        draft.mrp_tablet ?? '',
        'MRP per tablet',
      );
      stripsPerBox = parseOptionalPositiveInteger(
        draft.strips_per_box ?? '',
        'Strips per box',
      );
      unitsPerStrip = parseOptionalPositiveInteger(
        draft.units_per_strip ?? '',
        'Tablets per strip',
      );
      reorderPointBaseUnits = parseOptionalNonNegativeInteger(
        draft.reorderPointBaseUnits ?? '',
        'Alert stock',
      );
      preferredReorderBaseUnits = parseOptionalNonNegativeInteger(
        draft.preferredReorderBaseUnits ?? '',
        'Usual order quantity',
      );
    } catch (parseError) {
      showErrorToast(
        parseError instanceof Error
          ? parseError.message
          : 'Check pack and MRP fields.',
      );
      return;
    }

    setIsSaving(true);

    try {
      await medicineService.updateMedicine(medicine.id, {
        batch_no: draft.batch_no.trim(),
        composition: draft.composition.trim(),
        expiry_date: draft.expiry_date.trim(),
        generic_name: draft.generic_name.trim(),
        manufacturer: draft.manufacturer.trim(),
        mrp,
        name: draft.name.trim(),
        purchase_price: purchasePrice,
        mrp_box: mrpBox,
        mrp_strip: mrpStrip,
        mrp_tablet: mrpTablet,
        strips_per_box: stripsPerBox,
        units_per_strip: unitsPerStrip,
        barcode: draft.barcode?.trim() || undefined,
        categoryId: draft.categoryId?.trim() || 'other',
        categoryName: draft.categoryName?.trim() || 'Other',
        locationName: draft.locationName?.trim() || '',
        medicineType: draft.medicineType ?? 'branded',
        storageTags: draft.storageTags ?? [],
        labelNotes: draft.labelNotes?.trim() || '',
        reorderPointBaseUnits,
        preferredReorderBaseUnits,
        preferredSupplierName: draft.preferredSupplierName?.trim() || '',
        reorderNotes: draft.reorderNotes?.trim() || '',
      });
      await loadMedicine();
      setIsEditing(false);
      showSuccessToast('Updated');
    } catch (saveError) {
      showErrorToast(
        saveError instanceof Error ? saveError.message : 'Update failed.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const shareLabel = async () => {
    if (!medicine) {
      return;
    }

    try {
      await labelService.shareMedicineLabel(medicine);
    } catch {
      showErrorToast('Could not share label.');
    }
  };

  const saveLabel = async () => {
    if (!medicine) {
      return;
    }

    try {
      const path = await labelService.saveMedicineLabel(medicine);
      showSuccessToast(`Saved: ${path.split('/').pop()}`);
      Alert.alert('Label Saved', `Saved to:\n${path}`);
    } catch {
      showErrorToast('Could not save label.');
    }
  };

  const deleteMedicine = async () => {
    if (!medicine) {
      return;
    }

    setIsSaving(true);

    try {
      await medicineService.deleteMedicine(medicine.id);
      showSuccessToast('Deleted');
      navigation.goBack();
    } catch (deleteError) {
      showErrorToast(
        deleteError instanceof Error ? deleteError.message : 'Delete failed.',
      );
      setIsSaving(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete medicine?',
      'This removes the medicine from inventory. Existing sales and purchase records remain.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMedicine().catch(() => undefined),
        },
      ],
    );
  };

  const saveReorder = async (input: {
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
  }) => {
    if (!medicine) {
      throw new Error('Medicine is no longer available.');
    }

    await purchaseService.addReorderPurchase({medicine, ...input});
    await loadMedicine();
    showSuccessToast('Stock added and inventory updated');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          disabled={isSaving}
          onPress={() => navigation.goBack()}
          style={styles.headerButton}>
          <Text style={styles.headerButtonText}>Back</Text>
        </Pressable>
        <Text numberOfLines={1} style={styles.headerTitle}>
          Medicine Details
        </Text>
        <View style={styles.headerButton} />
      </View>

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#1565C0" size="large" />
        </View>
      ) : error || !medicine || !draft ? (
        <View style={styles.loading}>
          <Text style={styles.errorText}>{error ?? 'Medicine not found.'}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.name}>{medicine.name}</Text>

          {isEditing ? (
            <MedicineEditForm
              disabled={isSaving}
              onChange={changes =>
                setDraft(current =>
                  current ? {...current, ...changes} : current,
                )
              }
              value={draft}
            />
          ) : (
            <View style={styles.detailsCard}>
              <MetadataChips medicine={medicine} />
              <DetailRow label="Category" value={medicine.categoryName || 'Other'} />
              <DetailRow label="Rack / Place" value={medicine.locationName || 'Not set'} />
              <DetailRow
                label="Type"
                value={medicine.medicineType === 'generic' ? 'Generic' : 'Branded'}
              />
              <DetailRow label="Salt / Strength" value={medicine.composition} />
              {medicine.barcode !== undefined && medicine.barcode.trim() !== '' && (
                <DetailRow label="Barcode" value={medicine.barcode} />
              )}
              <DetailRow
                label="Generic / Salt"
                value={medicine.generic_name ?? medicine.composition}
              />
              <DetailRow label="Company" value={medicine.manufacturer} />
              {medicine.mrp_box !== undefined && medicine.mrp_box > 0 && (
                <DetailRow label="MRP per Box" value={formatRupees(medicine.mrp_box)} />
              )}
              {medicine.mrp_strip !== undefined && medicine.mrp_strip > 0 && (
                <DetailRow label="MRP per Strip" value={formatRupees(medicine.mrp_strip)} />
              )}
              {medicine.mrp_tablet !== undefined && medicine.mrp_tablet > 0 && (
              <DetailRow label="MRP per Loose" value={formatRupees(medicine.mrp_tablet)} />
              )}
              <DetailRow label="Strips in 1 Box" value={String(medicine.strips_per_box ?? 1)} />
              <DetailRow label="Tablets in 1 Strip" value={String(medicine.units_per_strip ?? 1)} />
              <DetailRow label="Default Selling Price" value={formatRupees(medicine.mrp)} />
              <DetailRow
                label="Buy Price"
                value={formatRupees(medicine.purchase_price)}
              />
              <DetailRow
                label="Total Stock"
                value={`${formatStockDisplay(
                  (medicine.currentStockBaseUnits ?? 0) ,
                  medicine.units_per_strip ?? 1,
                  medicine.strips_per_box ?? 1,
                )} (${(medicine.currentStockBaseUnits ?? 0) } loose)`}
              />
              {medicine.reorderPointBaseUnits !== undefined &&
                medicine.reorderPointBaseUnits > 0 && (
                  <DetailRow
                    label="Alert When Stock Reaches"
                    value={`${formatStockDisplay(
                      medicine.reorderPointBaseUnits,
                      medicine.units_per_strip ?? 1,
                      medicine.strips_per_box ?? 1,
                    )} (${medicine.reorderPointBaseUnits} loose)`}
                  />
                )}
              {medicine.preferredReorderBaseUnits !== undefined &&
                medicine.preferredReorderBaseUnits > 0 && (
                  <DetailRow
                    label="Usual Order Quantity"
                    value={`${formatStockDisplay(
                      medicine.preferredReorderBaseUnits,
                      medicine.units_per_strip ?? 1,
                      medicine.strips_per_box ?? 1,
                    )} (${medicine.preferredReorderBaseUnits} loose)`}
                  />
                )}
              {medicine.preferredSupplierName ? (
                <DetailRow label="Usual Supplier" value={medicine.preferredSupplierName} />
              ) : null}
              {medicine.reorderNotes ? (
                <DetailRow label="Order Notes" value={medicine.reorderNotes} />
              ) : null}
              <DetailRow label="Batch Number" value={medicine.batch_no} />
              <DetailRow label="Expiry" value={medicine.expiry_date} />
              {medicine.labelNotes ? (
                <DetailRow label="Label Notes" value={medicine.labelNotes} />
              ) : null}
            </View>
          )}

          {!isEditing && alternatives.length > 0 && (
            <View style={styles.brandMapCard}>
              <Text style={styles.brandMapTitle}>Same Composition Brands</Text>
              <Text style={styles.brandMapSubtitle}>
                Verify strength and pack before substitution.
              </Text>
              {alternatives.map(item => (
                <View key={item.id} style={styles.brandRow}>
                  <View style={styles.brandInfo}>
                    <Text style={styles.brandName}>{item.name}</Text>
                    <Text style={styles.brandMeta}>
                      Stock {item.currentStockBaseUnits} • {formatRupees(item.mrp)}
                    </Text>
                  </View>
                  <Text style={styles.brandExpiry}>
                    Exp: {item.expiry_date || 'Not set'}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {isEditing ? (
            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => {
                  setDraft(createDraft(medicine));
                  setIsEditing(false);
                }}
                style={[styles.actionButton, styles.cancelButton]}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={save}
                style={[styles.actionButton, styles.saveButton]}>
                {isSaving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryButtonText}>Save</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsReordering(true)}
                style={[styles.fullButton, styles.stockButton]}>
                <Text style={styles.primaryButtonText}>Add stock</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsEditing(true)}
                style={[styles.fullButton, styles.editButton]}>
                <Text style={styles.primaryButtonText}>Edit</Text>
              </Pressable>
              <View style={styles.labelActionRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={shareLabel}
                  style={[styles.halfButton, styles.labelButton]}>
                  <Text style={styles.labelButtonText}>Share Label</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={saveLabel}
                  style={[styles.halfButton, styles.labelButton]}>
                  <Text style={styles.labelButtonText}>Save Label</Text>
                </Pressable>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={confirmDelete}
                style={[styles.fullButton, styles.deleteButton]}>
                <Text style={styles.deleteButtonText}>Delete</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      )}
      <ReorderBottomSheet
        medicine={isReordering ? medicine : null}
        onClose={() => setIsReordering(false)}
        onConfirm={saveReorder}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F1F8F1',
    flex: 1,
  },
  header: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#C8DFC8',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 62,
    paddingHorizontal: 12,
  },
  headerButton: {
    justifyContent: 'center',
    minHeight: 48,
    width: 64,
  },
  headerButtonText: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '700',
  },
  headerTitle: {
    color: '#102A43',
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  errorText: {
    color: '#C62828',
    fontSize: 17,
    textAlign: 'center',
  },
  content: {
    padding: 14,
    paddingBottom: 34,
  },
  name: {
    color: '#102A43',
    fontSize: 25,
    fontWeight: '800',
    marginBottom: 14,
  },
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  brandMapCard: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 14,
    padding: 14,
  },
  brandMapTitle: {
    color: '#1B5E20',
    fontSize: 18,
    fontWeight: '800',
  },
  brandMapSubtitle: {
    color: '#475569',
    fontSize: 14,
    marginTop: 4,
  },
  brandRow: {
    alignItems: 'center',
    borderTopColor: '#C8DFC8',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
  },
  brandInfo: {
    flex: 1,
    paddingRight: 10,
  },
  brandName: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '800',
  },
  brandMeta: {
    color: '#475569',
    fontSize: 14,
    marginTop: 2,
  },
  brandExpiry: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  detailRow: {
    borderBottomColor: '#E2E8F0',
    borderBottomWidth: 1,
    paddingVertical: 14,
  },
  detailLabel: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '600',
  },
  detailValue: {
    color: '#102A43',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  actionButton: {
    alignItems: 'center',
    borderRadius: 10,
    flex: 1,
    justifyContent: 'center',
    minHeight: 56,
  },
  cancelButton: {
    backgroundColor: '#E2E8F0',
  },
  cancelText: {
    color: '#334155',
    fontSize: 17,
    fontWeight: '800',
  },
  saveButton: {
    backgroundColor: '#1B5E20',
  },
  fullButton: {
    alignItems: 'center',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 14,
    minHeight: 56,
  },
  labelActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  halfButton: {
    alignItems: 'center',
    borderRadius: 11,
    flex: 1,
    justifyContent: 'center',
    minHeight: 52,
  },
  labelButton: {
    backgroundColor: '#E3F2FD',
    borderColor: '#1565C0',
    borderWidth: 1,
  },
  labelButtonText: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '900',
  },
  editButton: {
    backgroundColor: '#1565C0',
  },
  stockButton: {
    backgroundColor: '#1B5E20',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  deleteButton: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C62828',
    borderWidth: 1,
  },
  deleteButtonText: {
    color: '#C62828',
    fontSize: 18,
    fontWeight: '800',
  },
});
