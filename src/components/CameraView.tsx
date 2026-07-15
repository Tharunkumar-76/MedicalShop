import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
} from 'react-native-vision-camera';

interface CameraViewProps {
  captureLabel?: string;
  disabled?: boolean;
  guideText?: string;
  isActive: boolean;
  onCapture: (imageUri: string) => Promise<void>;
  permissionDescription?: string;
}

export function CameraView({
  captureLabel = 'Capture Bill',
  disabled = false,
  guideText = 'Fit the supplier bill inside the frame',
  isActive,
  onCapture,
  permissionDescription = 'Camera permission needed to scan bills',
}: CameraViewProps): React.JSX.Element {
  const device = useCameraDevice('back');
  const {hasPermission, requestPermission} = useCameraPermission();
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [hasRequestedPermission, setHasRequestedPermission] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureRequest, setCaptureRequest] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    if (
      hasPermission ||
      hasRequestedPermission ||
      isRequestingPermission
    ) {
      return;
    }

    setHasRequestedPermission(true);
    setIsRequestingPermission(true);
    requestPermission()
      .catch(() => false)
      .finally(() => setIsRequestingPermission(false));
  }, [
    hasPermission,
    hasRequestedPermission,
    isRequestingPermission,
    requestPermission,
  ]);

  const capture = useCallback(async () => {
    if (!hasPermission || disabled || isCapturing) return;
    setIsCapturing(true);
    setCameraError(null);
    setCaptureRequest(value => value + 1);
  }, [disabled, hasPermission, isCapturing]);

  if (isRequestingPermission) {
    return (
      <View style={styles.messageContainer}>
        <ActivityIndicator color="#1565C0" size="large" />
        <Text style={styles.message}>Requesting camera permission…</Text>
      </View>
    );
  }

  if (!hasPermission) {
    return (
      <View style={styles.messageContainer}>
        <Text style={styles.permissionTitle}>Camera permission needed</Text>
        <Text style={styles.message}>
          {permissionDescription}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => requestPermission().catch(() => false)}
          style={styles.permissionButton}>
          <Text style={styles.permissionButtonText}>Allow Camera</Text>
        </Pressable>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.messageContainer}>
        <Text style={styles.permissionTitle}>Camera not found</Text>
        <Text style={styles.message}>
          Back camera is not available on this device. Please add medicines
          manually.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ActivePhotoCamera
        device={device}
        disabled={disabled}
        isActive={isActive}
        onCapture={async uri => {
          try { await onCapture(uri); }
          catch (error) { setCameraError(error instanceof Error ? error.message : 'Could not capture the bill.'); }
          finally { setIsCapturing(false); }
        }}
        onError={message => setCameraError(message)}
        onFinished={() => setIsCapturing(false)}
        captureRequest={captureRequest}
      />

      <View pointerEvents="none" style={styles.guide}>
        <Text style={styles.guideText}>{guideText}</Text>
      </View>

      {cameraError && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{cameraError}</Text>
        </View>
      )}

      <View style={styles.captureArea}>
        <Pressable
          accessibilityLabel={captureLabel}
          accessibilityRole="button"
          disabled={disabled || isCapturing}
          onPress={capture}
          style={({pressed}) => [
            styles.captureButton,
            pressed && styles.capturePressed,
            (disabled || isCapturing) && styles.captureDisabled,
          ]}>
          {isCapturing ? (
            <ActivityIndicator color="#1565C0" size="large" />
          ) : (
            <View style={styles.captureInner} />
          )}
        </Pressable>
          <Text style={styles.captureLabel}>{captureLabel}</Text>
      </View>
    </View>
  );
}

function ActivePhotoCamera({device, disabled, isActive, onCapture, onError, onFinished, captureRequest}: {
  device: NonNullable<ReturnType<typeof useCameraDevice>>;
  disabled: boolean;
  isActive: boolean;
  onCapture: (uri: string) => Promise<void>;
  onError: (message: string) => void;
  onFinished: () => void;
  captureRequest: number;
}): React.JSX.Element {
  const photoOutput = usePhotoOutput({containerFormat: 'jpeg', quality: 0.92, qualityPrioritization: 'quality'});
  const capture = useCallback(async () => {
    try {
      const photo = await photoOutput.capturePhotoToFile({enableShutterSound: true, flashMode: 'off'}, {});
      await onCapture(`file://${photo.filePath}`);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not capture the bill.');
    } finally { onFinished(); }
  }, [onCapture, onError, onFinished, photoOutput]);
  useEffect(() => { if (captureRequest > 0) capture().catch(() => undefined); }, [capture, captureRequest]);
  return <Camera device={device} enableNativeTapToFocusGesture isActive={isActive && !disabled} onError={error => onError(error.message)} outputs={[photoOutput]} style={StyleSheet.absoluteFill} />;
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#0F172A',
    flex: 1,
  },
  guide: {
    borderColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 2,
    left: 24,
    paddingTop: 12,
    position: 'absolute',
    right: 24,
    top: '18%',
    bottom: '28%',
  },
  guideText: {
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderRadius: 8,
    color: '#FFFFFF',
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  captureArea: {
    alignItems: 'center',
    bottom: 24,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  captureButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#16803C',
    borderRadius: 42,
    borderWidth: 5,
    height: 84,
    justifyContent: 'center',
    width: 84,
  },
  captureInner: {
    backgroundColor: '#16803C',
    borderRadius: 28,
    height: 56,
    width: 56,
  },
  capturePressed: {
    transform: [{scale: 0.95}],
  },
  captureDisabled: {
    opacity: 0.5,
  },
  captureLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 6,
  },
  messageContainer: {
    alignItems: 'center',
    backgroundColor: '#F5F9FC',
    flex: 1,
    justifyContent: 'center',
    padding: 28,
  },
  permissionTitle: {
    color: '#102A43',
    fontSize: 21,
    fontWeight: '700',
  },
  message: {
    color: '#64748B',
    fontSize: 16,
    lineHeight: 23,
    marginTop: 10,
    textAlign: 'center',
  },
  permissionButton: {
    alignItems: 'center',
    backgroundColor: '#1565C0',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 20,
    minHeight: 52,
    paddingHorizontal: 24,
  },
  permissionButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  errorBanner: {
    backgroundColor: 'rgba(185, 28, 28, 0.92)',
    left: 16,
    padding: 12,
    position: 'absolute',
    right: 16,
    top: 16,
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 16,
    textAlign: 'center',
  },
});
