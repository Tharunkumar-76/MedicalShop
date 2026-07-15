import React, {useState} from 'react';
import {
  ActivityIndicator,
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

import {ReviewMedicineCard} from '../components/ReviewMedicineCard';
import type {RootStackParamList} from '../navigation/types';
import {purchaseService} from '../services/purchaseService';
import type {EditableMedicineRow, ParsedMedicine} from '../types';
import {getTodayStr, isDateStr} from '../utils/helpers';
import {
  showErrorToast,
  showLongToast,
} from '../utils/toast';

type ReviewScreenProps = NativeStackScreenProps<
  RootStackParamList,
  'Review'
>;

let localRowId = 0;

function createRow(item?: ParsedMedicine): EditableMedicineRow {
  localRowId += 1;

  return {
    local_id: `${Date.now()}-${localRowId}`,
    name: item?.name ?? '',
    composition: '',
    quantity: item?.quantity ?? 1,
    batch_no: item?.batch_no ?? null,
    expiry_date: item?.expiry_date ?? null,
    mrp: item?.mrp ?? null,
    purchase_price: item?.purchase_price ?? null,
  };
}

export function ReviewScreen({
  navigation,
  route,
}: ReviewScreenProps): React.JSX.Element {
  const [rows, setRows] = useState<EditableMedicineRow[]>(() =>
    route.params.parsedMedicines.map(createRow),
  );
  const [supplierName, setSupplierName] = useState('');
  const [billDate, setBillDate] = useState(getTodayStr());
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState({current: 0, total: 0});

  const updateRow = (
    localId: string,
    changes: Partial<EditableMedicineRow>,
  ) => {
    setRows(current =>
      current.map(row =>
        row.local_id === localId ? {...row, ...changes} : row,
      ),
    );
  };

  const save = async () => {
    if (rows.length === 0) {
      showErrorToast('Add at least one medicine before saving.');
      return;
    }

    const invalidIndex = rows.findIndex(
      row =>
        !row.name.trim() ||
        !Number.isInteger(row.quantity) ||
        row.quantity <= 0,
    );

    if (invalidIndex >= 0) {
      showErrorToast(
        `Please check row ${invalidIndex + 1} - name and quantity required`,
      );
      return;
    }

    const invalidExpiryIndex = rows.findIndex(
      row => row.expiry_date !== null && !isDateStr(row.expiry_date.trim()),
    );

    if (invalidExpiryIndex >= 0) {
      showErrorToast(
        `Please check row ${invalidExpiryIndex + 1} - expiry must be YYYY-MM-DD`,
      );
      return;
    }

    if (!isDateStr(billDate)) {
      showErrorToast('Please enter bill date as YYYY-MM-DD.');
      return;
    }

    setIsSaving(true);
    setProgress({current: 0, total: rows.length});

    try {
      const result = await purchaseService.saveToInventory(rows, {
        supplierName,
        billDate,
        onProgress: (current, total) => setProgress({current, total}),
      });
      const savedCount = result.added + result.updated;

      if (result.failed > 0) {
        setRows(current =>
          current.filter(row =>
            result.failed_local_ids.includes(row.local_id),
          ),
        );
        showErrorToast(
          `${savedCount} items saved, ${result.failed} failed. Check database setup and retry.`,
        );
        return;
      }

      showLongToast(
        `Added ${result.added} medicines to inventory\n` +
          `${result.updated} medicines updated (already in stock)\n` +
          `${result.skipped} items skipped (incomplete data)`,
      );
      navigation.navigate('MainTabs', {screen: 'Stock'});
    } catch (error) {
      showErrorToast(
        error instanceof Error
          ? error.message
          : 'Could not save inventory. Please retry.',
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
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            disabled={isSaving}
            onPress={() => navigation.goBack()}
            style={styles.backButton}>
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
          <View style={styles.headerTitleRow}>
            <Text style={styles.title}>Review Stock</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{rows.length}</Text>
            </View>
          </View>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <View style={styles.billDetails}>
            <Text style={styles.sectionTitle}>Bill Details</Text>
            <Text style={styles.label}>Supplier Name</Text>
            <TextInput
              editable={!isSaving}
              onChangeText={setSupplierName}
              placeholder="Optional"
              placeholderTextColor="#7B8794"
              style={styles.input}
              value={supplierName}
            />
            <Text style={styles.label}>Bill Date</Text>
            <TextInput
              editable={!isSaving}
              maxLength={10}
              onChangeText={setBillDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#7B8794"
              style={styles.input}
              value={billDate}
            />
          </View>

          {rows.map((row, index) => (
            <ReviewMedicineCard
              disabled={isSaving}
              index={index}
              item={row}
              key={row.local_id}
              onChange={changes => updateRow(row.local_id, changes)}
              onDelete={() =>
                setRows(current =>
                  current.filter(item => item.local_id !== row.local_id),
                )
              }
            />
          ))}

          <Pressable
            accessibilityRole="button"
            disabled={isSaving}
            onPress={() => setRows(current => [...current, createRow()])}
            style={styles.addButton}>
            <Text style={styles.addButtonText}>+ Add Medicine Manually</Text>
          </Pressable>
        </ScrollView>

        <View style={styles.saveBar}>
          <Pressable
            accessibilityRole="button"
            disabled={isSaving}
            onPress={save}
            style={({pressed}) => [
              styles.saveButton,
              isSaving && styles.saveButtonDisabled,
              pressed && styles.saveButtonPressed,
            ]}>
            {isSaving ? (
              <View style={styles.savingContent}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.saveButtonText}>
                  Saving {progress.current} of {progress.total}...
                </Text>
              </View>
            ) : (
              <Text style={styles.saveButtonText}>Save All to Inventory</Text>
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
  header: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#DDE7EF',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 62,
    paddingHorizontal: 12,
  },
  backButton: {
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 64,
  },
  backButtonText: {
    color: '#1565C0',
    fontSize: 16,
    fontWeight: '700',
  },
  headerTitleRow: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  title: {
    color: '#102A43',
    fontSize: 22,
    fontWeight: '800',
  },
  countBadge: {
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    borderRadius: 14,
    justifyContent: 'center',
    marginLeft: 8,
    minHeight: 28,
    minWidth: 28,
    paddingHorizontal: 7,
  },
  countBadgeText: {
    color: '#1565C0',
    fontSize: 15,
    fontWeight: '800',
  },
  headerSpacer: {
    width: 64,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 110,
  },
  billDetails: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
    padding: 16,
  },
  sectionTitle: {
    color: '#102A43',
    fontSize: 18,
    fontWeight: '800',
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
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    borderColor: '#1565C0',
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 54,
  },
  addButtonText: {
    color: '#1565C0',
    fontSize: 17,
    fontWeight: '700',
  },
  saveBar: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#DDE7EF',
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    padding: 12,
    position: 'absolute',
    right: 0,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: '#16803C',
    borderRadius: 11,
    justifyContent: 'center',
    minHeight: 58,
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonPressed: {
    backgroundColor: '#126B32',
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  savingContent: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
});
