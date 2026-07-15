import firestore from '@react-native-firebase/firestore';
import appCheck from '@react-native-firebase/app-check';
import crashlytics from '@react-native-firebase/crashlytics';

/**
 * The native Firebase app is initialized from android/app/google-services.json.
 * Firestore persistence is enabled by default on Android; setting it explicitly
 * documents and protects the app's offline-first requirement.
 */
export const db = firestore();

let appCheckPromise: Promise<void> | undefined;

export function initializeAppCheck(): Promise<void> {
  if (!appCheckPromise) {
    appCheckPromise = (async () => {
      const provider = appCheck().newReactNativeFirebaseAppCheckProvider();
      provider.configure({
        android: {provider: __DEV__ ? 'debug' : 'playIntegrity'},
      });
      await appCheck().initializeAppCheck({
        provider,
        isTokenAutoRefreshEnabled: true,
      });
    })().catch(error => {
      crashlytics().recordError(
        error instanceof Error ? error : new Error(String(error)),
        'app_check_initialization',
      );
    });
  }
  return appCheckPromise;
}

let initializationPromise: Promise<void> | undefined;
const SERVER_SYNC_TIMEOUT_MS = 20000;

export function initializeFirestore(): Promise<void> {
  if (!initializationPromise) {
    initializationPromise = db.settings({
      persistence: true,
    }).catch(error => {
      console.warn(
        'Firestore settings initialization failed, continuing with defaults:',
        error,
      );
    });
  }

  return initializationPromise;
}

export const firestoreReady = initializeFirestore();
// Do not initialize Play Integrity during application startup. A release APK
// must still open when App Check has not been enabled in Firebase Console yet.
// Individual secured operations opt in once the Firebase project is configured.
export const appCheckReady = Promise.resolve();

function timeoutAfter(milliseconds: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => {
      reject(
        new Error(
          'Cloud sync timed out. Check phone internet, disable Private DNS/VPN/ad-blocker, then retry.',
        ),
      );
    }, milliseconds);
  });
}

export async function ensureFirestoreNetwork(): Promise<void> {
  await firestoreReady;
  await db.enableNetwork();
}

export async function waitForFirestoreServerSync(
  timeoutMs = SERVER_SYNC_TIMEOUT_MS,
): Promise<void> {
  await ensureFirestoreNetwork();
  await Promise.race([db.waitForPendingWrites(), timeoutAfter(timeoutMs)]);
}

export async function getWithTimeout(
  queryOrRef: any,
  timeoutMs = 1500,
): Promise<any> {
  let timeoutId: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('TIMEOUT'));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([
      queryOrRef.get({ source: 'server' }),
      timeoutPromise,
    ]);
    clearTimeout(timeoutId);
    return result;
  } catch (error: any) {
    clearTimeout(timeoutId);
    console.log(`Firestore get failed or timed out: ${error?.message || error}. Falling back to cache.`);
    return queryOrRef.get({ source: 'cache' });
  }
}
