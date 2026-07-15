import {
  nowTimestamp,
  queryDocuments,
  setDocument,
} from '../firebase/firestoreRest';
import type {Category} from '../types';
import {getFirebaseErrorMessage} from '../utils/errors';

const COLLECTION = 'categories';

export const DEFAULT_CATEGORY_NAMES = [
  'Tablets',
  'Syrups',
  'Injections',
  'Ointments',
  'Drops',
  'Veterinary',
  'Other',
] as const;

function safeId(value: string): string {
  const clean = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return clean || `category-${Date.now()}`;
}

function normalizeCategoryName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function withId(document: {id: string; data: Omit<Category, 'id'>}): Category {
  return {id: document.id, ...document.data};
}

async function ensureDefaultCategories(): Promise<void> {
  const timestamp = nowTimestamp();

  await Promise.all(
    DEFAULT_CATEGORY_NAMES.map(name =>
      setDocument<Omit<Category, 'id'>>(COLLECTION, safeId(name), {
        name,
        normalizedName: name.toLowerCase(),
        createdAt: timestamp,
        updatedAt: timestamp,
      }).catch(() => undefined),
    ),
  );
}

export async function getCategories(): Promise<Category[]> {
  try {
    let documents = await queryDocuments<Omit<Category, 'id'>>(COLLECTION, {
      orderBy: [{field: 'name'}],
      limit: 100,
    });

    if (documents.length === 0) {
      await ensureDefaultCategories();
      documents = await queryDocuments<Omit<Category, 'id'>>(COLLECTION, {
        orderBy: [{field: 'name'}],
        limit: 100,
      });
    }

    return documents
      .map(withId)
      .sort((left, right) => left.name.localeCompare(right.name));
  } catch (error) {
    throw new Error(
      `Unable to load categories: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export async function upsertCategory(name: string): Promise<Category> {
  const cleanName = normalizeCategoryName(name);

  if (!cleanName) {
    throw new Error('Category name is required.');
  }

  const id = safeId(cleanName);
  const timestamp = nowTimestamp();
  const data: Omit<Category, 'id'> = {
    name: cleanName,
    normalizedName: cleanName.toLowerCase(),
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  try {
    await setDocument<Omit<Category, 'id'>>(COLLECTION, id, data);
    return {id, ...data};
  } catch (error) {
    throw new Error(
      `Unable to save category: ${getFirebaseErrorMessage(error)}`,
    );
  }
}

export const categoryService = {
  getCategories,
  upsertCategory,
};
