import React, {useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {CameraView} from '../components/CameraView';
import {BarcodeScannerView} from '../components/BarcodeScannerView';
import type {ShopSettings} from '../config/settings';
import {geminiService} from '../services/geminiService';
import {ocrService} from '../services/ocrService';
import {medicineService} from '../services/medicineService';
import {useStore} from '../store/useStore';
import type {
  Medicine,
  MedicinePackSuggestion,
  ParsedMedicine,
  ParsedPurchaseInvoice,
} from '../types';
import {showErrorToast, showSuccessToast} from '../utils/toast';

interface AddStockScreenProps {
  initialBarcode?: string;
  startScanner?: boolean;
  onReview: (parsedMedicines: ParsedMedicine[]) => void;
  onReviewInvoice: (invoice: ParsedPurchaseInvoice) => void;
}

type AddMode = 'home' | 'camera' | 'barcode' | 'pack-front' | 'pack-back';

function createManualInvoice(
  settings: ShopSettings,
  barcode = '',
): ParsedPurchaseInvoice {
  return {
    header: {
      distributorName: '',
      distributorGstNumber: '',
      distributorPhone: '',
      distributorAddress: '',
      invoiceNumber: `${settings.manualInvoicePrefix}-${Date.now()}`,
      invoiceDate: new Date().toISOString().slice(0, 10),
      gstNumber: '',
      dlNumber: '',
      subtotal: 0,
      discountAmount: 0,
      gstAmount: 0,
      roundOff: 0,
      totalAmount: 0,
    },
    items: barcode
      ? [
          {
            localId: `${Date.now()}-scanned`,
            productName: '',
            barcode,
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
            gstPercent: 0,
            discountPercent: 0,
            categoryId: 'other',
            categoryName: 'Other',
            locationName: '',
            medicineType: settings.defaultMedicineType,
            storageTags: [],
            labelNotes: '',
          },
        ]
      : [],
  };
}

function invoiceFromMedicine(
  settings: ShopSettings,
  medicine: Medicine,
): ParsedPurchaseInvoice {
  const invoice = createManualInvoice(settings, medicine.barcode ?? '');
  const item = invoice.items[0];
  if (item) {
    Object.assign(item, {
      productName: medicine.name,
      genericName: medicine.generic_name ?? medicine.composition,
      manufacturer: medicine.manufacturer,
      pack: medicine.pack ?? '',
      batchNo: '',
      expiryDate: '',
      unitsPerStrip: medicine.units_per_strip ?? settings.defaultUnitsPerStrip,
      stripsPerBox: medicine.strips_per_box ?? settings.defaultStripsPerBox,
      rate: medicine.purchase_price,
      mrp: medicine.mrp,
      mrpBox: medicine.mrp_box ?? 0,
      mrpStrip: medicine.mrp_strip ?? 0,
      mrpTablet: medicine.mrp_tablet ?? 0,
      categoryId: medicine.categoryId ?? 'other',
      categoryName: medicine.categoryName ?? 'Other',
      locationName: medicine.locationName ?? '',
      medicineType: medicine.medicineType ?? settings.defaultMedicineType,
      storageTags: medicine.storageTags ?? [],
      labelNotes: medicine.labelNotes ?? '',
    });
  }
  return invoice;
}

function invoiceFromPackSuggestion(
  settings: ShopSettings,
  suggestion: MedicinePackSuggestion,
): ParsedPurchaseInvoice {
  const invoice = createManualInvoice(settings, suggestion.barcode);
  const item = invoice.items[0];
  if (item) {
    Object.assign(item, {
      productName: suggestion.medicineName,
      genericName: [suggestion.genericName, suggestion.dosageStrength]
        .filter(Boolean)
        .join(' '),
      manufacturer: suggestion.manufacturer,
      pack: suggestion.pack,
      batchNo: suggestion.batchNo,
      expiryDate: suggestion.expiryDate,
      mrp: suggestion.mrp,
      gstPercent: suggestion.gstPercent,
      labelNotes: suggestion.suggestedFields.length
        ? 'Suggested from medicine pack photos. Verify every field before saving.'
        : 'Pack text could not be filled automatically. Enter details manually.',
    });
  }
  return invoice;
}

export function AddStockScreen({
  initialBarcode,
  startScanner = false,
  onReview: _onReview,
  onReviewInvoice,
}: AddStockScreenProps): React.JSX.Element {
  const shopSettings = useStore(state => state.shopSettings);
  const [mode, setMode] = useState<AddMode>(startScanner ? 'barcode' : 'home');
  const [isScanning, setIsScanning] = useState(false);
  const [scannedBarcode, setScannedBarcode] = useState(initialBarcode ?? '');
  const [frontPackImage, setFrontPackImage] = useState('');

  const scanMedicine = async (rawValue: string) => {
    if (isScanning) {
      return;
    }
    setIsScanning(true);
    try {
      const barcode = rawValue.trim();
      setScannedBarcode(barcode);
      const medicine = await medicineService.getMedicineByBarcode(barcode);
      setMode('home');
      if (medicine) {
        Alert.alert(
          'Medicine already exists',
          `${medicine.name}\n\nVerify the medicine, then add a new batch or more stock.`,
          [
            {text: 'Scan Another', onPress: () => setMode('barcode')},
            {
              text: 'Verify & Add Stock',
              onPress: () => onReviewInvoice(invoiceFromMedicine(shopSettings, medicine)),
            },
          ],
        );
      } else {
        Alert.alert(
          'New medicine',
          `Code ${barcode} is not in inventory. Photograph the pack to fill suggestions, or enter it manually.`,
          [
            {text: 'Scan Another', onPress: () => setMode('barcode')},
            {
              text: 'Enter Manually',
              onPress: () => onReviewInvoice(createManualInvoice(shopSettings, barcode)),
            },
            {text: 'Photograph Pack', onPress: () => setMode('pack-front')},
          ],
        );
      }
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : 'Could not check barcode.');
      setMode('barcode');
    } finally {
      setIsScanning(false);
    }
  };

  const capturePackFront = async (imageUri: string) => {
    setFrontPackImage(imageUri);
    setMode('pack-back');
  };

  const capturePackBack = async (imageUri: string) => {
    setIsScanning(true);
    try {
      const [frontText, backText] = await Promise.all([
        ocrService.runOCR(frontPackImage),
        ocrService.runOCR(imageUri),
      ]);
      const suggestion = await geminiService.parseMedicinePackText(
        `${frontText}\n\n${backText}`,
        scannedBarcode,
      );
      setMode('home');
      onReviewInvoice(invoiceFromPackSuggestion(shopSettings, suggestion));
    } catch (error) {
      setMode('home');
      showErrorToast(
        error instanceof Error
          ? error.message
          : 'Pack could not be read. Continue with manual entry.',
      );
      onReviewInvoice(createManualInvoice(shopSettings, scannedBarcode));
    } finally {
      setIsScanning(false);
      setFrontPackImage('');
    }
  };

  const scanBill = async (imageUri: string) => {
    setIsScanning(true);

    try {
      const rawText = await ocrService.runOCR(imageUri);
      const invoice = await geminiService.parsePurchaseInvoiceText(rawText);

      setMode('home');

      if (invoice.items.length === 0) {
        showErrorToast(
          'Bill text was read, but no medicine rows were detected. Please add manually.',
        );
        onReviewInvoice(invoice);
        return;
      }

      showSuccessToast(`Found ${invoice.items.length} item(s). Review now.`);
      onReviewInvoice(invoice);
    } catch (error) {
      setMode('home');
      showErrorToast(
        error instanceof Error
          ? error.message
          : 'Could not scan bill. Please add manually.',
      );
      onReviewInvoice({
        header: {
          distributorName: '',
          distributorGstNumber: '',
          distributorPhone: '',
          distributorAddress: '',
          invoiceNumber: '',
          invoiceDate: new Date().toISOString().slice(0, 10),
          gstNumber: '',
          dlNumber: '',
          subtotal: 0,
          discountAmount: 0,
          gstAmount: 0,
          roundOff: 0,
          totalAmount: 0,
        },
        items: [],
      });
    } finally {
      setIsScanning(false);
    }
  };

  if (mode === 'camera') {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.cameraSafe}>
        <View style={styles.cameraHeader}>
          <Pressable
            accessibilityRole="button"
            disabled={isScanning}
            onPress={() => setMode('home')}
            style={styles.backButton}>
            <Text style={styles.backText}>← Back</Text>
          </Pressable>
          <Text style={styles.cameraTitle}>Scan Purchase Bill</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.cameraBody}>
          <CameraView
            disabled={isScanning}
            isActive={mode === 'camera'}
            onCapture={scanBill}
          />

          {isScanning && (
            <View style={styles.scanOverlay}>
              <ActivityIndicator color="#FFFFFF" size="large" />
              <Text style={styles.scanTitle}>Scanning bill...</Text>
              <Text style={styles.scanSubtitle}>
                Reading text and preparing medicine rows
              </Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (mode === 'barcode') {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.cameraSafe}>
        <View style={styles.cameraHeader}>
          <Pressable
            accessibilityRole="button"
            disabled={isScanning}
            onPress={() => setMode('home')}
            style={styles.backButton}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.cameraTitle}>Scan Medicine</Text>
          <View style={styles.headerSpacer} />
        </View>
        <View style={styles.cameraBody}>
          <BarcodeScannerView
            disabled={isScanning}
            isActive={mode === 'barcode'}
            onScan={value => scanMedicine(value)}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (mode === 'pack-front' || mode === 'pack-back') {
    const isFront = mode === 'pack-front';
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.cameraSafe}>
        <View style={styles.cameraHeader}>
          <Pressable
            accessibilityRole="button"
            disabled={isScanning}
            onPress={() => setMode(isFront ? 'barcode' : 'pack-front')}
            style={styles.backButton}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.cameraTitle}>
            {isFront ? 'Photograph Front' : 'Photograph Back'}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
        <View style={styles.cameraBody}>
          <CameraView
            captureLabel={isFront ? 'Capture Front' : 'Capture Back'}
            disabled={isScanning}
            guideText={
              isFront
                ? 'Keep the medicine name and strength clear'
                : 'Keep batch, expiry and MRP clear'
            }
            isActive
            onCapture={isFront ? capturePackFront : capturePackBack}
            permissionDescription="Camera access is needed to read the medicine pack"
          />
          {isScanning ? (
            <View style={styles.scanOverlay}>
              <ActivityIndicator color="#FFFFFF" size="large" />
              <Text style={styles.scanTitle}>Reading medicine pack…</Text>
              <Text style={styles.scanSubtitle}>You will verify every suggestion</Text>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <View style={styles.headerCard}>
          <Text style={styles.eyebrow}>Add Stock</Text>
          <Text style={styles.title}>Add Stock</Text>
          <Text style={styles.subtitle}>
            Scan a purchase bill or add stock by hand. Check every medicine
            before saving.
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => setMode('barcode')}
          style={({pressed}) => [
            styles.actionCard,
            styles.primaryScanCard,
            pressed && styles.pressed,
          ]}>
          <View style={[styles.actionIcon, styles.primaryScanIcon]}>
            <Text style={styles.primaryScanIconText}>▣</Text>
          </View>
          <View style={styles.actionTextWrap}>
            <Text style={styles.primaryScanTitle}>Scan Medicine</Text>
            <Text style={styles.primaryScanSubtitle}>
              Scan barcode, verify details, then add stock
            </Text>
          </View>
          <Text style={styles.primaryChevron}>›</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => setMode('camera')}
          style={({pressed}) => [
            styles.actionCard,
            styles.scanCard,
            pressed && styles.pressed,
          ]}>
          <View style={styles.actionIcon}>
            <Text style={styles.actionIconText}>▣</Text>
          </View>
          <View style={styles.actionTextWrap}>
            <Text style={styles.actionTitle}>Scan Purchase Bill</Text>
            <Text style={styles.actionSubtitle}>
              Camera → OCR → review rows → save stock
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            onReviewInvoice(createManualInvoice(shopSettings, initialBarcode))
          }
          style={({pressed}) => [
            styles.actionCard,
            pressed && styles.pressed,
          ]}>
          <View style={[styles.actionIcon, styles.manualIcon]}>
            <Text style={[styles.actionIconText, styles.manualIconText]}>
              +
            </Text>
          </View>
          <View style={styles.actionTextWrap}>
            <Text style={styles.actionTitle}>Add by Hand</Text>
            <Text style={styles.actionSubtitle}>
              {initialBarcode
                ? `Scanned code ready: ${initialBarcode}`
                : 'Supplier, medicine, stock, price and expiry'}
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <View style={styles.tipCard}>
          <Text style={styles.tipTitle}>For a better scan</Text>
          <Text style={styles.tipText}>
            Keep the bill flat, use good light, capture the full medicine table,
            and avoid shadows. No bill image is saved.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F5F9FC',
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 110,
  },
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
    padding: 18,
  },
  eyebrow: {
    color: '#16803C',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  title: {
    color: '#102A43',
    fontSize: 30,
    fontWeight: '900',
    marginTop: 4,
  },
  subtitle: {
    color: '#64748B',
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },
  actionCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 18,
    borderWidth: 1,
    elevation: 2,
    flexDirection: 'row',
    marginTop: 12,
    minHeight: 92,
    padding: 16,
    shadowColor: '#0F172A',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  scanCard: {
    borderColor: '#BBF7D0',
  },
  primaryScanCard: {
    backgroundColor: '#166534',
    borderColor: '#166534',
    marginTop: 0,
  },
  primaryScanIcon: {backgroundColor: '#DCFCE7'},
  primaryScanIconText: {color: '#166534', fontSize: 28, fontWeight: '900'},
  primaryScanTitle: {color: '#FFFFFF', fontSize: 19, fontWeight: '900'},
  primaryScanSubtitle: {color: '#D1FAE5', fontSize: 14, lineHeight: 20, marginTop: 5},
  primaryChevron: {color: '#FFFFFF', fontSize: 32, fontWeight: '400'},
  pressed: {
    backgroundColor: '#F0F7FF',
    transform: [{scale: 0.99}],
  },
  actionIcon: {
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    borderRadius: 18,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  actionIconText: {
    color: '#16803C',
    fontSize: 26,
    fontWeight: '900',
  },
  manualIcon: {
    backgroundColor: '#E3F2FD',
  },
  manualIconText: {
    color: '#1565C0',
    fontSize: 34,
    marginTop: -4,
  },
  actionTextWrap: {
    flex: 1,
    paddingHorizontal: 14,
  },
  actionTitle: {
    color: '#102A43',
    fontSize: 19,
    fontWeight: '900',
  },
  actionSubtitle: {
    color: '#64748B',
    fontSize: 15,
    lineHeight: 21,
    marginTop: 3,
  },
  chevron: {
    color: '#94A3B8',
    fontSize: 32,
    fontWeight: '700',
  },
  tipCard: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 16,
    padding: 14,
  },
  tipTitle: {
    color: '#92400E',
    fontSize: 16,
    fontWeight: '900',
  },
  tipText: {
    color: '#78350F',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 5,
  },
  cameraSafe: {
    backgroundColor: '#0F172A',
    flex: 1,
  },
  cameraHeader: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    minHeight: 58,
    paddingHorizontal: 12,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    borderColor: '#1B5E20',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    justifyContent: 'center',
  },
  backText: {
    color: '#1B5E20',
    fontSize: 14,
    fontWeight: '800',
  },
  cameraTitle: {
    color: '#102A43',
    flex: 1,
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
  },
  headerSpacer: {
    width: 64,
  },
  cameraBody: {
    flex: 1,
  },
  scanOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    padding: 24,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  scanTitle: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '900',
    marginTop: 14,
  },
  scanSubtitle: {
    color: '#CBD5E1',
    fontSize: 16,
    lineHeight: 23,
    marginTop: 6,
    textAlign: 'center',
  },
});
