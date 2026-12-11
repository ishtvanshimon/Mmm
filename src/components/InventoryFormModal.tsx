import React, { useEffect, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Package, ScanBarcode, X } from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { validateInventoryInput } from '../lib/inventoryLogic';
import type { BarcodePrefillDraft } from '../types/barcode';
import {
  ALL_DEFAULT_UNITS,
  COOKING_UNITS,
  INVENTORY_CATEGORIES,
  METRIC_UNITS,
  STORAGE_LOCATIONS,
  type InventoryFormInput,
  type InventoryItem,
  type StorageLocation,
} from '../types/inventory';

interface InventoryFormModalProps {
  open: boolean;
  editingItem?: InventoryItem | null;
  prefillData?: BarcodePrefillDraft | null;
  onRequestScan?: () => void;
  onClose: () => void;
  onSubmit: (input: InventoryFormInput, editingId?: string) => Promise<void>;
}

const CUSTOM_OPTION = '__custom__';

export const InventoryFormModal: React.FC<InventoryFormModalProps> = ({
  open,
  editingItem,
  prefillData,
  onRequestScan,
  onClose,
  onSubmit,
}) => {
  const isEditing = Boolean(editingItem);
  const hasPrefill = Boolean(!editingItem && prefillData);
  const showPlacementFields = isEditing || hasPrefill;

  const [productName, setProductName] = useState('');
  const [categorySelect, setCategorySelect] = useState<string>('Other');
  const [customCategory, setCustomCategory] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitSelect, setUnitSelect] = useState<string>('pcs');
  const [customUnit, setCustomUnit] = useState('');
  const [storageLocation, setStorageLocation] = useState<StorageLocation>('Pantry / Cupboard');
  const [expirationDate, setExpirationDate] = useState('');
  const [isMultiUse, setIsMultiUse] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [minimumStock, setMinimumStock] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [brand, setBrand] = useState('');
  const [barcode, setBarcode] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreviewError, setImagePreviewError] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setImagePreviewError(false);

    if (editingItem) {
      setProductName(editingItem.productName);
      const isPresetCategory = (INVENTORY_CATEGORIES as readonly string[]).includes(
        editingItem.category
      );
      if (isPresetCategory) {
        setCategorySelect(editingItem.category);
        setCustomCategory('');
      } else {
        setCategorySelect(CUSTOM_OPTION);
        setCustomCategory(editingItem.category);
      }

      setQuantity(String(editingItem.quantity));

      const isPresetUnit = (ALL_DEFAULT_UNITS as readonly string[]).includes(editingItem.unit);
      if (isPresetUnit) {
        setUnitSelect(editingItem.unit);
        setCustomUnit('');
      } else {
        setUnitSelect(CUSTOM_OPTION);
        setCustomUnit(editingItem.unit);
      }

      setStorageLocation(editingItem.storageLocation);
      setExpirationDate(editingItem.expirationDate ?? '');
      setIsMultiUse(Boolean(editingItem.isMultiUse));
      setMinimumStock(editingItem.minimumStock !== undefined ? String(editingItem.minimumStock) : '');
      setPurchaseDate(editingItem.purchaseDate ?? '');
      setBrand(editingItem.brand ?? '');
      setBarcode(editingItem.barcode ?? '');
      setImageUrl(editingItem.imageUrl ?? '');
      setNotes(editingItem.notes ?? '');
      setShowMoreDetails(
        Boolean(
          editingItem.minimumStock !== undefined ||
            editingItem.purchaseDate ||
            editingItem.brand ||
            editingItem.barcode ||
            editingItem.notes
        )
      );
    } else if (prefillData) {
      setProductName(prefillData.productName);
      const isPresetCategory = (INVENTORY_CATEGORIES as readonly string[]).includes(
        prefillData.category
      );
      if (isPresetCategory) {
        setCategorySelect(prefillData.category);
        setCustomCategory('');
      } else {
        setCategorySelect(CUSTOM_OPTION);
        setCustomCategory(prefillData.category);
      }

      setQuantity(String(prefillData.quantity));

      const isPresetUnit = (ALL_DEFAULT_UNITS as readonly string[]).includes(prefillData.unit);
      if (isPresetUnit) {
        setUnitSelect(prefillData.unit);
        setCustomUnit('');
      } else {
        setUnitSelect(CUSTOM_OPTION);
        setCustomUnit(prefillData.unit);
      }

      setStorageLocation(prefillData.storageLocation);
      setExpirationDate('');
      setIsMultiUse(Boolean(prefillData.isMultiUse));
      setMinimumStock('');
      setPurchaseDate('');
      setBrand(prefillData.brand ?? '');
      setBarcode(prefillData.barcode);
      setImageUrl(prefillData.imageUrl ?? '');
      setNotes('');
      setShowMoreDetails(Boolean(prefillData.brand));
    } else {
      setProductName('');
      setCategorySelect('Other');
      setCustomCategory('');
      setQuantity('1');
      setUnitSelect('pcs');
      setCustomUnit('');
      setStorageLocation('Pantry / Cupboard');
      setExpirationDate('');
      setIsMultiUse(false);
      setMinimumStock('');
      setPurchaseDate('');
      setBrand('');
      setBarcode('');
      setImageUrl('');
      setNotes('');
      setShowMoreDetails(false);
    }
  }, [open, editingItem, prefillData]);

  if (!open) return null;

  const resolvedCategory = categorySelect === CUSTOM_OPTION ? customCategory : categorySelect;
  const resolvedUnit = unitSelect === CUSTOM_OPTION ? customUnit : unitSelect;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const payload: InventoryFormInput = {
      productName,
      category: showPlacementFields ? resolvedCategory : 'Other',
      quantity,
      unit: resolvedUnit,
      storageLocation: showPlacementFields ? storageLocation : 'Pantry / Cupboard',
      expirationDate: expirationDate || undefined,
      purchaseDate: isEditing ? purchaseDate || undefined : undefined,
      minimumStock: minimumStock || undefined,
      brand: brand || undefined,
      barcode: barcode || undefined,
      imageUrl: imageUrl || undefined,
      notes: isEditing ? notes || undefined : undefined,
      isMultiUse: isMultiUse || undefined,
    };

    const validation = validateInventoryInput(payload, {
      allowZeroQuantity: Boolean(editingItem),
    });

    if (!validation.valid) {
      setErrorMessage(validation.errors[0] ?? 'Please check your ingredient details.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(payload, editingItem?.id);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to save ingredient batch.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/45 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="inventory-modal-title"
              className="font-serif text-xl font-semibold text-[#102B23]"
            >
              {editingItem
                ? 'Edit Inventory Batch'
                : hasPrefill
                ? 'Confirm Scanned Batch'
                : 'Add Ingredient'}
            </h2>
            <p className="mt-0.5 text-xs text-[#102B23]/65">
              {editingItem
                ? 'Updates this exact batch without creating duplicates.'
                : hasPrefill
                ? 'Review the prefilled details and add an optional expiration date before saving.'
                : 'Adds a new batch so items with different expiration dates stay separate.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close ingredient form"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scanned Product Summary Banner */}
        {hasPrefill && prefillData && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#173D30]/15 bg-[#F5F0E6]/75 p-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#173D30]/12 bg-[#FFFDF7] flex items-center justify-center">
                {imageUrl && !imagePreviewError ? (
                  <img
                    src={imageUrl}
                    alt={productName || 'Scanned product'}
                    referrerPolicy="no-referrer"
                    onError={() => setImagePreviewError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Package className="h-5 w-5 text-[#173D30]/45" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#173D30]">
                  {prefillData.source === 'open_food_facts'
                    ? 'Prefilled from Open Food Facts'
                    : prefillData.source === 'household_inventory'
                    ? 'Prefilled from household inventory'
                    : 'Manual entry with scanned barcode'}
                </p>
                <p className="mt-0.5 font-mono text-xs text-[#102B23]/65 truncate tabular-nums">
                  {prefillData.barcode}
                </p>
              </div>
            </div>
            {onRequestScan && (
              <button
                type="button"
                onClick={onRequestScan}
                disabled={submitting}
                className="min-h-[40px] shrink-0 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-1.5 text-xs font-semibold text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
              >
                Rescan
              </button>
            )}
          </div>
        )}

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
          {/* Product Name */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="inv-product-name" className="block text-sm font-medium text-[#102B23]">
                Product name
              </label>
              {!isEditing && !hasPrefill && onRequestScan && (
                <button
                  type="button"
                  onClick={onRequestScan}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#173D30] hover:underline"
                >
                  <ScanBarcode className="w-3.5 h-3.5" aria-hidden="true" />
                  Scan barcode instead
                </button>
              )}
            </div>
            <input
              id="inv-product-name"
              type="text"
              required
              maxLength={120}
              placeholder="e.g. Whole Milk, Roma Tomatoes"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
            />
          </div>

          {/* Quantity & Unit */}
          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-5">
              <label htmlFor="inv-quantity" className="block text-sm font-medium text-[#102B23]">
                Quantity
              </label>
              <input
                id="inv-quantity"
                type="number"
                step="any"
                min={editingItem ? '0' : '0.001'}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div className="col-span-7">
              <label htmlFor="inv-unit" className="block text-sm font-medium text-[#102B23]">
                Unit
              </label>
              <select
                id="inv-unit"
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
              <label htmlFor="inv-custom-unit" className="block text-sm font-medium text-[#102B23]">
                Custom unit
              </label>
              <input
                id="inv-custom-unit"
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

          {showPlacementFields && (
            <>
              {/* Storage Location */}
              <div>
                <span className="block text-sm font-medium text-[#102B23]">Storage location</span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-[#F5F0E6] p-1">
                  {STORAGE_LOCATIONS.map((loc) => {
                    const active = storageLocation === loc;
                    const shortLabel = loc === 'Pantry / Cupboard' ? 'Pantry' : loc;
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setStorageLocation(loc)}
                        className={`min-h-[44px] rounded-lg px-2 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#173D30] text-[#FFFDF7] shadow-xs'
                            : 'text-[#102B23]/75 hover:text-[#102B23]'
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Category */}
              <div>
                <label htmlFor="inv-category" className="block text-sm font-medium text-[#102B23]">
                  Category
                </label>
                <select
                  id="inv-category"
                  value={categorySelect}
                  onChange={(e) => setCategorySelect(e.target.value)}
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
                    htmlFor="inv-custom-category"
                    className="block text-sm font-medium text-[#102B23]"
                  >
                    Custom category name
                  </label>
                  <input
                    id="inv-custom-category"
                    type="text"
                    required
                    maxLength={60}
                    placeholder="e.g. Ferments, Baby Food"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          {/* Optional Expiration Date */}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="inv-expiration" className="block text-sm font-medium text-[#102B23]">
                Expiration date <span className="font-normal text-[#102B23]/55">(optional)</span>
              </label>
              {expirationDate && (
                <button
                  type="button"
                  onClick={() => setExpirationDate('')}
                  className="text-xs font-medium text-[#173D30] hover:underline"
                >
                  Clear date
                </button>
              )}
            </div>
            <input
              id="inv-expiration"
              type="date"
              value={expirationDate}
              onChange={(e) => setExpirationDate(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
            />
          </div>

          {/* Long-term / Multiple-use Ingredient Toggle */}
          <label className="flex items-start gap-3 rounded-xl border border-[#173D30]/15 bg-[#F5F0E6]/60 px-3.5 py-2.5 cursor-pointer">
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
                Spices, herbs, oil, tomato paste, etc. Gives a reminder to check kitchen
                availability instead of treating it as a single-use item.
              </span>
            </div>
          </label>

          {/* Optional Advanced Fields */}
          <div className="border-t border-[#173D30]/10 pt-2">
            <button
              type="button"
              onClick={() => setShowMoreDetails((v) => !v)}
              className="min-h-[44px] w-full flex items-center justify-between text-sm font-medium text-[#173D30]"
            >
              <span>
                {isEditing
                  ? 'Optional details (brand, barcode, low-stock alert, notes)'
                  : 'Optional details (brand, barcode, low-stock alert)'}
              </span>
              {showMoreDetails ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showMoreDetails && (
              <div className="mt-3 space-y-3.5">
                <div className={isEditing ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3.5'}>
                  <div>
                    <label
                      htmlFor="inv-min-stock"
                      className="block text-xs font-medium text-[#102B23]/80"
                    >
                      Low-stock alert threshold
                    </label>
                    <input
                      id="inv-min-stock"
                      type="number"
                      step="any"
                      min="0.001"
                      placeholder={`e.g. 1 ${resolvedUnit || 'unit'}`}
                      value={minimumStock}
                      onChange={(e) => setMinimumStock(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
                    />
                  </div>
                  {isEditing && (
                    <div>
                      <label
                        htmlFor="inv-purchase-date"
                        className="block text-xs font-medium text-[#102B23]/80"
                      >
                        Purchase date
                      </label>
                      <input
                        id="inv-purchase-date"
                        type="date"
                        value={purchaseDate}
                        onChange={(e) => setPurchaseDate(e.target.value)}
                        className="mt-1 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="inv-brand" className="block text-xs font-medium text-[#102B23]/80">
                    Brand
                  </label>
                  <input
                    id="inv-brand"
                    type="text"
                    maxLength={80}
                    placeholder="Optional brand name"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-barcode"
                    className="block text-xs font-medium text-[#102B23]/80"
                  >
                    Barcode (EAN / UPC)
                  </label>
                  <input
                    id="inv-barcode"
                    type="text"
                    inputMode="numeric"
                    maxLength={64}
                    placeholder="Optional barcode number"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 font-mono text-sm tabular-nums text-[#102B23] placeholder:font-sans focus:border-[#173D30] focus:outline-none"
                  />
                </div>

                {isEditing && (
                  <div>
                    <label htmlFor="inv-notes" className="block text-xs font-medium text-[#102B23]/80">
                      Notes
                    </label>
                    <textarea
                      id="inv-notes"
                      rows={2}
                      maxLength={500}
                      placeholder="Opened bottle, organic, sliced, etc."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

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
              {submitting
                ? 'Saving...'
                : editingItem
                ? 'Save Changes'
                : 'Add to Inventory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
