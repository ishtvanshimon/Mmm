import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChefHat, X } from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { formatQuantity } from '../lib/inventoryLogic';
import {
  aggregateBatchDeductions,
  generateCookingTransactionId,
} from '../lib/recipeLogic';
import type { Recipe, RecipeAvailabilitySummary } from '../types/recipe';

interface CookRecipeModalProps {
  open: boolean;
  recipe: Recipe | null;
  availability: RecipeAvailabilitySummary | null;
  onClose: () => void;
  onConfirm: (params: {
    idempotencyKey: string;
    plannedBatchDeductions: {
      itemId: string;
      productName: string;
      unit: string;
      totalDeducted: number;
    }[];
  }) => Promise<void>;
}

export const CookRecipeModal: React.FC<CookRecipeModalProps> = ({
  open,
  recipe,
  availability,
  onClose,
  onConfirm,
}) => {
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sessionKeyRef = useRef<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  useEffect(() => {
    if (!open || !recipe || !availability) {
      sessionKeyRef.current = null;
      return;
    }

    const nextSessionKey = `${recipe.id}:${availability.targetServings}`;
    if (sessionKeyRef.current === nextSessionKey) {
      return;
    }
    sessionKeyRef.current = nextSessionKey;

    setErrorMessage(null);
    setIdempotencyKey(generateCookingTransactionId());
    const initialIds = new Set<string>();
    for (const item of availability.items) {
      if (item.plannedDeductions.length > 0 && !item.isMultiUse) {
        initialIds.add(item.ingredient.id);
      }
    }
    setSelectedIds(initialIds);
  }, [open, recipe, availability]);

  const aggregatedDeductions = useMemo(() => {
    if (!availability) return [];
    return aggregateBatchDeductions(availability.items, selectedIds);
  }, [availability, selectedIds]);

  if (!open || !recipe || !availability) return null;

  const toggleIngredient = (ingredientId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ingredientId)) {
        next.delete(ingredientId);
      } else {
        next.add(ingredientId);
      }
      return next;
    });
  };

  const handleConfirm = async () => {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await onConfirm({
        idempotencyKey,
        plannedBatchDeductions: aggregatedDeductions,
      });
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not complete cooking deduction.'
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
      aria-labelledby="cook-modal-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#173D30]/10 text-[#173D30] flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <h2 id="cook-modal-title" className="font-serif text-xl font-semibold text-[#102B23]">
                Confirm Cooking Session
              </h2>
              <p className="mt-0.5 text-xs text-[#102B23]/70">
                {recipe.name} · {availability.targetServings}{' '}
                {availability.targetServings === 1 ? 'serving' : 'servings'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close cooking confirmation"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-3 text-sm text-[#102B23]/75 leading-relaxed">
          Review the ingredients to deduct from your household inventory. Expiring batches are
          consumed first (FEFO), and quantities will never go below zero.
        </p>

        {availability.multiUseCount > 0 && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#C6A46A]/45 bg-[#C6A46A]/12 px-3.5 py-2.5 text-xs text-[#102B23]">
            <AlertTriangle className="w-4 h-4 text-[#9E7835] shrink-0 mt-0.5" />
            <span>
              <strong>Multiple-use reminder:</strong>{' '}
              {availability.multiUseCount === 1 ? '1 ingredient is' : `${availability.multiUseCount} ingredients are`}{' '}
              marked long-term / multiple-use (such as spices, herbs, or oil) and left unchecked by
              default so whole containers aren&apos;t deducted unless you choose. Please check
              kitchen availability.
            </span>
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

        <ul className="mt-4 divide-y divide-[#173D30]/10 border-t border-b border-[#173D30]/10">
          {availability.items.map((item) => {
            const hasDeductible = item.plannedDeductions.length > 0;
            const checked = selectedIds.has(item.ingredient.id);
            const totalToConsume = item.plannedDeductions.reduce(
              (acc, p) => acc + p.deductInRecipeUnit,
              0
            );

            return (
              <li key={item.ingredient.id} className="py-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!hasDeductible || submitting}
                      onChange={() => toggleIngredient(item.ingredient.id)}
                      className="mt-1 h-4 w-4 rounded border-[#173D30]/35 text-[#173D30] focus:ring-[#173D30]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#102B23]">
                        {item.ingredient.name}
                      </p>
                      <p className="text-xs text-[#102B23]/70 tabular-nums">
                        Required: {formatQuantity(item.scaledQuantity, item.ingredient.unit)}
                        <span aria-hidden="true"> · </span>
                        Available: {formatQuantity(item.availableQuantity, item.ingredient.unit)}
                      </p>
                      {item.isMultiUse && (
                        <p className="text-[11px] font-medium text-[#9E7835]">
                          Long-term / multiple-use · Check availability in kitchen
                        </p>
                      )}
                    </div>
                  </label>

                  <div className="text-right shrink-0">
                    {hasDeductible && checked ? (
                      <span className="text-xs font-semibold text-[#173D30] tabular-nums">
                        −{formatQuantity(Math.round(totalToConsume * 1000) / 1000, item.ingredient.unit)}
                      </span>
                    ) : hasDeductible ? (
                      <span className="text-xs text-[#102B23]/55">Skipped</span>
                    ) : (
                      <span className="text-xs font-medium text-[#C47C62]">0 deducted</span>
                    )}
                  </div>
                </div>

                {hasDeductible && checked && (
                  <div className="pl-7 space-y-0.5 text-xs text-[#102B23]/65">
                    {item.plannedDeductions.map((batch) => (
                      <p key={`${item.ingredient.id}_${batch.itemId}`} className="tabular-nums">
                        Batch ({batch.storageLocation}
                        {batch.expirationDate ? ` · exp. ${batch.expirationDate}` : ' · no expiry'}):{' '}
                        {formatQuantity(batch.currentQuantity, batch.batchUnit)} →{' '}
                        <strong className="text-[#102B23]">
                          {formatQuantity(batch.remainingInBatchUnit, batch.batchUnit)}
                        </strong>
                      </p>
                    ))}
                  </div>
                )}

                {item.status === 'partial' && (
                  <p className="pl-7 flex items-center gap-1.5 text-xs text-[#9E7835]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Missing {formatQuantity(item.missingQuantity, item.ingredient.unit)} (only
                      available stock will be deducted).
                    </span>
                  </p>
                )}

                {item.status === 'missing' && (
                  <p className="pl-7 flex items-center gap-1.5 text-xs text-[#C47C62]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Not currently in inventory — nothing will be deducted.</span>
                  </p>
                )}

                {item.status === 'incompatible_unit' && (
                  <p className="pl-7 flex items-center gap-1.5 text-xs text-[#9E7835]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      In stock as{' '}
                      {item.incompatibleBatches
                        .map((b) => formatQuantity(b.quantity, b.unit))
                        .join(', ')}{' '}
                      (cannot auto-convert to {item.ingredient.unit}).
                    </span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex items-center gap-2 text-xs text-[#102B23]/65">
          <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0" />
          <span>
            {aggregatedDeductions.length > 0
              ? `${aggregatedDeductions.length} inventory ${
                  aggregatedDeductions.length === 1 ? 'batch' : 'batches'
                } will be updated in a single atomic transaction.`
              : 'No inventory batches selected for deduction — only the cooking log will be saved.'}
          </span>
        </div>

        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] rounded-xl border border-[#173D30]/20 px-4 py-2.5 text-sm font-medium text-[#102B23] hover:bg-[#F5F0E6] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={submitting}
            className="min-h-[48px] rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
          >
            {submitting
              ? 'Deducting Inventory...'
              : aggregatedDeductions.length > 0
              ? 'Confirm & Deduct Inventory'
              : 'Record Cooking Session'}
          </button>
        </div>
      </div>
    </div>
  );
};
