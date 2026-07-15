import type {MedicineType} from '../types';

/**
 * Shop-level choices are deliberately kept separate from medicine data. This
 * makes the defaults easy to change without rewriting existing inventory.
 */
export interface ShopSettings {
  businessName: string;
  defaultExpiryWarningDays: number;
  defaultLowStockThreshold: number;
  defaultMedicineType: MedicineType;
  defaultStripsPerBox: number;
  defaultUnitsPerStrip: number;
  manualInvoicePrefix: string;
  defaultCollectorName: string;
  reorderAnalysisDays: number;
  reorderLeadTimeDays: number;
  reorderSafetyStockDays: number;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  businessName: 'My Medical Store',
  defaultExpiryWarningDays: 60,
  defaultLowStockThreshold: 10,
  defaultMedicineType: 'branded',
  defaultStripsPerBox: 10,
  defaultUnitsPerStrip: 10,
  manualInvoicePrefix: 'MANUAL',
  defaultCollectorName: 'Owner',
  reorderAnalysisDays: 30,
  reorderLeadTimeDays: 7,
  reorderSafetyStockDays: 7,
};

export function normaliseShopSettings(value: Partial<ShopSettings>): ShopSettings {
  const positiveWhole = (input: unknown, fallback: number): number => {
    const number = typeof input === 'number' ? input : Number(input);
    return Number.isInteger(number) && number > 0 ? number : fallback;
  };
  const nonNegativeWhole = (input: unknown, fallback: number): number => {
    const number = typeof input === 'number' ? input : Number(input);
    return Number.isInteger(number) && number >= 0 ? number : fallback;
  };
  const text = (input: unknown, fallback: string, maxLength: number): string => {
    const clean = typeof input === 'string' ? input.trim().replace(/\s+/g, ' ') : '';
    return clean ? clean.slice(0, maxLength) : fallback;
  };

  return {
    businessName: text(value.businessName, DEFAULT_SHOP_SETTINGS.businessName, 60),
    defaultExpiryWarningDays: positiveWhole(
      value.defaultExpiryWarningDays,
      DEFAULT_SHOP_SETTINGS.defaultExpiryWarningDays,
    ),
    defaultLowStockThreshold: nonNegativeWhole(
      value.defaultLowStockThreshold,
      DEFAULT_SHOP_SETTINGS.defaultLowStockThreshold,
    ),
    defaultMedicineType:
      value.defaultMedicineType === 'generic' ? 'generic' : 'branded',
    defaultStripsPerBox: positiveWhole(
      value.defaultStripsPerBox,
      DEFAULT_SHOP_SETTINGS.defaultStripsPerBox,
    ),
    defaultUnitsPerStrip: positiveWhole(
      value.defaultUnitsPerStrip,
      DEFAULT_SHOP_SETTINGS.defaultUnitsPerStrip,
    ),
    manualInvoicePrefix: text(
      value.manualInvoicePrefix,
      DEFAULT_SHOP_SETTINGS.manualInvoicePrefix,
      18,
    ).toUpperCase(),
    defaultCollectorName: text(
      value.defaultCollectorName,
      DEFAULT_SHOP_SETTINGS.defaultCollectorName,
      60,
    ),
    reorderAnalysisDays: positiveWhole(
      value.reorderAnalysisDays,
      DEFAULT_SHOP_SETTINGS.reorderAnalysisDays,
    ),
    reorderLeadTimeDays: positiveWhole(
      value.reorderLeadTimeDays,
      DEFAULT_SHOP_SETTINGS.reorderLeadTimeDays,
    ),
    reorderSafetyStockDays: positiveWhole(
      value.reorderSafetyStockDays,
      DEFAULT_SHOP_SETTINGS.reorderSafetyStockDays,
    ),
  };
}
