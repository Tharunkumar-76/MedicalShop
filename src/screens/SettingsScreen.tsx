import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import {
  DEFAULT_SHOP_SETTINGS,
  type ShopSettings,
} from '../config/settings';
import type {RootStackParamList} from '../navigation/types';
import {settingsService} from '../services/settingsService';
import {useStore} from '../store/useStore';
import {showErrorToast, showSuccessToast} from '../utils/toast';

type SettingsScreenProps = NativeStackScreenProps<RootStackParamList, 'Settings'>;

type SettingsDraft = Omit<
  ShopSettings,
  | 'defaultExpiryWarningDays'
  | 'defaultLowStockThreshold'
  | 'defaultStripsPerBox'
  | 'defaultUnitsPerStrip'
  | 'reorderAnalysisDays'
  | 'reorderLeadTimeDays'
  | 'reorderSafetyStockDays'
> & {
  defaultExpiryWarningDays: string;
  defaultLowStockThreshold: string;
  defaultStripsPerBox: string;
  defaultUnitsPerStrip: string;
  reorderAnalysisDays: string;
  reorderLeadTimeDays: string;
  reorderSafetyStockDays: string;
};

function makeDraft(settings: ShopSettings): SettingsDraft {
  return {
    ...settings,
    defaultExpiryWarningDays: String(settings.defaultExpiryWarningDays),
    defaultLowStockThreshold: String(settings.defaultLowStockThreshold),
    defaultStripsPerBox: String(settings.defaultStripsPerBox),
    defaultUnitsPerStrip: String(settings.defaultUnitsPerStrip),
    reorderAnalysisDays: String(settings.reorderAnalysisDays),
    reorderLeadTimeDays: String(settings.reorderLeadTimeDays),
    reorderSafetyStockDays: String(settings.reorderSafetyStockDays),
  };
}

function Field({
  caption,
  label,
  onChangeText,
  value,
}: {
  caption?: string;
  label: string;
  onChangeText: (value: string) => void;
  value: string;
}): React.JSX.Element {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        onChangeText={onChangeText}
        placeholderTextColor="#94A3B8"
        style={styles.input}
        value={value}
      />
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

function NumberField({
  caption,
  label,
  onChangeText,
  value,
}: {
  caption?: string;
  label: string;
  onChangeText: (value: string) => void;
  value: string;
}): React.JSX.Element {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        keyboardType="number-pad"
        onChangeText={onChangeText}
        placeholder="0"
        placeholderTextColor="#94A3B8"
        style={styles.input}
        value={value}
      />
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

export function SettingsScreen({
  navigation,
}: SettingsScreenProps): React.JSX.Element {
  const shopSettings = useStore(state => state.shopSettings);
  const setShopSettings = useStore(state => state.setShopSettings);
  const syncStatus = useStore(state => state.syncStatus);
  const [draft, setDraft] = useState<SettingsDraft>(() =>
    makeDraft(shopSettings),
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isSaving) {
      setDraft(makeDraft(shopSettings));
    }
  }, [isSaving, shopSettings]);

  const set = (changes: Partial<SettingsDraft>) => {
    setDraft(current => ({...current, ...changes}));
  };

  const save = async () => {
    const parseInteger = (
      value: string,
      label: string,
      minimum: number,
      maximum: number,
    ): number => {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
        throw new Error(`${label} must be a whole number from ${minimum} to ${maximum}.`);
      }
      return parsed;
    };

    let nextSettings: ShopSettings;
    try {
      nextSettings = {
        businessName: draft.businessName,
        defaultExpiryWarningDays: parseInteger(
          draft.defaultExpiryWarningDays,
          'Expiry warning',
          1,
          365,
        ),
        defaultLowStockThreshold: parseInteger(
          draft.defaultLowStockThreshold,
          'Default low-stock level',
          0,
          100000,
        ),
        defaultMedicineType: draft.defaultMedicineType,
        defaultStripsPerBox: parseInteger(
          draft.defaultStripsPerBox,
          'Strips per box',
          1,
          1000,
        ),
        defaultUnitsPerStrip: parseInteger(
          draft.defaultUnitsPerStrip,
          'Tablets per strip',
          1,
          1000,
        ),
        manualInvoicePrefix: draft.manualInvoicePrefix,
        defaultCollectorName: draft.defaultCollectorName,
        reorderAnalysisDays: parseInteger(
          draft.reorderAnalysisDays,
          'Reorder sales window',
          7,
          365,
        ),
        reorderLeadTimeDays: parseInteger(
          draft.reorderLeadTimeDays,
          'Supplier lead time',
          1,
          180,
        ),
        reorderSafetyStockDays: parseInteger(
          draft.reorderSafetyStockDays,
          'Safety stock days',
          1,
          180,
        ),
      };
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : 'Check the settings.');
      return;
    }

    setIsSaving(true);
    try {
      const saved = await settingsService.saveShopSettings(nextSettings);
      setShopSettings(saved);
      showSuccessToast('Settings saved');
      navigation.goBack();
    } catch (error) {
      showErrorToast(
        error instanceof Error ? error.message : 'Could not save settings.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const reset = () => {
    Alert.alert(
      'Restore defaults?',
      'This changes future alerts and new medicine defaults. Existing medicines are not changed.',
      [
        {text: 'Cancel', style: 'cancel'},
        {text: 'Restore', onPress: () => setDraft(makeDraft(DEFAULT_SHOP_SETTINGS))},
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          disabled={isSaving}
          onPress={() => navigation.goBack()}
          style={styles.backButton}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Settings</Text>
          <Text style={styles.headerSubtitle}>Control how your shop works</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.identityCard}>
          <Text style={styles.eyebrow}>Your shop</Text>
          <Text style={styles.identityTitle}>{draft.businessName || 'My Medical Store'}</Text>
          <Text style={styles.identitySubtitle}>
            These choices are shared across alerts and new stock entries.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Store identity</Text>
          <Field
            caption="Shown on the Home screen."
            label="Shop name"
            onChangeText={businessName => set({businessName})}
            value={draft.businessName}
          />
          <Field
            caption="Used when you start a hand-entered purchase bill."
            label="Manual bill prefix"
            onChangeText={manualInvoicePrefix => set({manualInvoicePrefix})}
            value={draft.manualInvoicePrefix}
          />
          <Field
            caption="Added to repayment, return and disposal records."
            label="Default operator / collector"
            onChangeText={defaultCollectorName => set({defaultCollectorName})}
            value={draft.defaultCollectorName}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Alerts & reorders</Text>
          <NumberField
            caption="Used when a medicine has no personal reorder level. Set 0 to alert only when it is out of stock."
            label="Default low-stock level (loose units)"
            onChangeText={defaultLowStockThreshold =>
              set({defaultLowStockThreshold})
            }
            value={draft.defaultLowStockThreshold}
          />
          <NumberField
            caption="Medicines expiring within this many days appear in Need Action."
            label="Expiry warning days"
            onChangeText={defaultExpiryWarningDays =>
              set({defaultExpiryWarningDays})
            }
            value={draft.defaultExpiryWarningDays}
          />
          <NumberField
            caption="Recent sales used to estimate daily demand."
            label="Reorder sales window (days)"
            onChangeText={reorderAnalysisDays => set({reorderAnalysisDays})}
            value={draft.reorderAnalysisDays}
          />
          <View style={styles.twoColumnRow}>
            <View style={styles.column}>
              <NumberField
                label="Lead time days"
                onChangeText={reorderLeadTimeDays => set({reorderLeadTimeDays})}
                value={draft.reorderLeadTimeDays}
              />
            </View>
            <View style={styles.column}>
              <NumberField
                label="Safety days"
                onChangeText={reorderSafetyStockDays => set({reorderSafetyStockDays})}
                value={draft.reorderSafetyStockDays}
              />
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>New medicine defaults</Text>
          <Text style={styles.sectionSubtitle}>
            Used only for new manual entries. Existing stock keeps its own pack and type.
          </Text>
          <View style={styles.twoColumnRow}>
            <View style={styles.column}>
              <NumberField
                label="Strips in a box"
                onChangeText={defaultStripsPerBox => set({defaultStripsPerBox})}
                value={draft.defaultStripsPerBox}
              />
            </View>
            <View style={styles.column}>
              <NumberField
                label="Tablets in a strip"
                onChangeText={defaultUnitsPerStrip => set({defaultUnitsPerStrip})}
                value={draft.defaultUnitsPerStrip}
              />
            </View>
          </View>
          <View style={styles.switchRow}>
            <View style={styles.switchCopy}>
              <Text style={styles.label}>New entries are generic</Text>
              <Text style={styles.caption}>
                Turn off to make branded the default.
              </Text>
            </View>
            <Switch
              onValueChange={enabled =>
                set({defaultMedicineType: enabled ? 'generic' : 'branded'})
              }
              thumbColor="#FFFFFF"
              trackColor={{false: '#CBD5E1', true: '#15803D'}}
              value={draft.defaultMedicineType === 'generic'}
            />
          </View>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Data & sync</Text>
          <Text style={styles.infoText}>
            Status: {syncStatus === 'synced' ? 'Synced to cloud' : 'Changes stay queued safely on this phone until they sync.'}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={isSaving}
          onPress={reset}
          style={styles.resetButton}>
          <Text style={styles.resetText}>Restore sensible defaults</Text>
        </Pressable>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          disabled={isSaving}
          onPress={save}
          style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}>
          {isSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save settings</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {backgroundColor: '#F6F8FB', flex: 1},
  header: {alignItems: 'center', backgroundColor: '#FFFFFF', borderBottomColor: '#E2E8F0', borderBottomWidth: 1, flexDirection: 'row', minHeight: 72, paddingHorizontal: 16},
  backButton: {alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40},
  backText: {color: '#163A2D', fontSize: 34, fontWeight: '400', marginTop: -4},
  headerCopy: {marginLeft: 8},
  headerTitle: {color: '#102A43', fontSize: 22, fontWeight: '900'},
  headerSubtitle: {color: '#64748B', fontSize: 13, marginTop: 2},
  content: {padding: 16, paddingBottom: 108},
  identityCard: {backgroundColor: '#163A2D', borderRadius: 22, padding: 20},
  eyebrow: {color: '#A7F3D0', fontSize: 12, fontWeight: '900', letterSpacing: 0.7, textTransform: 'uppercase'},
  identityTitle: {color: '#FFFFFF', fontSize: 25, fontWeight: '900', marginTop: 6},
  identitySubtitle: {color: '#D1FAE5', fontSize: 14, lineHeight: 20, marginTop: 7},
  card: {backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: 18, borderWidth: 1, marginTop: 14, padding: 16},
  sectionTitle: {color: '#102A43', fontSize: 18, fontWeight: '900'},
  sectionSubtitle: {color: '#64748B', fontSize: 13, lineHeight: 18, marginTop: 5},
  field: {marginTop: 14},
  label: {color: '#334155', fontSize: 14, fontWeight: '800'},
  input: {backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', borderRadius: 11, borderWidth: 1, color: '#102A43', fontSize: 16, marginTop: 7, minHeight: 50, paddingHorizontal: 13},
  caption: {color: '#64748B', fontSize: 12, lineHeight: 17, marginTop: 5},
  twoColumnRow: {flexDirection: 'row', gap: 12},
  column: {flex: 1},
  switchRow: {alignItems: 'center', borderTopColor: '#E2E8F0', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 17, paddingTop: 15},
  switchCopy: {flex: 1, paddingRight: 14},
  infoCard: {backgroundColor: '#ECFDF5', borderColor: '#A7F3D0', borderRadius: 16, borderWidth: 1, marginTop: 14, padding: 15},
  infoTitle: {color: '#166534', fontSize: 16, fontWeight: '900'},
  infoText: {color: '#166534', fontSize: 13, lineHeight: 19, marginTop: 4},
  resetButton: {alignItems: 'center', minHeight: 48, justifyContent: 'center', marginTop: 10},
  resetText: {color: '#B45309', fontSize: 14, fontWeight: '800'},
  footer: {backgroundColor: '#FFFFFF', borderTopColor: '#E2E8F0', borderTopWidth: 1, padding: 14},
  saveButton: {alignItems: 'center', backgroundColor: '#166534', borderRadius: 13, justifyContent: 'center', minHeight: 54},
  saveButtonDisabled: {backgroundColor: '#94A3B8'},
  saveText: {color: '#FFFFFF', fontSize: 17, fontWeight: '900'},
});
