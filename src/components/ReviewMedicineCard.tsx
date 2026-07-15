import React, {useEffect, useRef, useState} from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {medicineService} from '../services/medicineService';
import type {EditableMedicineRow} from '../types';
import {normalizeDateInput} from '../utils/helpers';

interface ReviewMedicineCardProps {
  disabled?: boolean;
  index: number;
  item: EditableMedicineRow;
  onChange: (changes: Partial<EditableMedicineRow>) => void;
  onDelete: () => void;
}

function parseNumericInput(value: string): number | null {
  if (!value.trim()) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function ReviewMedicineCard({
  disabled = false,
  index,
  item,
  onChange,
  onDelete,
}: ReviewMedicineCardProps): React.JSX.Element {
  const [existingStock, setExistingStock] = useState<number | null>(null);
  const lookupId = useRef(0);

  useEffect(() => {
    const name = item.name.trim();
    lookupId.current += 1;
    const currentLookupId = lookupId.current;
    setExistingStock(null);

    if (name.length < 2) {
      return;
    }

    const timer = setTimeout(() => {
      medicineService
        .searchMedicines(name)
        .then(matches => {
          if (currentLookupId !== lookupId.current) {
            return;
          }

          const normalized = name.toLowerCase();
          const exactMatch = matches.find(
            medicine => medicine.name.trim().toLowerCase() === normalized,
          );
          setExistingStock(exactMatch?.currentStockBaseUnits ?? null);
        })
        .catch(() => {
          if (currentLookupId === lookupId.current) {
            setExistingStock(null);
          }
        });
    }, 300);

    return () => clearTimeout(timer);
  }, [item.name]);

  const changeQuantity = (change: number) => {
    onChange({quantity: Math.max(1, item.quantity + change)});
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.rowNumber}>Medicine {index + 1}</Text>
        <Pressable
          accessibilityLabel={`Delete medicine ${index + 1}`}
          accessibilityRole="button"
          disabled={disabled}
          onPress={onDelete}
          style={styles.deleteButton}>
          <Text style={styles.deleteText}>Delete</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>Brand / Medicine Name *</Text>
      <TextInput
        editable={!disabled}
        onChangeText={name => onChange({name})}
        placeholder="Example: Crocin, Dolo 650"
        placeholderTextColor="#7B8794"
        style={[styles.input, styles.nameInput]}
        value={item.name}
      />
      {existingStock !== null && (
        <View style={styles.stockBadge}>
          <Text style={styles.stockBadgeText}>
            In stock: {existingStock} units
          </Text>
        </View>
      )}

      <Text style={styles.label}>Generic / Composition</Text>
      <TextInput
        editable={!disabled}
        multiline
        onChangeText={composition => onChange({composition})}
        placeholder="Example: Paracetamol 650mg"
        placeholderTextColor="#7B8794"
        style={[styles.input, styles.multilineInput]}
        value={item.composition}
      />

      <Text style={styles.label}>Quantity *</Text>
      <View style={styles.quantityRow}>
        <Pressable
          accessibilityLabel="Decrease quantity"
          disabled={disabled || item.quantity <= 1}
          onPress={() => changeQuantity(-1)}
          style={styles.stepButton}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <TextInput
          editable={!disabled}
          keyboardType="number-pad"
          onChangeText={value =>
            onChange({
              quantity: Math.max(
                0,
                Math.trunc(parseNumericInput(value) ?? 0),
              ),
            })
          }
          style={[styles.input, styles.quantityInput]}
          value={item.quantity > 0 ? String(item.quantity) : ''}
        />
        <Pressable
          accessibilityLabel="Increase quantity"
          disabled={disabled}
          onPress={() => changeQuantity(1)}
          style={styles.stepButton}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
      </View>

      <View style={styles.twoColumnRow}>
        <View style={styles.column}>
          <Text style={styles.label}>Batch No</Text>
          <TextInput
            autoCapitalize="characters"
            editable={!disabled}
            onChangeText={batch_no =>
              onChange({batch_no: batch_no.trim() ? batch_no : null})
            }
            placeholder="LHT26002RH"
            placeholderTextColor="#7B8794"
            style={styles.input}
            value={item.batch_no ?? ''}
          />
        </View>
        <View style={styles.column}>
          <Text style={styles.label}>Expiry Date</Text>
          <TextInput
            editable={!disabled}
            maxLength={10}
            onChangeText={expiry_date =>
              onChange({
                expiry_date: expiry_date.trim()
                  ? normalizeDateInput(expiry_date)
                  : null,
              })
            }
            placeholder="YYYY-MM-DD or 07/30"
            placeholderTextColor="#7B8794"
            style={styles.input}
            value={item.expiry_date ?? ''}
          />
        </View>
      </View>

      <View style={styles.twoColumnRow}>
        <View style={styles.column}>
          <Text style={styles.label}>MRP</Text>
          <View style={styles.currencyInput}>
            <Text style={styles.currencyPrefix}>₹</Text>
            <TextInput
              editable={!disabled}
              keyboardType="decimal-pad"
              onChangeText={value => onChange({mrp: parseNumericInput(value)})}
              placeholder="89.00"
              placeholderTextColor="#7B8794"
              style={styles.currencyTextInput}
              value={item.mrp === null ? '' : String(item.mrp)}
            />
          </View>
        </View>
        <View style={styles.column}>
          <Text style={styles.label}>Purchase Price</Text>
          <View style={styles.currencyInput}>
            <Text style={styles.currencyPrefix}>₹</Text>
            <TextInput
              editable={!disabled}
              keyboardType="decimal-pad"
              onChangeText={value =>
                onChange({purchase_price: parseNumericInput(value)})
              }
              placeholder="6.50"
              placeholderTextColor="#7B8794"
              style={styles.currencyTextInput}
              value={
                item.purchase_price === null
                  ? ''
                  : String(item.purchase_price)
              }
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
    padding: 16,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  rowNumber: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '800',
  },
  deleteButton: {
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 8,
  },
  deleteText: {
    color: '#B91C1C',
    fontSize: 16,
    fontWeight: '700',
  },
  label: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '600',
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
  nameInput: {
    fontSize: 18,
    fontWeight: '700',
  },
  multilineInput: {
    minHeight: 66,
    textAlignVertical: 'top',
  },
  stockBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    borderRadius: 12,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  stockBadgeText: {
    color: '#166534',
    fontSize: 14,
    fontWeight: '700',
  },
  quantityRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  stepButton: {
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    borderRadius: 9,
    height: 50,
    justifyContent: 'center',
    width: 50,
  },
  stepText: {
    color: '#1565C0',
    fontSize: 26,
    fontWeight: '700',
  },
  quantityInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  twoColumnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  column: {
    flex: 1,
  },
  currencyInput: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 50,
    paddingLeft: 12,
  },
  currencyPrefix: {
    color: '#334155',
    fontSize: 17,
    fontWeight: '700',
  },
  currencyTextInput: {
    color: '#102A43',
    flex: 1,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 7,
  },
});
