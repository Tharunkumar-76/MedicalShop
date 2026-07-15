import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';

import {CategoryPicker} from './CategoryPicker';
import {MEDICINE_TYPES, STORAGE_TAGS} from './MetadataChips';
import type {MedicineType, StorageTag} from '../types';
import {formatStockDisplay, stockBreakdownToBaseUnits} from '../utils/helpers';

export interface MedicineDraft {
  batch_no: string;
  composition: string;
  expiry_date: string;
  generic_name: string;
  manufacturer: string;
  mrp: string;
  name: string;
  purchase_price: string;
  currentStockBaseUnits?: string;
  stock_boxes?: string;
  stock_strips?: string;
  stock_loose?: string;
  mrp_box?: string;
  mrp_strip?: string;
  mrp_tablet?: string;
  strips_per_box?: string;
  units_per_strip?: string;
  barcode?: string;
  categoryId?: string;
  categoryName?: string;
  locationName?: string;
  medicineType?: MedicineType;
  storageTags?: StorageTag[];
  labelNotes?: string;
  reorderPointBaseUnits?: string;
  preferredReorderBaseUnits?: string;
  preferredSupplierName?: string;
  reorderNotes?: string;
  reorder_boxes?: string;
  reorder_strips?: string;
  reorder_loose?: string;
  usual_order_boxes?: string;
  usual_order_strips?: string;
  usual_order_loose?: string;
}

interface MedicineEditFormProps {
  disabled?: boolean;
  onChange: (changes: Partial<MedicineDraft>) => void;
  value: MedicineDraft;
}

interface FieldProps {
  helperText?: string;
  keyboardType?: 'default' | 'decimal-pad' | 'number-pad';
  label: string;
  multiline?: boolean;
  onChangeText: (value: string) => void;
  placeholder?: string;
  value: string;
}

function asPositiveInt(value: string | undefined, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : fallback;
}

function asPackInt(value: string | undefined): number {
  return Math.max(1, asPositiveInt(value, 1));
}

function moneyRound(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function Field({
  helperText,
  keyboardType = 'default',
  label,
  multiline = false,
  onChangeText,
  placeholder,
  value,
}: FieldProps): React.JSX.Element {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#7B8794"
        style={[styles.input, multiline && styles.multiline]}
        value={value}
      />
      {helperText ? <Text style={styles.helperText}>{helperText}</Text> : null}
    </View>
  );
}

function FormSection({
  children,
  isOpen,
  onPress,
  summary,
  title,
}: {
  children: React.ReactNode;
  isOpen: boolean;
  onPress: () => void;
  summary: string;
  title: string;
}): React.JSX.Element {
  return (
    <View style={styles.formSection}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{expanded: isOpen}}
        onPress={onPress}
        style={styles.sectionTrigger}>
        <View style={styles.sectionCopy}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text numberOfLines={1} style={styles.sectionSummary}>{summary}</Text>
        </View>
        <Text style={styles.sectionAction}>{isOpen ? 'Hide' : 'Edit'}</Text>
      </Pressable>
      {isOpen ? <View style={styles.sectionContent}>{children}</View> : null}
    </View>
  );
}

export function MedicineEditForm({
  disabled = false,
  onChange,
  value,
}: MedicineEditFormProps): React.JSX.Element {
  const [openSections, setOpenSections] = useState({
    medicine: true,
    location: false,
    pricing: true,
    reorder: false,
    stock: true,
    tracking: false,
  });
  const stripsPerBox = asPackInt(value.strips_per_box);
  const unitsPerStrip = asPackInt(value.units_per_strip);
  const stockTotal = stockBreakdownToBaseUnits(
    {
      boxes: asPositiveInt(value.stock_boxes),
      strips: asPositiveInt(value.stock_strips),
      loose: asPositiveInt(value.stock_loose),
    },
    unitsPerStrip,
    stripsPerBox,
  );
  const reorderTotal = stockBreakdownToBaseUnits(
    {
      boxes: asPositiveInt(value.reorder_boxes),
      strips: asPositiveInt(value.reorder_strips),
      loose: asPositiveInt(value.reorder_loose),
    },
    unitsPerStrip,
    stripsPerBox,
  );
  const usualOrderTotal = stockBreakdownToBaseUnits(
    {
      boxes: asPositiveInt(value.usual_order_boxes),
      strips: asPositiveInt(value.usual_order_strips),
      loose: asPositiveInt(value.usual_order_loose),
    },
    unitsPerStrip,
    stripsPerBox,
  );

  const handleFieldChange = (field: keyof MedicineDraft, text: string) => {
    const changes: Partial<MedicineDraft> = {[field]: text};

    const nextStripsPerBox = asPackInt(
      field === 'strips_per_box' ? text : value.strips_per_box,
    );
    const nextUnitsPerStrip = asPackInt(
      field === 'units_per_strip' ? text : value.units_per_strip,
    );

    if (field === 'mrp_box' && text) {
      const boxPrice = Number(text);
      if (boxPrice > 0) {
        const strip = boxPrice / nextStripsPerBox;
        changes.mrp_strip = moneyRound(strip);
        changes.mrp_tablet = moneyRound(strip / nextUnitsPerStrip);
      }
    } else if (field === 'mrp_strip' && text) {
      const stripPrice = Number(text);
      if (stripPrice > 0) {
        changes.mrp_tablet = moneyRound(stripPrice / nextUnitsPerStrip);
        changes.mrp_box = moneyRound(stripPrice * nextStripsPerBox);
        changes.mrp = moneyRound(stripPrice);
      }
    } else if (field === 'mrp_tablet' && text) {
      const loosePrice = Number(text);
      if (loosePrice > 0) {
        const strip = loosePrice * nextUnitsPerStrip;
        changes.mrp_strip = moneyRound(strip);
        changes.mrp_box = moneyRound(strip * nextStripsPerBox);
        changes.mrp = moneyRound(strip);
      }
    }

    const stockFields: Array<keyof MedicineDraft> = [
      'stock_boxes',
      'stock_strips',
      'stock_loose',
      'strips_per_box',
      'units_per_strip',
    ];
    const reorderFields: Array<keyof MedicineDraft> = [
      'reorder_boxes',
      'reorder_strips',
      'reorder_loose',
      'strips_per_box',
      'units_per_strip',
    ];
    const orderFields: Array<keyof MedicineDraft> = [
      'usual_order_boxes',
      'usual_order_strips',
      'usual_order_loose',
      'strips_per_box',
      'units_per_strip',
    ];

    if (stockFields.includes(field)) {
      changes.currentStockBaseUnits = String(
        stockBreakdownToBaseUnits(
          {
            boxes: asPositiveInt(
              field === 'stock_boxes' ? text : value.stock_boxes,
            ),
            strips: asPositiveInt(
              field === 'stock_strips' ? text : value.stock_strips,
            ),
            loose: asPositiveInt(
              field === 'stock_loose' ? text : value.stock_loose,
            ),
          },
          nextUnitsPerStrip,
          nextStripsPerBox,
        ),
      );
    }

    if (reorderFields.includes(field)) {
      changes.reorderPointBaseUnits = String(
        stockBreakdownToBaseUnits(
          {
            boxes: asPositiveInt(
              field === 'reorder_boxes' ? text : value.reorder_boxes,
            ),
            strips: asPositiveInt(
              field === 'reorder_strips' ? text : value.reorder_strips,
            ),
            loose: asPositiveInt(
              field === 'reorder_loose' ? text : value.reorder_loose,
            ),
          },
          nextUnitsPerStrip,
          nextStripsPerBox,
        ),
      );
    }

    if (orderFields.includes(field)) {
      changes.preferredReorderBaseUnits = String(
        stockBreakdownToBaseUnits(
          {
            boxes: asPositiveInt(
              field === 'usual_order_boxes' ? text : value.usual_order_boxes,
            ),
            strips: asPositiveInt(
              field === 'usual_order_strips'
                ? text
                : value.usual_order_strips,
            ),
            loose: asPositiveInt(
              field === 'usual_order_loose' ? text : value.usual_order_loose,
            ),
          },
          nextUnitsPerStrip,
          nextStripsPerBox,
        ),
      );
    }

    onChange(changes);
  };

  const toggleSection = (section: keyof typeof openSections) => {
    setOpenSections(current => ({...current, [section]: !current[section]}));
  };

  return (
    <View pointerEvents={disabled ? 'none' : 'auto'} style={styles.form}>
      <View style={styles.formIntro}>
        <Text style={styles.formIntroTitle}>Edit medicine</Text>
        <Text style={styles.formIntroText}>
          Open only the section you need. Stock totals and selling prices update as you type.
        </Text>
      </View>
      <FormSection
        isOpen={openSections.medicine}
        onPress={() => toggleSection('medicine')}
        summary={value.generic_name || value.composition || 'Name, salt and company'}
        title="Medicine details">
      <Field
        label="Medicine Name *"
        onChangeText={name => handleFieldChange('name', name)}
        placeholder="Dolo 650 / L Hist"
        value={value.name}
      />
      <Field
        keyboardType="number-pad"
        label="Barcode"
        onChangeText={barcode => handleFieldChange('barcode', barcode)}
        placeholder="8901234567890"
        value={value.barcode ?? ''}
      />
      <Field
        label="Generic / Salt"
        onChangeText={generic_name =>
          handleFieldChange('generic_name', generic_name)
        }
        placeholder="Paracetamol"
        value={value.generic_name}
      />
      <Field
        label="Salt / Strength"
        multiline
        onChangeText={composition => handleFieldChange('composition', composition)}
        placeholder="Paracetamol 650mg"
        value={value.composition}
      />
      <Field
        label="Company"
        onChangeText={manufacturer =>
          handleFieldChange('manufacturer', manufacturer)
        }
        placeholder="Sun Pharma / Cipla"
        value={value.manufacturer}
      />
      </FormSection>

      <FormSection
        isOpen={openSections.location}
        onPress={() => toggleSection('location')}
        summary={value.locationName || value.categoryName || 'Category, rack and label'}
        title="Shelf & labels">
      <CategoryPicker
        categoryId={value.categoryId}
        categoryName={value.categoryName}
        disabled={disabled}
        onChange={category =>
          onChange({
            categoryId: category.categoryId,
            categoryName: category.categoryName,
          })
        }
      />
      <Field
        helperText="Use the same rack names every time"
        label="Rack / Place"
        onChangeText={locationName =>
          handleFieldChange('locationName', locationName)
        }
        placeholder="Rack A2 / Fridge Top / Counter Drawer"
        value={value.locationName ?? ''}
      />
      <Text style={styles.label}>Type</Text>
      <View style={styles.chipRow}>
        {MEDICINE_TYPES.map(type => {
          const selected = (value.medicineType ?? 'branded') === type;
          return (
            <Pressable
              accessibilityRole="button"
              disabled={disabled}
              key={type}
              onPress={() => onChange({medicineType: type})}
              style={[styles.chip, selected && styles.chipSelected]}>
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {type === 'generic' ? 'Generic' : 'Branded'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>Storage</Text>
      <View style={styles.chipRow}>
        {STORAGE_TAGS.map(tag => {
          const tags = value.storageTags ?? [];
          const selected = tags.includes(tag);
          return (
            <Pressable
              accessibilityRole="button"
              disabled={disabled}
              key={tag}
              onPress={() =>
                onChange({
                  storageTags: selected
                    ? tags.filter(current => current !== tag)
                    : [...tags, tag],
                })
              }
              style={[styles.chip, selected && styles.chipSelected]}>
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {tag}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Field
        label="Label Notes"
        onChangeText={labelNotes => handleFieldChange('labelNotes', labelNotes)}
        placeholder="Optional note for shelf label"
        value={value.labelNotes ?? ''}
      />
      </FormSection>

      <FormSection
        isOpen={openSections.pricing}
        onPress={() => toggleSection('pricing')}
        summary={`${stripsPerBox} strips/box · ${unitsPerStrip} units/strip`}
        title="Pack & selling price">
      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            helperText="Example: 10 strips in one box"
            keyboardType="number-pad"
            label="Strips in 1 Box"
            onChangeText={val => handleFieldChange('strips_per_box', val)}
            placeholder="10"
            value={value.strips_per_box ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            helperText="Example: 10 tablets in one strip"
            keyboardType="number-pad"
            label="Tablets in 1 Strip"
            onChangeText={val => handleFieldChange('units_per_strip', val)}
            placeholder="10"
            value={value.units_per_strip ?? ''}
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            helperText="Leave blank if not sold by box"
            keyboardType="decimal-pad"
            label="MRP per Box ₹"
            onChangeText={val => handleFieldChange('mrp_box', val)}
            placeholder="890.00"
            value={value.mrp_box ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            helperText="Common selling price"
            keyboardType="decimal-pad"
            label="MRP per Strip ₹"
            onChangeText={val => handleFieldChange('mrp_strip', val)}
            placeholder="89.00"
            value={value.mrp_strip ?? ''}
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            helperText="Loose tablet/capsule price"
            keyboardType="decimal-pad"
            label="MRP per Loose ₹"
            onChangeText={val => handleFieldChange('mrp_tablet', val)}
            placeholder="8.90"
            value={value.mrp_tablet ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            keyboardType="decimal-pad"
            label="Default Selling Price"
            onChangeText={mrp => handleFieldChange('mrp', mrp)}
            placeholder="89.00"
            value={value.mrp}
          />
        </View>
      </View>
      </FormSection>

      <FormSection
        isOpen={openSections.stock}
        onPress={() => toggleSection('stock')}
        summary={formatStockDisplay(stockTotal, unitsPerStrip, stripsPerBox)}
        title="Stock & buy price">
      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            keyboardType="decimal-pad"
            label="Buy Price"
            onChangeText={purchase_price =>
              handleFieldChange('purchase_price', purchase_price)
            }
            placeholder="6.50"
            value={value.purchase_price}
          />
        </View>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Boxes"
            onChangeText={stock_boxes =>
              handleFieldChange('stock_boxes', stock_boxes)
            }
            placeholder="1"
            value={value.stock_boxes ?? ''}
          />
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Extra Strips"
            onChangeText={stock_strips =>
              handleFieldChange('stock_strips', stock_strips)
            }
            placeholder="0"
            value={value.stock_strips ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Loose"
            onChangeText={stock_loose =>
              handleFieldChange('stock_loose', stock_loose)
            }
            placeholder="0"
            value={value.stock_loose ?? ''}
          />
        </View>
      </View>
      <View style={styles.previewCard}>
        <Text style={styles.previewLabel}>Total Stock</Text>
        <Text style={styles.previewValue}>
          {formatStockDisplay(stockTotal, unitsPerStrip, stripsPerBox)} (
          {stockTotal} loose)
        </Text>
      </View>
      </FormSection>

      <FormSection
        isOpen={openSections.reorder}
        onPress={() => toggleSection('reorder')}
        summary={
          usualOrderTotal > 0
            ? `Order ${formatStockDisplay(usualOrderTotal, unitsPerStrip, stripsPerBox)}`
            : 'Set alert level and usual order'
        }
        title="Reorder plan">
      <Text style={styles.helperText}>
        Set when the app should remind you to buy this medicine again.
      </Text>
      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Alert Boxes"
            onChangeText={reorder_boxes =>
              handleFieldChange('reorder_boxes', reorder_boxes)
            }
            placeholder="1"
            value={value.reorder_boxes ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Alert Strips"
            onChangeText={reorder_strips =>
              handleFieldChange('reorder_strips', reorder_strips)
            }
            placeholder="0"
            value={value.reorder_strips ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Alert Loose"
            onChangeText={reorder_loose =>
              handleFieldChange('reorder_loose', reorder_loose)
            }
            placeholder="0"
            value={value.reorder_loose ?? ''}
          />
        </View>
      </View>
      <View style={styles.previewCard}>
        <Text style={styles.previewLabel}>Alert When Stock Reaches</Text>
        <Text style={styles.previewValue}>
          {reorderTotal > 0
            ? `${formatStockDisplay(reorderTotal, unitsPerStrip, stripsPerBox)} (${reorderTotal} loose)`
            : 'Not set'}
        </Text>
      </View>
      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Usual Order Boxes"
            onChangeText={usual_order_boxes =>
              handleFieldChange('usual_order_boxes', usual_order_boxes)
            }
            placeholder="1"
            value={value.usual_order_boxes ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Order Strips"
            onChangeText={usual_order_strips =>
              handleFieldChange('usual_order_strips', usual_order_strips)
            }
            placeholder="0"
            value={value.usual_order_strips ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Field
            keyboardType="number-pad"
            label="Order Loose"
            onChangeText={usual_order_loose =>
              handleFieldChange('usual_order_loose', usual_order_loose)
            }
            placeholder="0"
            value={value.usual_order_loose ?? ''}
          />
        </View>
      </View>
      <View style={styles.previewCard}>
        <Text style={styles.previewLabel}>Usual Order Quantity</Text>
        <Text style={styles.previewValue}>
          {usualOrderTotal > 0
            ? `${formatStockDisplay(usualOrderTotal, unitsPerStrip, stripsPerBox)} (${usualOrderTotal} loose)`
            : 'Not set'}
        </Text>
      </View>
      <Field
        label="Usual Supplier"
        onChangeText={preferredSupplierName =>
          handleFieldChange('preferredSupplierName', preferredSupplierName)
        }
        placeholder="Maheshwara Medical Distributors"
        value={value.preferredSupplierName ?? ''}
      />
      <Field
        label="Order Notes"
        multiline
        onChangeText={reorderNotes => handleFieldChange('reorderNotes', reorderNotes)}
        placeholder="Optional note for reorder"
        value={value.reorderNotes ?? ''}
      />
      </FormSection>

      <FormSection
        isOpen={openSections.tracking}
        onPress={() => toggleSection('tracking')}
        summary={value.expiry_date ? `Expiry ${value.expiry_date}` : 'Batch and expiry'}
        title="Batch tracking">
      <View style={styles.row}>
        <View style={styles.column}>
          <Field
            label="Batch Number"
            onChangeText={batch_no => handleFieldChange('batch_no', batch_no)}
            placeholder="LHT26002RH"
            value={value.batch_no}
          />
        </View>
        <View style={styles.column}>
          <Field
            label="Expiry"
            onChangeText={expiry_date =>
              handleFieldChange('expiry_date', expiry_date)
            }
            placeholder="YYYY-MM-DD or 07/30"
            value={value.expiry_date}
          />
        </View>
      </View>
      </FormSection>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
  },
  formIntro: {
    backgroundColor: '#F0FDF4',
    borderRadius: 13,
    marginBottom: 10,
    padding: 13,
  },
  formIntroTitle: {color: '#166534', fontSize: 17, fontWeight: '900'},
  formIntroText: {color: '#3F6212', fontSize: 13, lineHeight: 18, marginTop: 3},
  formSection: {
    borderBottomColor: '#E2E8F0',
    borderBottomWidth: 1,
  },
  sectionTrigger: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 68,
    paddingHorizontal: 4,
  },
  sectionCopy: {flex: 1, paddingRight: 10},
  sectionTitle: {color: '#102A43', fontSize: 16, fontWeight: '900'},
  sectionSummary: {color: '#64748B', fontSize: 13, marginTop: 3},
  sectionAction: {color: '#166534', fontSize: 13, fontWeight: '900'},
  sectionContent: {paddingBottom: 17, paddingHorizontal: 4},
  label: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 12,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 9,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  helperText: {
    color: '#64748B',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 5,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    flex: 1,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  chip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  chipSelected: {
    backgroundColor: '#E8F5E9',
    borderColor: '#16803C',
  },
  chipText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '800',
  },
  chipTextSelected: {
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
});
