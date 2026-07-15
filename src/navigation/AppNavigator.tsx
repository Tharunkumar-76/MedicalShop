import React from 'react';
import {Platform, StyleSheet, Text, View} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import {SettingsHydrator} from '../components/SettingsHydrator';
import {useCartStore} from '../store/cartStore';
import {AddStockScreen} from '../screens/AddStockScreen';
import {AlertsScreen} from '../screens/AlertsScreen';
import {AuditHistoryScreen} from '../screens/AuditHistoryScreen';
import {CartScreen} from '../screens/CartScreen';
import {CustomerReturnsScreen} from '../screens/CustomerReturnsScreen';
import {DashboardScreen} from '../screens/DashboardScreen';
import {DisposalScreen} from '../screens/DisposalScreen';
import {DistributorDetailScreen} from '../screens/DistributorDetailScreen';
import {DistributorsScreen} from '../screens/DistributorsScreen';
import {HomeScreen} from '../screens/HomeScreen';
import {InventoryScreen} from '../screens/InventoryScreen';
import {KhathaScreen} from '../screens/KhathaScreen';
import {MedicineDetailScreen} from '../screens/MedicineDetailScreen';
import {MoreScreen} from '../screens/MoreScreen';
import {ReorderScreen} from '../screens/ReorderScreen';
import {ReviewInvoiceScreen} from '../screens/ReviewInvoiceScreen';
import {ReviewScreen} from '../screens/ReviewScreen';
import {ScanHistoryScreen} from '../screens/ScanHistoryScreen';
import {SearchScreen} from '../screens/SearchScreen';
import {SellHistoryScreen} from '../screens/SellHistoryScreen';
import {SettingsScreen} from '../screens/SettingsScreen';
import {StockWorkspaceScreen} from '../screens/StockWorkspaceScreen';
import {SupplierReturnsScreen} from '../screens/SupplierReturnsScreen';
import type {MainTabParamList, RootStackParamList} from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();
type MainTabsProps = NativeStackScreenProps<RootStackParamList, 'MainTabs'>;

const TAB_CONFIG: Record<keyof MainTabParamList, {label: string; icon: string}> = {
  Home:  {label: 'Home',  icon: 'home-variant-outline'},
  Sell:  {label: 'Sell',  icon: 'barcode-scan'},
  Bill:  {label: 'Bill',  icon: 'receipt-outline'},
  Stock: {label: 'Stock', icon: 'package-variant-closed'},
  More:  {label: 'More',  icon: 'dots-grid'},
};

function TabIcon({focused, routeName}: {focused: boolean; routeName: keyof MainTabParamList}): React.JSX.Element {
  const cartCount = useCartStore(state => state.items.length);
  return (
    <View style={[styles.tabIconWrap, focused && styles.tabIconWrapActive]}>
      <MaterialCommunityIcons color={focused ? '#166534' : '#64748B'} name={TAB_CONFIG[routeName].icon} size={24} />
      {routeName === 'Bill' && cartCount > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{cartCount}</Text></View> : null}
    </View>
  );
}

function tabScreenOptions({route}: {route: {name: string}}) {
  const routeName = route.name as keyof MainTabParamList;
  return {
    headerShown: false,
    lazy: true,
    freezeOnBlur: true,
    tabBarHideOnKeyboard: true,
    tabBarActiveTintColor: '#166534',
    tabBarInactiveTintColor: '#64748B',
    tabBarIcon: ({focused}: {focused: boolean}) => <TabIcon focused={focused} routeName={routeName} />,
    tabBarLabelStyle: styles.tabBarLabel,
    tabBarStyle: styles.tabBar,
  };
}

function MainTabs({navigation}: MainTabsProps): React.JSX.Element {
  return (
    <Tab.Navigator screenOptions={tabScreenOptions}>
      <Tab.Screen name="Home" options={{tabBarLabel: TAB_CONFIG.Home.label}}>
        {() => <HomeScreen onOpenAlerts={() => navigation.navigate('Alerts')} onOpenKhatha={() => navigation.navigate('Khatha')} onScanToAdd={() => navigation.navigate('AddStock', {startScanner: true})} onScanToSell={() => navigation.navigate('MainTabs', {screen: 'Sell', params: {startScanner: true}})} />}
      </Tab.Screen>
      <Tab.Screen name="Sell" options={{tabBarLabel: TAB_CONFIG.Sell.label}}>
        {({route}) => <SearchScreen startScanner={route.params?.startScanner} onAddUnknownCode={barcode => navigation.navigate('AddStock', {barcode})} onOpenAddStock={() => navigation.navigate('AddStock')} onOpenCart={() => navigation.navigate('MainTabs', {screen: 'Bill'})} onOpenCustomerReturns={() => navigation.navigate('CustomerReturns')} onOpenKhatha={() => navigation.navigate('Khatha')} onOpenScanHistory={() => navigation.navigate('ScanHistory')} onOpenSellHistory={() => navigation.navigate('Khatha')} />}
      </Tab.Screen>
      <Tab.Screen name="Bill" options={{tabBarLabel: TAB_CONFIG.Bill.label}}>
        {() => <CartScreen />}
      </Tab.Screen>
      <Tab.Screen name="Stock" options={{tabBarLabel: TAB_CONFIG.Stock.label}}>
        {() => <StockWorkspaceScreen onAlerts={() => navigation.navigate('Alerts')} onDisposal={() => navigation.navigate('Disposal')} onInventory={() => navigation.navigate('Inventory')} onPurchaseBill={() => navigation.navigate('AddStock')} onReorder={() => navigation.navigate('Reorder')} onScanMedicine={() => navigation.navigate('AddStock', {startScanner: true})} onSupplierReturns={() => navigation.navigate('SupplierReturns')} />}
      </Tab.Screen>
      <Tab.Screen name="More" options={{tabBarLabel: TAB_CONFIG.More.label}}>
        {() => <MoreScreen onAudit={() => navigation.navigate('AuditHistory')} onDistributors={() => navigation.navigate('Distributors')} onInsights={() => navigation.navigate('Dashboard')} onSalesHistory={() => navigation.navigate('SellHistory')} onScanHistory={() => navigation.navigate('ScanHistory')} onSettings={() => navigation.navigate('Settings')} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

export function AppNavigator(): React.JSX.Element {
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{headerShown: false}}>
        <Stack.Screen component={MainTabs} name="MainTabs" />
        <Stack.Screen name="AddStock">{({navigation, route}) => <AddStockScreen initialBarcode={route.params?.barcode} startScanner={route.params?.startScanner} onReview={parsedMedicines => navigation.navigate('Review', {parsedMedicines})} onReviewInvoice={invoice => navigation.navigate('ReviewInvoice', {invoice})} />}</Stack.Screen>
        <Stack.Screen component={CartScreen} name="Cart" />
        <Stack.Screen name="Inventory">{({navigation}) => <InventoryScreen onOpenMedicine={medicineId => navigation.navigate('MedicineDetail', {medicineId})} />}</Stack.Screen>
        <Stack.Screen component={AlertsScreen} name="Alerts" />
        <Stack.Screen name="Dashboard">{({navigation}) => <DashboardScreen onOpenDistributors={() => navigation.navigate('Distributors')} onOpenSellHistory={() => navigation.navigate('SellHistory')} />}</Stack.Screen>
        <Stack.Screen component={ReviewScreen} name="Review" />
        <Stack.Screen component={ReviewInvoiceScreen} name="ReviewInvoice" />
        <Stack.Screen component={MedicineDetailScreen} name="MedicineDetail" />
        <Stack.Screen name="SellHistory">{({navigation}) => <SellHistoryScreen onOpenMedicine={medicineId => navigation.navigate('MedicineDetail', {medicineId})} />}</Stack.Screen>
        <Stack.Screen name="Distributors">{({navigation}) => <DistributorsScreen onOpenDistributor={distributorId => navigation.navigate('DistributorDetail', {distributorId})} />}</Stack.Screen>
        <Stack.Screen component={DistributorDetailScreen} name="DistributorDetail" />
        <Stack.Screen component={SettingsScreen} name="Settings" />
        <Stack.Screen component={ScanHistoryScreen} name="ScanHistory" />
        <Stack.Screen component={KhathaScreen} name="Khatha" />
        <Stack.Screen component={CustomerReturnsScreen} name="CustomerReturns" />
        <Stack.Screen component={SupplierReturnsScreen} name="SupplierReturns" />
        <Stack.Screen component={DisposalScreen} name="Disposal" />
        <Stack.Screen component={ReorderScreen} name="Reorder" />
        <Stack.Screen component={AuditHistoryScreen} name="AuditHistory" />
      </Stack.Navigator>
      <SettingsHydrator />
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabIconWrap: {alignItems: 'center', borderRadius: 16, height: 34, justifyContent: 'center', minWidth: 42, paddingHorizontal: 8},
  tabIconWrapActive: {backgroundColor: '#DCFCE7'},
  badge: {alignItems: 'center', backgroundColor: '#B91C1C', borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 3, position: 'absolute', right: -2, top: -5},
  badgeText: {color: '#FFFFFF', fontSize: 10, fontWeight: '900'},
  tabBarLabel: {fontSize: 11, fontWeight: '900', marginTop: 2},
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#E2E8F0',
    borderTopWidth: 1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    elevation: 16,
    height: Platform.OS === 'android' ? 76 : 72,
    marginBottom: Platform.OS === 'android' ? 30 : 10,
    marginHorizontal: 8,
    borderRadius: 20,
    paddingBottom: Platform.OS === 'android' ? 10 : 6,
    paddingTop: 7,
    shadowColor: '#0F172A',
    shadowOffset: {width: 0, height: -3},
    shadowOpacity: 0.12,
    shadowRadius: 12,
  },
});
