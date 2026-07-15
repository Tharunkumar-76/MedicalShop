import type {NavigatorScreenParams} from '@react-navigation/native';

import type {ParsedMedicine, ParsedPurchaseInvoice} from '../types';

export type MainTabParamList = {
  Home: undefined;
  Sell: {startScanner?: boolean} | undefined;
  Bill: undefined;
  Stock: undefined;
  More: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  AddStock: {barcode?: string; startScanner?: boolean} | undefined;
  Cart: undefined;
  Inventory: undefined;
  Alerts: undefined;
  Dashboard: undefined;
  Review: {
    parsedMedicines: ParsedMedicine[];
  };
  ReviewInvoice: {
    invoice: ParsedPurchaseInvoice;
  };
  MedicineDetail: {
    medicineId: string;
  };
  SellHistory: undefined;
  Distributors: undefined;
  DistributorDetail: {
    distributorId: string;
  };
  Settings: undefined;
  ScanHistory: undefined;
  Khatha: undefined;
  CustomerReturns: undefined;
  SupplierReturns: undefined;
  Disposal: undefined;
  Reorder: undefined;
  AuditHistory: undefined;
};
