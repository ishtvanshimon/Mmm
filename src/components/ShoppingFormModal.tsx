import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { inferShoppingCategory, validateShoppingItemInput } from '../lib/shoppingLogic';
import {
  ALL_DEFAULT_UNITS,
  COOKING_UNITS,
  INVENTORY_CATEGORIES,
  METRIC_UNITS,
} from '../types/inventory';
import type { ShoppingItem, ShoppingItemFormInput } from '../types/shopping';

interface ShoppingFormModalProps {
  open: boolean;
  editingItem?: ShoppingItem | null;
  onClose: () => void;
  onSubmit: (
    input: ShoppingItemFormInput,
    options: { editingId?: string; mergeCompatible: boolean }
  ) => Promise<void>;
}

const CUSTOM_OPTION = '__custom__';

export const ShoppingFormModal: React.FC<ShoppingFormModalProps> = ({
  open,
  editingItem,
  onClose,
  onSubmit,
}) => {
  const { items: inventoryItems } = useInventory();
  const isEditing = Boolean(editingItem);

  const [productName, setProductName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitSelect, setUnitSelect] = useState<string>('pcs');
  const [customUnit, setCustomUnit] = useState('');
  const [categorySelect, setCategorySelect] = useState<string>('Other');
  const [customCategory, setCustomCategory] = useState('');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [notes, setNotes] = useState('');
  const [isMultiUse, setIsMultiUse] = useState(false);
  const [mergeCompatible, setMergeCompatible] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);

    if (editingItem) {
      setProductName(editingItem.productName);
      setQuantity(String(editingItem.quantity));

      const isPresetUnit = (ALL_DEFAULT_UNITS as readonly string[]).includes(editingItem.unit);
      setUnitSelect(isPresetUnit ? editingItem.unit : CUSTOM_OPTION);
      setCustomUnit(isPresetUnit ? '' : editingItem.unit);

      const isPresetCat = (INVENTORY_CATEGORIES as readonly string[]).includes(editingItem.category);
      setCategorySelect(isPresetCat ? editingItem.category : CUSTOM_OPTION);
      setCustomCategory(isPresetCat ? '' : editingItem.category);
      setCategoryTouched(true);

      setNotes(editingItem.notes ?? '');
      setIsMultiUse(Boolean(editingItem.isMultiUse));
      setMergeCompatible(false);
    } else {
      setProductName('');
      setQuantity('1');
      setUnitSelect('pcs');
      setCustomUnit('');
      setCategorySelect('Other');
      setCustomCategory('');
      setCategoryTouched(false);
      setNotes('');
      setIsMultiUse(false);
      setMergeCompatible(true);
    }
  }, [open, editingItem]);

  if (!open) return null;

  const resolvedUnit = unitSelect === CUSTOM_OPTION ? customUnit : unitSelect;
  const resolvedCategory = categorySelect === CUSTOM_OPTION ? customCategory : categorySelect;

  const handleNameChange = (nextName: string) => {
    setProductName(nextName);
    if (!isEditing && !categoryTouched && nextName.trim().length >= 2) {
      const inferred = inferShoppingCategory(nextName, inventoryItems);
      if ((INVENTORY_CATEGORIES as readonly string[]).includes(inferred)) {
        setCategorySelect(inferred);
        setCustomCategory('');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const payload: ShoppingItemFormInput = {
      productName,
      quantity,
      unit: resolvedUnit,
      category: resolvedCategory,
      notes: notes || undefined,
      isMultiUse: isMultiUse || undefined,
    };

    const validation = validateShoppingItemInput(payload);
    if (!validation.valid) {
      setErrorMessage(validation.errors[0] ?? 'Please check your shopping item details.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(payload, {
        editingId: editingItem?.id,
        mergeCompatible,
      });
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to save shopping item.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/45 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shopping-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="shopping-modal-title" className="font-serif text-xl font-semibold text-[#102B23]">
              {isEditing ? 'Edit Shopping Item' : 'Add Shopping Item'}
            </h2>
            <p className="mt-0.5 text-xs text-[#102B23]/65">
              Synced immediately across your household devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close shopping item form"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#C47C62]/12 border border-[#C47C62]/30 px-3.5 py-3 text-sm text-[#102B23]"
          >
            <AlertCircle className="w-4 h-4 text-[#C47C62] shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="shop-name" className="block text-sm font-medium text-[#102B23]">
              Item name
            </label>
            <input
              id="shop-name"
              type="text"
              required
              maxLength={120}
              placeholder="e.g. Roma Tomatoes"
              value={productName}
              onChange={(e) => handleNameChange(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="shop-qty" className="block text-sm font-medium text-[#102B23]">
                Quantity
              </label>
              <input
                id="shop-qty"
                type="number"
                step="any"
                min="0.001"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="shop-unit" className="block text-sm font-medium text-[#102B23]">
                Unit
              </label>
              <select
                id="shop-unit"
                value={unitSelect}
                onChange={(e) => setUnitSelect(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              >
                <optgroup label="Metric Units">
                  {METRIC_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Cooking Units">
                  {COOKING_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </optgroup>
                <option value={CUSTOM_OPTION}>Custom unit...</option>
              </select>
            </div>
          </div>

          {unitSelect === CUSTOM_OPTION && (
            <div>
              <label htmlFor="shop-custom-unit" className="block text-sm font-medium text-[#102B23]">
                Custom unit
              </label>
              <input
                id="shop-custom-unit"
                type="text"
                required
                maxLength={32}
                placeholder="e.g. bunch, jar, loaf"
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="shop-category" className="block text-sm font-medium text-[#102B23]">
              Category
            </label>
            <select
              id="shop-category"
              value={categorySelect}
              onChange={(e) => {
                setCategoryTouched(true);
                setCategorySelect(e.target.value);
              }}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
            >
              {INVENTORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              <option value={CUSTOM_OPTION}>Custom category...</option>
            </select>
          </div>

          {categorySelect === CUSTOM_OPTION && (
            <div>
              <label
                htmlFor="shop-custom-category"
                className="block text-sm font-medium text-[#102B23]"
              >
                Custom category
              </label>
              <input
                id="shop-custom-category"
                type="text"
                required
                maxLength={60}
                placeholder="e.g. Bakery & Snacks"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="shop-notes" className="block text-sm font-medium text-[#102B23]">
              Notes <span className="font-normal text-[#102B23]/55">(optional)</span>
            </label>
            <input
              id="shop-notes"
              type="text"
              maxLength={300}
              placeholder="Brand preference or store note..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#173D30]/15 bg-[#F5F0E6]/60 px-3.5 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isMultiUse}
              onChange={(e) => setIsMultiUse(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#173D30]/35 text-[#173D30] focus:ring-[#173D30]"
            />
            <div className="min-w-0">
              <span className="block text-sm font-medium text-[#102B23]">
                Long-term / multiple-use ingredient
              </span>
              <span className="block text-xs text-[#102B23]/65">
                Spices, herbs, oil, tomato paste, etc. Preserves the multi-use flag when moved to
                inventory.
              </span>
            </div>
          </label>

          {!isEditing && (
            <label className="flex items-start gap-2.5 pt-1 text-xs text-[#102B23]/80 cursor-pointer">
              <input
                type="checkbox"
                checked={mergeCompatible}
                onChange={(e) => setMergeCompatible(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#173D30]/35 text-[#173D30] focus:ring-[#173D30]"
              />
              <span>
                Combine automatically if this item is already on the pending list with a compatible
                unit.
              </span>
            </label>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] rounded-xl border border-[#173D30]/20 px-4 py-2.5 text-sm font-medium text-[#102B23] hover:bg-[#F5F0E6] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add to List'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
