import {
  getDocument,
  nowTimestamp,
  updateDocument,
} from '../firebase/firestoreRest';
import {
  DEFAULT_SHOP_SETTINGS,
  normaliseShopSettings,
  type ShopSettings,
} from '../config/settings';
import {getFirebaseErrorMessage} from '../utils/errors';

const COLLECTION = 'appSettings';
const DOCUMENT_ID = 'shop';

export async function getShopSettings(): Promise<ShopSettings> {
  try {
    const document = await getDocument<Partial<ShopSettings>>(
      COLLECTION,
      DOCUMENT_ID,
    );

    return normaliseShopSettings(document?.data ?? DEFAULT_SHOP_SETTINGS);
  } catch (error) {
    throw new Error(
      `Unable to load shop settings: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export async function saveShopSettings(
  changes: Partial<ShopSettings>,
): Promise<ShopSettings> {
  const settings = normaliseShopSettings(changes);

  try {
    // updateDocument uses a Firestore merge, so this also creates the document
    // the first time the shop customises a setting.
    await updateDocument(COLLECTION, DOCUMENT_ID, {
      ...settings,
      updatedAt: nowTimestamp(),
    });
    return settings;
  } catch (error) {
    throw new Error(
      `Unable to save shop settings: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export const settingsService = {getShopSettings, saveShopSettings};
