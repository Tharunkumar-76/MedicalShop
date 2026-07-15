import React, {useCallback, useState} from 'react';
import {ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {SafeAreaView} from 'react-native-safe-area-context';

import type {RootStackParamList} from '../navigation/types';
import {inventoryMovementService} from '../services/inventoryMovementService';
import type {AppTimestamp, InventoryMovement} from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'AuditHistory'>;

function dateText(value: AppTimestamp): string {
  const date = value instanceof Date ? value : value && 'toDate' in value ? value.toDate() : null;
  return date ? date.toLocaleString('en-IN') : 'Pending sync';
}

export function AuditHistoryScreen({navigation}: Props): React.JSX.Element {
  const [items, setItems] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await inventoryMovementService.getRecentMovements()); } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load().catch(() => undefined); }, [load]));
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={navigation.goBack} style={styles.back}><Text style={styles.backText}>Back</Text></Pressable>
        <View><Text style={styles.title}>Stock Audit</Text><Text style={styles.subtitle}>Every stock movement</Text></View>
      </View>
      {loading ? <ActivityIndicator color="#166534" size="large" style={styles.loader} /> : (
        <FlatList
          contentContainerStyle={styles.list}
          data={items}
          keyExtractor={item => item.id}
          ListEmptyComponent={<Text style={styles.empty}>No audited movements yet.</Text>}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={({item}) => (
            <View style={styles.card}>
              <View style={styles.row}><Text style={styles.name}>{item.medicineName}</Text><Text style={[styles.quantity, item.quantityBaseUnits > 0 ? styles.in : styles.out]}>{item.quantityBaseUnits > 0 ? '+' : ''}{item.quantityBaseUnits}</Text></View>
              <Text style={styles.type}>{item.type.replace(/-/g, ' ')} · {item.batchNo || 'No batch'}</Text>
              <Text style={styles.meta}>Stock {item.stockBefore} → {item.stockAfter} loose units</Text>
              {item.reason ? <Text style={styles.reason}>{item.reason}</Text> : null}
              <Text style={styles.time}>{dateText(item.occurredAt)} · {item.operatorName}</Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe:{backgroundColor:'#F4F7F9',flex:1},header:{alignItems:'center',backgroundColor:'#FFF',borderBottomColor:'#E2E8F0',borderBottomWidth:1,flexDirection:'row',gap:12,minHeight:72,paddingHorizontal:14},back:{backgroundColor:'#ECFDF5',borderRadius:12,minHeight:46,justifyContent:'center',paddingHorizontal:14},backText:{color:'#166534',fontSize:16,fontWeight:'900'},title:{color:'#102A43',fontSize:23,fontWeight:'900'},subtitle:{color:'#64748B',fontSize:14},loader:{marginTop:60},list:{padding:14,paddingBottom:40},card:{backgroundColor:'#FFF',borderColor:'#E2E8F0',borderRadius:15,borderWidth:1,marginBottom:10,padding:14},row:{alignItems:'center',flexDirection:'row',justifyContent:'space-between'},name:{color:'#102A43',flex:1,fontSize:17,fontWeight:'900'},quantity:{fontSize:18,fontWeight:'900'},in:{color:'#15803D'},out:{color:'#B91C1C'},type:{color:'#166534',fontSize:14,fontWeight:'800',marginTop:6,textTransform:'capitalize'},meta:{color:'#475569',fontSize:14,marginTop:7},reason:{color:'#334155',fontSize:14,marginTop:6},time:{color:'#64748B',fontSize:12,marginTop:8},empty:{color:'#64748B',fontSize:16,marginTop:50,textAlign:'center'}
});
