import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Pressable, Share, StyleSheet, Text, TextInput, View} from 'react-native';
import {deviceAuthService} from '../services/deviceAuthService';
import type {DeviceMembership, PairRequest} from '../domain/types';

export function DeviceAccessGate({children}: {children: React.ReactNode}): React.JSX.Element {
  const [uid, setUid] = useState('');
  const [membership, setMembership] = useState<DeviceMembership | null>(null);
  const [request, setRequest] = useState<PairRequest | null>(null);
  const [deviceName, setDeviceName] = useState('Pharmacy phone');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let unsubscribe: () => void = () => undefined;
    deviceAuthService.ensureAnonymousDevice()
      .then(async result => {
        setUid(result.uid);
        setMembership(await deviceAuthService.getMyMembership());
        unsubscribe = deviceAuthService.subscribeToMyMembership(setMembership);
      })
      .catch(caught => setError(caught instanceof Error ? caught.message : 'Authentication failed.'))
      .finally(() => setLoading(false));
    return () => unsubscribe();
  }, []);

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color="#166534" size="large" /><Text style={styles.muted}>Securing this device…</Text></View>;
  }
  if (membership?.active) {
    return <>{children}</>;
  }

  const createRequest = async () => {
    setSaving(true);
    setError('');
    try {
      setRequest(await deviceAuthService.createPairRequest(deviceName));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create pairing request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.center}>
      <Text style={styles.title}>Approve this pharmacy phone</Text>
      <Text style={styles.muted}>Ask the owner to approve this device in Firebase Console using the UID below.</Text>
      <Text selectable style={styles.uid}>{uid || 'Unavailable'}</Text>
      <TextInput onChangeText={setDeviceName} placeholder="Device name" placeholderTextColor="#94A3B8" style={styles.input} value={deviceName} />
      {request ? (
        <View style={styles.requestCard}>
          <Text style={styles.requestTitle}>Pairing request created</Text>
          <Text style={styles.code}>{request.approvalCode}</Text>
          <Text style={styles.muted}>Approve UID {request.uid} and then reopen the app.</Text>
          <Pressable onPress={() => Share.share({message: `Velangini Medicals pairing request\nUID: ${request.uid}\nCode: ${request.approvalCode}`})} style={styles.secondary}><Text style={styles.secondaryText}>Share Request</Text></Pressable>
        </View>
      ) : (
        <Pressable disabled={saving} onPress={createRequest} style={styles.primary}>{saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Create Pairing Request</Text>}</Pressable>
      )}
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Pressable onPress={() => {setLoading(true); deviceAuthService.getMyMembership().then(setMembership).catch(() => undefined).finally(() => setLoading(false));}} style={styles.retry}><Text style={styles.retryText}>Check Approval Again</Text></Pressable>
      <Text style={styles.note}>If the Firebase project has not been configured yet, add the first owner membership document before using this screen.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {alignItems: 'center', backgroundColor: '#F4F7F9', flex: 1, justifyContent: 'center', padding: 24},
  title: {color: '#102A43', fontSize: 24, fontWeight: '900', textAlign: 'center'},
  muted: {color: '#64748B', fontSize: 16, lineHeight: 23, marginTop: 12, textAlign: 'center'},
  uid: {backgroundColor: '#E2E8F0', borderRadius: 10, color: '#102A43', fontSize: 13, marginTop: 16, padding: 12},
  input: {backgroundColor: '#FFF', borderColor: '#CBD5E1', borderRadius: 12, borderWidth: 1, color: '#102A43', fontSize: 16, marginTop: 16, minHeight: 52, paddingHorizontal: 14, width: '100%'},
  requestCard: {alignItems: 'center', backgroundColor: '#ECFDF5', borderRadius: 16, marginTop: 18, padding: 18, width: '100%'},
  requestTitle: {color: '#166534', fontSize: 16, fontWeight: '900'},
  code: {color: '#102A43', fontSize: 32, fontWeight: '900', letterSpacing: 4, marginVertical: 8},
  primary: {alignItems: 'center', backgroundColor: '#166534', borderRadius: 12, justifyContent: 'center', marginTop: 18, minHeight: 54, paddingHorizontal: 22, width: '100%'},
  primaryText: {color: '#FFF', fontSize: 16, fontWeight: '900'},
  secondary: {alignItems: 'center', borderColor: '#166534', borderRadius: 12, borderWidth: 1, justifyContent: 'center', marginTop: 14, minHeight: 50, paddingHorizontal: 20},
  secondaryText: {color: '#166534', fontSize: 15, fontWeight: '900'},
  error: {color: '#B91C1C', fontSize: 14, marginTop: 16, textAlign: 'center'},
  retry: {marginTop: 18, padding: 10},
  retryText: {color: '#166534', fontSize: 15, fontWeight: '900'},
  note: {color: '#94A3B8', fontSize: 12, marginTop: 12, textAlign: 'center'},
});
