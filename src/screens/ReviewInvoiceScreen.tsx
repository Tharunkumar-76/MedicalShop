import React, {useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import {CategoryPicker} from '../components/CategoryPicker';
import type {ShopSettings} from '../config/settings';
import {MEDICINE_TYPES, STORAGE_TAGS} from '../components/MetadataChips';
import type {RootStackParamList} from '../navigation/types';
import {purchaseInvoiceService} from '../services/purchaseInvoiceService';
import {useStore} from '../store/useStore';
import type {
  ParsedPurchaseInvoice,
  PurchaseInvoiceHeader,
  PurchaseInvoiceLineItem,
} from '../types';
import {
  formatStockDisplay,
  getTodayStr,
  inferStripsPerBox,
  inferUnitsPerStrip,
  normalizeDateInput,
  stockBreakdownToBaseUnits,
} from '../utils/helpers';
import {showErrorToast, showLongToast} from '../utils/toast';

type ReviewInvoiceProps = NativeStackScreenProps<
  RootStackParamList,
  'ReviewInvoice'
>;

function emptyItem(settings: ShopSettings): PurchaseInvoiceLineItem {
  return {
    localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    productName: '',
    barcode: '',
    genericName: '',
    manufacturer: '',
    pack: '',
    batchNo: '',
    expiryDate: '',
    qty: 1,
    freeQty: 0,
    extraStrips: 0,
    looseQty: 0,
    unitsPerStrip: settings.defaultUnitsPerStrip,
    stripsPerBox: settings.defaultStripsPerBox,
    rate: 0,
    amount: 0,
    mrp: 0,
    mrpBox: 0,
    mrpStrip: 0,
    mrpTablet: 0,
    gstPercent: 0,
    discountPercent: 0,
    categoryId: 'other',
    categoryName: 'Other',
    locationName: '',
    medicineType: settings.defaultMedicineType,
    storageTags: [],
    labelNotes: '',
  };
}

function numberFromText(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function rowAmount(item: PurchaseInvoiceLineItem): number {
  return Number((Math.max(0, item.qty) * Math.max(0, item.rate)).toFixed(2));
}

function itemTotalStock(item: PurchaseInvoiceLineItem): number {
  return stockBreakdownToBaseUnits(
    {
      boxes: Math.max(0, item.qty + item.freeQty),
      strips: item.extraStrips ?? 0,
      loose: item.looseQty ?? 0,
    },
    item.unitsPerStrip,
    item.stripsPerBox,
  );
}

function textNumber(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) {
    return '';
  }

  return String(value);
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType = 'default',
  placeholder,
  helperText,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: 'default' | 'decimal-pad' | 'number-pad';
  placeholder?: string;
  helperText?: string;
}): React.JSX.Element {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#7B8794"
        style={styles.input}
        value={value}
      />
      {helperText ? <Text style={styles.helperText}>{helperText}</Text> : null}
    </View>
  );
}

export function ReviewInvoiceScreen({
  navigation,
  route,
}: ReviewInvoiceProps): React.JSX.Element {
  const shopSettings = useStore(state => state.shopSettings);
  const [header, setHeader] = useState<PurchaseInvoiceHeader>(
    route.params.invoice.header,
  );
  const [items, setItems] = useState<PurchaseInvoiceLineItem[]>(
    route.params.invoice.items.length > 0
      ? route.params.invoice.items
      : [emptyItem(shopSettings)],
  );
  const [expandedItemIds, setExpandedItemIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const toggleItem = (localId: string) => {
    setExpandedItemIds(current => {
      const activeIds = current.length > 0 ? current : [items[0]?.localId].filter(
        (id): id is string => Boolean(id),
      );
      return activeIds.includes(localId)
        ? activeIds.filter(id => id !== localId)
        : [...activeIds, localId];
    });
  };

  const updateHeader = (changes: Partial<PurchaseInvoiceHeader>) => {
    setHeader(current => ({...current, ...changes}));
  };

  const updateItem = (
    localId: string,
    changes: Partial<PurchaseInvoiceLineItem>,
  ) => {
    setItems(current =>
      current.map(item => {
        if (item.localId !== localId) {
          return item;
        }

        const next = {...item, ...changes};

        // Auto-infer pack counts from Pack field
        if (changes.pack !== undefined) {
          next.unitsPerStrip = inferUnitsPerStrip(changes.pack);
          next.stripsPerBox = inferStripsPerBox(changes.pack);
        }

        // Auto-calculate amount
        if (changes.qty !== undefined || changes.rate !== undefined) {
          next.amount = rowAmount(next);
        }

        // R2 + R3: MRP auto-calculation chain
        const uPerS = Math.max(1, next.unitsPerStrip || 1);
        const sPerB = Math.max(1, next.stripsPerBox || 1);

        if (changes.mrpStrip !== undefined) {
          // User typed MRP per Strip → derive tablet and box
          const strip = changes.mrpStrip;
          if (strip > 0) {
            next.mrpTablet = Number((strip / uPerS).toFixed(2));
            next.mrpBox = Number((strip * sPerB).toFixed(2));
            next.mrp = strip; // keep Base MRP in sync
          }
        } else if (changes.mrp !== undefined) {
          // R2: User typed Base MRP → treat as strip price, derive all
          const strip = changes.mrp;
          if (strip > 0) {
            next.mrpStrip = strip;
            next.mrpTablet = Number((strip / uPerS).toFixed(2));
            next.mrpBox = Number((strip * sPerB).toFixed(2));
          }
        } else if (changes.mrpTablet !== undefined) {
          // R2: User typed MRP per Tablet → derive strip then box
          const tablet = changes.mrpTablet;
          if (tablet > 0) {
            const derivedStrip = Number((tablet * uPerS).toFixed(2));
            next.mrpStrip = derivedStrip;
            next.mrp = derivedStrip;
            next.mrpBox = Number((derivedStrip * sPerB).toFixed(2));
          }
        } else if (
          // R3: Unit counts changed → re-derive from existing mrpStrip
          (changes.unitsPerStrip !== undefined || changes.stripsPerBox !== undefined) &&
          (next.mrpStrip ?? 0) > 0
        ) {
          const strip = next.mrpStrip ?? 0;
          next.mrpTablet = Number((strip / uPerS).toFixed(2));
          next.mrpBox = Number((strip * sPerB).toFixed(2));
        }

        return next;
      }),
    );
  };

  const save = async () => {
    setIsSaving(true);

    try {
      const cleanInvoiceDate = normalizeDateInput(header.invoiceDate) || getTodayStr();
      const invoice: ParsedPurchaseInvoice = {
        ...(route.params.invoice.rawText
          ? {rawText: route.params.invoice.rawText}
          : {}),
        header: {
          ...header,
          invoiceNumber:
            header.invoiceNumber.trim() || `${shopSettings.manualInvoicePrefix}-${Date.now()}`,
          invoiceDate: cleanInvoiceDate,
          totalAmount:
            header.totalAmount ||
            items.reduce((sum, item) => sum + rowAmount(item), 0),
        },
        items: items.map(item => ({
          ...item,
          expiryDate: normalizeDateInput(item.expiryDate),
          amount: item.amount || rowAmount(item),
        })),
      };
      const result = await purchaseInvoiceService.savePurchaseInvoice(invoice);

      const summary = `${result.medicinesAdded} medicine(s) added\n${result.medicinesUpdated} medicine(s) updated\n${result.batchesCreated} batch(es) saved`;
      showLongToast(summary);
      Alert.alert('Stock saved', summary, [
        {
          text: 'View Inventory',
          onPress: () => navigation.navigate('Inventory'),
        },
        {
          text: 'Scan Next Medicine',
          onPress: () => navigation.navigate('AddStock', {startScanner: true}),
        },
      ]);
    } catch (error) {
      showErrorToast(
        error instanceof Error
          ? error.message
          : 'Could not save purchase invoice.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.safeArea}>
        <View style={styles.headerBar}>
          <Pressable
            disabled={isSaving}
            onPress={() => navigation.goBack()}
            style={styles.backButton}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.title}>Check Bill</Text>
          <View style={styles.headerSpacer} />
        </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Supplier Bill</Text>
          <Field
            label="Supplier Name *"
            onChangeText={distributorName => updateHeader({distributorName})}
            placeholder="Maheshwara Medical Distributors"
            value={header.distributorName}
          />
          <Field
            label="Bill Number"
            onChangeText={invoiceNumber => updateHeader({invoiceNumber})}
            placeholder="Optional, e.g. INV-1027"
            value={header.invoiceNumber}
          />
          <Field
            label="Bill Date"
            onChangeText={invoiceDate =>
              updateHeader({invoiceDate: normalizeDateInput(invoiceDate)})
            }
            placeholder="YYYY-MM-DD or 07/30"
            value={header.invoiceDate || getTodayStr()}
          />
          <Field
            label="Supplier GST"
            onChangeText={distributorGstNumber =>
              updateHeader({distributorGstNumber})
            }
            placeholder="GSTIN if available"
            value={header.distributorGstNumber}
          />
          <Field
            label="Phone"
            onChangeText={distributorPhone =>
              updateHeader({distributorPhone})
            }
            placeholder="Supplier phone number"
            value={header.distributorPhone}
          />
          <Field
            label="DL Number"
            onChangeText={dlNumber => updateHeader({dlNumber})}
            placeholder="DL number if available"
            value={header.dlNumber}
          />
          <Field
            keyboardType="decimal-pad"
            label="Bill Total"
            onChangeText={value => updateHeader({totalAmount: numberFromText(value)})}
            placeholder="0.00"
            value={String(header.totalAmount)}
          />
        </View>

        <Text style={styles.itemsTitle}>Medicines ({items.length})</Text>
        {items.map((item, index) => {
          const isItemExpanded =
            expandedItemIds.length === 0
              ? index === 0
              : expandedItemIds.includes(item.localId);

          return (
          <View key={item.localId} style={styles.itemCard}>
            <View style={styles.itemHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{expanded: isItemExpanded}}
                disabled={isSaving}
                onPress={() => toggleItem(item.localId)}
                style={styles.itemHeadingButton}>
                <Text style={styles.itemTitle}>
                  {item.productName.trim() || `Medicine ${index + 1}`}
                </Text>
                <Text numberOfLines={1} style={styles.itemSummary}>
                  {item.qty} box{item.qty === 1 ? '' : 'es'} · {item.expiryDate || 'Expiry not set'}
                </Text>
              </Pressable>
              <View style={styles.itemActions}>
                <Text style={styles.editText}>{isItemExpanded ? 'Hide' : 'Edit'}</Text>
              <Pressable
                disabled={isSaving || items.length === 1}
                onPress={() => {
                  setItems(current =>
                    current.filter(row => row.localId !== item.localId),
                  );
                  setExpandedItemIds(current =>
                    current.filter(id => id !== item.localId),
                  );
                }}>
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
              </View>
            </View>
            {isItemExpanded ? <View style={styles.itemContent}>
            <Field
              label="Medicine Name *"
              onChangeText={productName =>
                updateItem(item.localId, {productName})
              }
              placeholder="Dolo 650 / L Hist"
              value={item.productName}
            />
            <Field
              keyboardType="number-pad"
              label="Barcode (EAN / UPC)"
              onChangeText={barcode => updateItem(item.localId, {barcode})}
              placeholder="8902269511407"
              value={item.barcode ?? ''}
            />
            <CategoryPicker
              categoryId={item.categoryId}
              categoryName={item.categoryName}
              disabled={isSaving}
              onChange={category =>
                updateItem(item.localId, {
                  categoryId: category.categoryId,
                  categoryName: category.categoryName,
                })
              }
            />
            <Field
              label="Rack / Place"
              onChangeText={locationName =>
                updateItem(item.localId, {locationName})
              }
              placeholder="Rack A2 / Fridge Top / Counter Drawer"
              value={item.locationName ?? ''}
            />
            <Text style={styles.label}>Type</Text>
            <View style={styles.choiceRow}>
              {MEDICINE_TYPES.map(type => {
                const selected = (item.medicineType ?? 'branded') === type;
                return (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSaving}
                    key={type}
                    onPress={() => updateItem(item.localId, {medicineType: type})}
                    style={[
                      styles.choiceChip,
                      selected && styles.choiceChipSelected,
                    ]}>
                    <Text
                      style={[
                        styles.choiceText,
                        selected && styles.choiceTextSelected,
                      ]}>
                      {type === 'generic' ? 'Generic' : 'Branded'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Storage</Text>
            <View style={styles.choiceRow}>
              {STORAGE_TAGS.map(tag => {
                const tags = item.storageTags ?? [];
                const selected = tags.includes(tag);
                return (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSaving}
                    key={tag}
                    onPress={() =>
                      updateItem(item.localId, {
                        storageTags: selected
                          ? tags.filter(value => value !== tag)
                          : [...tags, tag],
                      })
                    }
                    style={[
                      styles.choiceChip,
                      selected && styles.choiceChipSelected,
                    ]}>
                    <Text
                      style={[
                        styles.choiceText,
                        selected && styles.choiceTextSelected,
                      ]}>
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Field
              label="Generic / Salt"
              onChangeText={genericName =>
                updateItem(item.localId, {genericName})
              }
              placeholder="Paracetamol 650mg"
              value={item.genericName}
            />
            <Field
              label="Company"
              onChangeText={manufacturer =>
                updateItem(item.localId, {manufacturer})
              }
              placeholder="Sun Pharma / Cipla"
              value={item.manufacturer ?? ''}
            />
            <View style={styles.row}>
              <View style={styles.column}>
                <Field
                  helperText="Example: 10 tablets per strip, 10 strips per box"
                  label="Pack"
                  onChangeText={pack => updateItem(item.localId, {pack})}
                  placeholder="10 tablets per strip"
                  value={item.pack}
                />
              </View>
              <View style={styles.column}>
                <Field
                  label="Batch Number"
                  onChangeText={batchNo =>
                    updateItem(item.localId, {batchNo})
                  }
                  placeholder="LHT26002RH"
                  value={item.batchNo}
                />
              </View>
            </View>
            {/* R5: Pack Conversion helper note */}
            <Text style={styles.subSectionTitle}>Pack & Stock</Text>
            <Text style={styles.packHelperNote}>
              Fill the Pack field above first — Strips per Box and Tablets per Strip will auto-fill.
            </Text>
            <View style={styles.row}>
              <View style={styles.column}>
                <Field
                  helperText="Example: 10 strips in one box"
                  keyboardType="number-pad"
                  label="Strips in 1 Box"
                  onChangeText={value =>
                    updateItem(item.localId, {
                      stripsPerBox: Math.max(
                        1,
                        Math.trunc(numberFromText(value)),
                      ),
                    })
                  }
                  placeholder="10"
                  value={String(item.stripsPerBox || 1)}
                />
              </View>
              <View style={styles.column}>
                <Field
                  helperText="Example: 10 tablets in one strip"
                  keyboardType="number-pad"
                  label="Tablets in 1 Strip"
                  onChangeText={value =>
                    updateItem(item.localId, {
                      unitsPerStrip: Math.max(
                        1,
                        Math.trunc(numberFromText(value)),
                      ),
                    })
                  }
                  placeholder="10"
                  value={String(item.unitsPerStrip || 1)}
                />
              </View>
            </View>
            <View style={styles.row}>
              <View style={styles.column}>
                <Field
                  keyboardType="number-pad"
                  label="Extra Strips"
                  onChangeText={value =>
                    updateItem(item.localId, {
                      extraStrips: Math.trunc(numberFromText(value)),
                    })
                  }
                  placeholder="0"
                  value={String(item.extraStrips ?? 0)}
                />
              </View>
              <View style={styles.column}>
                <Field
                  keyboardType="number-pad"
                  label="Loose"
                  onChangeText={value =>
                    updateItem(item.localId, {
                      looseQty: Math.trunc(numberFromText(value)),
                    })
                  }
                  placeholder="0"
                  value={String(item.looseQty ?? 0)}
                />
              </View>
            </View>
            <View style={styles.previewCard}>
              <Text style={styles.previewLabel}>Total Stock</Text>
              <Text style={styles.previewValue}>
                {formatStockDisplay(
                  itemTotalStock(item),
                  item.unitsPerStrip,
                  item.stripsPerBox,
                )}{' '}
                ({itemTotalStock(item)} loose)
              </Text>
            </View>
            <View style={styles.row}>
              <View style={styles.column}>
                <Field
                  label="Expiry"
                  onChangeText={expiryDate =>
                    updateItem(item.localId, {
                      expiryDate: normalizeDateInput(expiryDate),
                    })
                  }
                  placeholder="YYYY-MM-DD or 07/30"
                  value={item.expiryDate}
                />
              </View>
              <View style={styles.column}>
                <Field
                  keyboardType="number-pad"
                  label="Boxes"
                  onChangeText={value =>
                    updateItem(item.localId, {
                      qty: Math.trunc(numberFromText(value)),
                    })
                  }
                  placeholder="10"
                  value={String(item.qty)}
                />
              </View>
              <View style={styles.column}>
                <Field
                  keyboardType="number-pad"
                  label="Free Boxes"
                  onChangeText={value =>
                    updateItem(item.localId, {
                      freeQty: Math.trunc(numberFromText(value)),
                    })
                  }
                  placeholder="0"
                  value={String(item.freeQty)}
                />
              </View>
            </View>
            <View style={styles.row}>
              <View style={styles.column}>
                <Field
                  keyboardType="decimal-pad"
                  label="Buy Rate"
                  onChangeText={value =>
                    updateItem(item.localId, {rate: numberFromText(value)})
                  }
                  placeholder="6.50"
                  value={String(item.rate)}
                />
              </View>
              <View style={styles.column}>
                {/* R4: Improved Amount helper text */}
                <Field
                  keyboardType="decimal-pad"
                  label="Total Amount"
                  onChangeText={value =>
                    updateItem(item.localId, {amount: numberFromText(value)})
                  }
                  helperText="Auto-calculated from Qty × Rate — enter Rate above"
                  placeholder="0.00"
                  value={String(item.amount || rowAmount(item))}
                />
              </View>
              <View style={styles.column}>
                <Field
                  keyboardType="decimal-pad"
                  label="Default Selling Price"
                  onChangeText={value =>
                    updateItem(item.localId, {mrp: numberFromText(value)})
                  }
                  placeholder="89.00"
                  value={textNumber(item.mrp)}
                />
              </View>
            </View>
            <Text style={styles.subSectionTitle}>Selling Prices</Text>
            <View style={styles.row}>
              <View style={styles.column}>
                {/* R2: mrpBox auto-fills from mrpStrip × stripsPerBox */}
                <Field
                  helperText="Auto-fills from Strip MRP × Strips per Box"
                  keyboardType="decimal-pad"
                  label="MRP per Box ₹"
                  onChangeText={value =>
                    updateItem(item.localId, {mrpBox: numberFromText(value)})
                  }
                  placeholder="890.00"
                  value={textNumber(item.mrpBox)}
                />
              </View>
              <View style={styles.column}>
                {/* R2: mrpStrip → triggers tablet + box derivation */}
                <Field
                  helperText="Auto-fills Tablet and Box MRP when changed"
                  keyboardType="decimal-pad"
                  label="MRP per Strip ₹"
                  onChangeText={value =>
                    updateItem(item.localId, {mrpStrip: numberFromText(value)})
                  }
                  placeholder="89.00"
                  value={textNumber(item.mrpStrip)}
                />
              </View>
            </View>
            {/* R2: mrpTablet change triggers chain: strip → box */}
            <Field
              helperText="Auto-fills from MRP per Strip ÷ Tablets per Strip"
              keyboardType="decimal-pad"
              label="MRP per Tablet / Loose ₹"
              onChangeText={value =>
                updateItem(item.localId, {mrpTablet: numberFromText(value)})
              }
              placeholder="8.90"
              value={textNumber(item.mrpTablet)}
            />
            <Field
              label="Label Notes"
              onChangeText={labelNotes =>
                updateItem(item.localId, {labelNotes})
              }
              placeholder="Optional note for shelf label"
              value={item.labelNotes ?? ''}
            />
            </View> : null}
          </View>
          );
        })}

        <Pressable
          disabled={isSaving}
          onPress={() => {
            const nextItem = emptyItem(shopSettings);
            setItems(current => [...current, nextItem]);
            setExpandedItemIds(current => [
              ...(current.length > 0 ? current : [items[0]?.localId].filter(
                (id): id is string => Boolean(id),
              )),
              nextItem.localId,
            ]);
          }}
          style={styles.addButton}>
          <Text style={styles.addButtonText}>+ Add another medicine</Text>
        </Pressable>
      </ScrollView>

      <View style={styles.saveBar}>
        <Pressable disabled={isSaving} onPress={save} style={styles.saveButton}>
          {isSaving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
          <Text style={styles.saveButtonText}>Save Stock</Text>
          )}
        </Pressable>
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F5F9FC',
    flex: 1,
  },
  headerBar: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DDE7EF',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 60,
    paddingHorizontal: 12,
  },
  backButton: {
    justifyContent: 'center',
    minHeight: 48,
    width: 64,
  },
  backText: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '800',
  },
  title: {
    color: '#102A43',
    flex: 1,
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
  },
  headerSpacer: {
    width: 64,
  },
  content: {
    padding: 14,
    paddingBottom: 112,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  sectionTitle: {
    color: '#102A43',
    fontSize: 18,
    fontWeight: '900',
  },
  field: {
    marginTop: 10,
  },
  label: {
    color: '#334155',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 5,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 10,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 15,
    minHeight: 48,
    paddingHorizontal: 10,
  },
  helperText: {
    color: '#64748B',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 5,
  },
  itemsTitle: {
    color: '#102A43',
    fontSize: 19,
    fontWeight: '900',
    marginBottom: 8,
    marginTop: 18,
  },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
    padding: 14,
  },
  itemHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  itemHeadingButton: {flex: 1, paddingRight: 10},
  itemActions: {alignItems: 'flex-end', flexDirection: 'row', gap: 10},
  itemTitle: {
    color: '#1565C0',
    fontSize: 17,
    fontWeight: '900',
  },
  itemSummary: {color: '#64748B', fontSize: 12, marginTop: 3},
  editText: {color: '#166534', fontSize: 13, fontWeight: '900'},
  itemContent: {borderTopColor: '#E2E8F0', borderTopWidth: 1, marginTop: 12, paddingTop: 2},
  subSectionTitle: {
    color: '#1B5E20',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 14,
  },
  packHelperNote: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
    marginBottom: 2,
    fontStyle: 'italic',
  },
  deleteText: {
    color: '#B91C1C',
    fontSize: 15,
    fontWeight: '900',
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  column: {
    flex: 1,
  },
  choiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  choiceChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  choiceChipSelected: {
    backgroundColor: '#E8F5E9',
    borderColor: '#16803C',
  },
  choiceText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '800',
  },
  choiceTextSelected: {
    color: '#1B5E20',
  },
  previewCard: {
    backgroundColor: '#F1F8F1',
    borderColor: '#C8DFC8',
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 12,
    padding: 12,
  },
  previewLabel: {
    color: '#4A6741',
    fontSize: 13,
    fontWeight: '800',
  },
  previewValue: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '900',
    marginTop: 3,
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    borderColor: '#1565C0',
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 52,
  },
  addButtonText: {
    color: '#1565C0',
    fontSize: 17,
    fontWeight: '900',
  },
  saveBar: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#DDE7EF',
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    padding: 12,
    paddingBottom: Platform.OS === 'android' ? 24 : 12,
    position: 'absolute',
    right: 0,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: '#16803C',
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 58,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
});
