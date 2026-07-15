import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {categoryService} from '../services/categoryService';
import type {Category} from '../types';
import {showErrorToast, showSuccessToast} from '../utils/toast';

interface CategoryPickerProps {
  disabled?: boolean;
  categoryId?: string;
  categoryName?: string;
  onChange: (category: {categoryId: string; categoryName: string}) => void;
}

export function CategoryPicker({
  disabled = false,
  categoryId,
  categoryName = '',
  onChange,
}: CategoryPickerProps): React.JSX.Element {
  const [categories, setCategories] = useState<Category[]>([]);
  const [draftName, setDraftName] = useState(categoryName);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraftName(categoryName);
  }, [categoryName]);

  const loadCategories = useCallback(() => {
    setIsLoading(true);
    categoryService
      .getCategories()
      .then(setCategories)
      .catch(error =>
        showErrorToast(
          error instanceof Error ? error.message : 'Could not load categories.',
        ),
      )
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const saveCategory = async () => {
    const cleanName = draftName.trim();
    if (!cleanName) {
      showErrorToast('Enter category name.');
      return;
    }

    setIsSaving(true);
    try {
      const category = await categoryService.upsertCategory(cleanName);
      setCategories(current => {
        const withoutExisting = current.filter(item => item.id !== category.id);
        return [...withoutExisting, category].sort((left, right) =>
          left.name.localeCompare(right.name),
        );
      });
      onChange({categoryId: category.id, categoryName: category.name});
      showSuccessToast('Category saved');
    } catch (error) {
      showErrorToast(
        error instanceof Error ? error.message : 'Could not save category.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Category</Text>
      <TextInput
        editable={!disabled && !isSaving}
        onChangeText={setDraftName}
        placeholder="Tablets / Syrups / Veterinary / Other"
        placeholderTextColor="#7B8794"
        style={styles.input}
        value={draftName}
      />
      <View style={styles.chipRow}>
        {isLoading ? (
          <ActivityIndicator color="#1565C0" size="small" />
        ) : (
          categories.map(category => {
            const selected =
              category.id === categoryId ||
              category.name.toLowerCase() === categoryName.toLowerCase();

            return (
              <Pressable
                accessibilityRole="button"
                disabled={disabled || isSaving}
                key={category.id}
                onPress={() => {
                  setDraftName(category.name);
                  onChange({
                    categoryId: category.id,
                    categoryName: category.name,
                  });
                }}
                style={[styles.chip, selected && styles.chipSelected]}>
                <Text
                  style={[
                    styles.chipText,
                    selected && styles.chipTextSelected,
                  ]}>
                  {category.name}
                </Text>
              </Pressable>
            );
          })
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={disabled || isSaving || !draftName.trim()}
        onPress={saveCategory}
        style={[styles.addButton, (disabled || isSaving) && styles.disabled]}>
        <Text style={styles.addButtonText}>
          {isSaving ? 'Saving category...' : '+ Add / Use Category'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 12,
  },
  label: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 9,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 12,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 8,
    minHeight: 30,
  },
  chip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipSelected: {
    backgroundColor: '#E8F5E9',
    borderColor: '#16803C',
  },
  chipText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '800',
  },
  chipTextSelected: {
    color: '#1B5E20',
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    borderColor: '#1565C0',
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 44,
  },
  addButtonText: {
    color: '#1565C0',
    fontSize: 15,
    fontWeight: '900',
  },
  disabled: {
    opacity: 0.6,
  },
});
