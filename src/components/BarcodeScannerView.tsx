import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, type AppStateStatus, ActivityIndicator, Linking, Pressable, StyleSheet, Text, Vibration, View} from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  type CameraDevice,
} from 'react-native-vision-camera';
import {useBarcodeScannerOutput, type Barcode} from 'react-native-vision-camera-barcode-scanner';

const SCAN_COOLDOWN_MS = 1800;

// CRITICAL: This array MUST live outside the component.
// useBarcodeScannerOutput uses barcodeFormats as a useMemo dependency.
// If a new array is created on every render (e.g. via [...FORMATS] spread),
// useMemo fires every render, destroying and re-initialising the native
// scanner output pipeline each time — which prevents barcodes from being read.
// NOTE: The library expects a mutable TargetBarcodeFormat[] type, so we cannot
// use `as const` or readonly here. The module-level declaration alone provides
// the stable reference identity needed.
const BARCODE_FORMATS: ('ean-13' | 'ean-8' | 'upc-a' | 'upc-e' | 'code-128' | 'code-39' | 'qr-code' | 'data-matrix')[] = [
  'ean-13', 'ean-8', 'upc-a', 'upc-e', 'code-128', 'code-39', 'qr-code', 'data-matrix',
];

interface BarcodeScannerViewProps {
  disabled?: boolean;
  isActive: boolean;
  onScan: (value: string, format: string) => Promise<void> | void;
}

export function BarcodeScannerView({disabled = false, isActive, onScan}: BarcodeScannerViewProps): React.JSX.Element {
  const {hasPermission, canRequestPermission, requestPermission} = useCameraPermission();
  const device = useCameraDevice('back');
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [hasRequestedPermission, setHasRequestedPermission] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);

  // Request permission once when the scanner becomes active.
  useEffect(() => {
    if (hasPermission || hasRequestedPermission || isRequestingPermission || !isActive) {
      return;
    }
    setHasRequestedPermission(true);
    setIsRequestingPermission(true);
    requestPermission().catch(() => false).finally(() => setIsRequestingPermission(false));
  }, [hasPermission, hasRequestedPermission, isActive, isRequestingPermission, requestPermission]);

  // When the app returns from the background (e.g. after the user granted
  // permission in system Settings), clear the hasRequestedPermission flag so
  // the effect above can re-run and detect the newly granted permission.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        setHasRequestedPermission(false);
        setScannerError(null);
      }
    });
    return () => sub.remove();
  }, []);

  // Clear transient scanner error when scanner is (re-)activated.
  useEffect(() => {
    if (isActive) {
      setScannerError(null);
    }
  }, [isActive]);

  if (isRequestingPermission) {
    return <Message title="Opening camera" detail="Allow camera access to scan medicine barcodes and QR codes." loading />;
  }
  if (!hasPermission) {
    // canRequestPermission is true while status is 'not-determined'.
    // Once the user has explicitly denied permission, canRequestPermission is
    // false and the only recourse is to open system Settings.
    if (canRequestPermission) {
      return (
        <Message
          title="Camera permission needed"
          detail="Allow camera access to scan medicine barcodes and QR codes."
          actionLabel="Grant camera permission"
          onAction={() => { setHasRequestedPermission(false); }}
        />
      );
    }
    return (
      <Message
        title="Camera access denied"
        detail="Open Settings, find this app, and enable Camera permission, then return."
        actionLabel="Open Settings"
        onAction={() => Linking.openSettings()}
      />
    );
  }
  if (!device) {
    return <Message title="Camera not available" detail="The back camera is unavailable. Use manual barcode entry." />;
  }

  return <ActiveBarcodeScanner device={device} disabled={disabled} isActive={isActive} onScan={onScan} scannerError={scannerError} setScannerError={setScannerError} />;
}

function ActiveBarcodeScanner({device, disabled, isActive, onScan, scannerError, setScannerError}: BarcodeScannerViewProps & {device: CameraDevice; scannerError: string | null; setScannerError: (value: string | null) => void}): React.JSX.Element {
  const [torchOn, setTorchOn] = useState(false);
  const lastScan = useRef<{at: number; value: string} | null>(null);
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription.remove();
  }, []);

  // Keep a ref to onScan so handleBarcodes does not need to be recreated
  // each time the parent re-renders with a new inline function reference.
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const handleBarcodes = useCallback((barcodes: Barcode[]) => {
    if (disabled || !isActive || appState !== 'active') {
      return;
    }
    const code = barcodes.find(item => item.rawValue?.trim());
    const value = code?.rawValue?.trim();
    if (!code || !value) {
      return;
    }
    const now = Date.now();
    if (lastScan.current?.value === value && now - lastScan.current.at < SCAN_COOLDOWN_MS) {
      return;
    }
    lastScan.current = {at: now, value};
    Vibration.vibrate(70);
    setScannerError(null);
    Promise.resolve(onScanRef.current(value, code.format)).catch(error =>
      setScannerError(error instanceof Error ? error.message : 'Could not process this code.'),
    );
    // onScan intentionally omitted from deps — accessed via stable ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appState, disabled, isActive, setScannerError]);

  // Pass the module-level constant directly — avoids creating a new array
  // reference on every render which would cause useBarcodeScannerOutput's
  // useMemo to fire, destroying and re-initialising the native scanner output.
  const output = useBarcodeScannerOutput({
    barcodeFormats: BARCODE_FORMATS,
    outputResolution: 'preview',
    onBarcodeScanned: handleBarcodes,
    onError: error => setScannerError(error.message),
  });
  const cameraActive = isActive && appState === 'active' && !disabled;

  return (
    <View style={styles.container}>
      <Camera
        device={device}
        enableNativeTapToFocusGesture
        isActive={cameraActive}
        onError={error => setScannerError(error.message)}
        outputs={[output]}
        style={StyleSheet.absoluteFill}
        // Passing even "off" makes VisionCamera call the native torch API.
        // Some cameras (and emulators) have no flash unit, so omit the prop.
        torchMode={device.hasTorch ? (torchOn ? 'on' : 'off') : undefined}
      />
      <View pointerEvents="none" style={styles.overlay}><View style={styles.scanFrame} /><Text style={styles.hint}>Hold the code inside the box</Text><Text style={styles.subHint}>EAN, QR and Data Matrix scan automatically</Text></View>
      <Pressable disabled={!device.hasTorch} onPress={() => setTorchOn(value => !value)} style={styles.torch}><Text style={styles.torchText}>{torchOn ? 'Torch off' : 'Torch on'}</Text></Pressable>
      {scannerError ? <Pressable onPress={() => setScannerError(null)} style={styles.errorBanner}><Text style={styles.errorText}>{scannerError}</Text><Text style={styles.errorSubtext}>Tap to dismiss</Text></Pressable> : null}
    </View>
  );
}

function Message({title, detail, actionLabel, onAction, loading}: {title: string; detail: string; actionLabel?: string; onAction?: () => void; loading?: boolean}): React.JSX.Element {
  return <View style={styles.messageContainer}>{loading ? <ActivityIndicator color="#16803C" size="large" /> : null}<Text style={styles.title}>{title}</Text><Text style={styles.message}>{detail}</Text>{actionLabel && onAction ? <Pressable accessibilityRole="button" onPress={onAction} style={styles.permissionButton}><Text style={styles.permissionButtonText}>{actionLabel}</Text></Pressable> : null}</View>;
}

const styles = StyleSheet.create({
  container: {backgroundColor: '#07131F', flex: 1},
  overlay: {alignItems: 'center', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0},
  scanFrame: {borderColor: '#6EE7A0', borderRadius: 22, borderWidth: 4, height: 190, marginTop: '28%', width: '86%'},
  hint: {backgroundColor: 'rgba(7, 19, 31, 0.82)', borderRadius: 10, color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginTop: 24, paddingHorizontal: 18, paddingVertical: 10},
  subHint: {color: '#D1FAE5', fontSize: 16, fontWeight: '700', marginTop: 8, textAlign: 'center'},
  torch: {backgroundColor: 'rgba(7, 19, 31, .8)', borderColor: '#D1FAE5', borderRadius: 12, borderWidth: 1, bottom: 34, paddingHorizontal: 16, paddingVertical: 12, position: 'absolute', right: 18},
  torchText: {color: '#FFFFFF', fontSize: 14, fontWeight: '900'},
  messageContainer: {alignItems: 'center', backgroundColor: '#F5F9FC', flex: 1, justifyContent: 'center', padding: 28},
  title: {color: '#102A43', fontSize: 23, fontWeight: '900', textAlign: 'center'},
  message: {color: '#526273', fontSize: 17, lineHeight: 25, marginTop: 10, textAlign: 'center'},
  permissionButton: {backgroundColor: '#16803C', borderRadius: 14, justifyContent: 'center', marginTop: 22, minHeight: 56, paddingHorizontal: 28},
  permissionButtonText: {color: '#FFFFFF', fontSize: 18, fontWeight: '900'},
  errorBanner: {alignItems: 'center', backgroundColor: 'rgba(153, 27, 27, 0.94)', borderRadius: 12, left: 16, padding: 14, position: 'absolute', right: 16, top: 16},
  errorText: {color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center'},
  errorSubtext: {color: '#FECACA', fontSize: 12, fontWeight: '500', marginTop: 4},
});
