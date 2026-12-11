import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ShoppingBag, X } from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { formatQuantity } from '../lib/inventoryLogic';
import { generatePurchaseTransactionId, validatePurchaseConfirmInput } from '../lib/shoppingLogic';
import { STORAGE_LOCATIONS, type StorageLocation } from '../types/inventory';
import type { PurchaseConfirmInput, ShoppingItem } from '../types/shopping';

interface ConfirmPurchaseModalProps {
  open: boolean;
  item: ShoppingItem | null;
  onClose: () => void;
  onConfirm: (item: ShoppingItem, input: PurchaseConfirmInput) => Promise<void>;
}

function suggestStorageLocation(category: string): StorageLocation {
  const lower = category.toLowerCase();
  if (
    lower.includes('frozen')
  ) {
    return 'Freezer';
  }
  if (
    lower.includes('dairy') ||
    lower.includes('meat') ||
    lower.includes('fish') ||
    lower.includes('egg') ||
    lower.includes('fruit') ||
    lower.includes('vegetable')
  ) {
    return 'Fridge';
  }
  return 'Pantry / Cupboard';
}

export const ConfirmPurchaseModal: React.FC<ConfirmPurchaseModalProps> = ({
  open,
  item,
  onClose,
  onConfirm,
}) => {
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [purchasedQuantity, setPurchasedQuantity] = useState('');
  const [storageLocation, setStorageLocation] = useState<StorageLocation>('Pantry / Cupboard');
  const [expirationDate, setExpirationDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sessionKeyRef = useRef<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  useEffect(() => {
    if (!open || !item) {
      sessionKeyRef.current = null;
      return;
    }

    if (sessionKeyRef.current === item.id) {
      return;
    }
    sessionKeyRef.current = item.id;

    setErrorMessage(null);
    setIdempotencyKey(generatePurchaseTransactionId());
    setPurchasedQuantity(String(item.quantity));
    setStorageLocation(suggestStorageLocation(item.category));
    setExpirationDate('');
  }, [open, item]);

  if (!open || !item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const payload: PurchaseConfirmInput = {
      shoppingItemId: item.id,
      idempotencyKey,
      purchasedQuantity,
      unit: item.unit,
      storageLocation,
      expirationDate: expirationDate || undefined,
    };

    const validation = validatePurchaseConfirmInput(payload);
    if (!validation.valid) {
      setErrorMessage(validation.errors[0] ?? 'Please check the purchased details.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(item, payload);
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to confirm purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/45 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#173D30]/10 text-[#173D30] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="purchase-modal-title"
                className="font-serif text-xl font-semibold text-[#102B23]"
              >
                Confirm Purchase
              </h2>
              <p className="mt-0.5 text-xs text-[#102B23]/70">
                {item.productName} · Listed {formatQuantity(item.quantity, item.unit)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close purchase confirmation"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-3 text-sm text-[#102B23]/75 leading-relaxed">
          Enter the actual amount you bought and where it is stored. Confirming creates a new
          inventory batch and marks this shopping item as purchased.
        </p>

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
          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-8">
              <label htmlFor="pur-qty" className="block text-sm font-medium text-[#102B23]">
                Actual purchased quantity
              </label>
              <input
                id="pur-qty"
                type="number"
                step="any"
                min="0.001"
                required
                value={purchasedQuantity}
                onChange={(e) => setPurchasedQuantity(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div className="col-span-4">
              <span className="block text-sm font-medium text-[#102B23]">Unit</span>
              <div className="mt-1.5 min-h-[44px] rounded-xl border border-[#173D30]/12 bg-[#F5F0E6] px-3.5 py-2 text-sm font-medium text-[#102B23]/80 flex items-center">
                {item.unit}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="pur-location" className="block text-sm font-medium text-[#102B23]">
              Storage location
            </label>
            <select
              id="pur-location"
              value={storageLocation}
              onChange={(e) => setStorageLocation(e.target.value as StorageLocation)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
            >
              {STORAGE_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pur-expiry" className="block text-sm font-medium text-[#102B23]">
              Expiration date <span className="font-normal text-[#102B23]/55">(optional)</span>
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="pur-expiry"
                type="date"
                value={expirationDate}
                onChange={(e) => setExpirationDate(e.target.value)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
              {expirationDate && (
                <button
                  type="button"
                  onClick={() => setExpirationDate('')}
                  className="min-h-[44px] rounded-xl border border-[#173D30]/20 px-3 text-xs font-medium text-[#102B23]/75 hover:bg-[#F5F0E6]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#102B23]/65">
            <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0" />
            <span>Protected against duplicate additions if submitted twice.</span>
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
              {submitting ? 'Adding to Inventory...' : 'Confirm Purchase & Add Stock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
