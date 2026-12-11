import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useInventory } from '../context/InventoryContext';
import { useRecipes } from '../context/RecipeContext';
import { useShopping } from '../context/ShoppingContext';
import { formatQuantity } from '../lib/inventoryLogic';
import {
  computeMultiUseChecksFromRecipes,
  resolveMultiUseConfirmationActions,
} from '../lib/shoppingLogic';
import type { Recipe } from '../types/recipe';
import type { MultiUseAvailabilityDecision } from '../types/shopping';

interface MultiUseCheckModalProps {
  open: boolean;
  selections: { recipeId: string; servings: number }[];
  onClose: () => void;
  onSuccess?: (result: {
    deletedCount: number;
    createdCount: number;
    updatedCount: number;
    confirmedAvailableCount: number;
  }) => void;
}

export const MultiUseCheckModal: React.FC<MultiUseCheckModalProps> = ({
  open,
  selections,
  onClose,
  onSuccess,
}) => {
  const { recipes } = useRecipes();
  const { items: inventoryItems } = useInventory();
  const { pendingItems, addGeneratedItems, removeItems } = useShopping();

  const [decisionsByKey, setDecisionsByKey] = useState<
    Record<string, MultiUseAvailabilityDecision>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sessionKeyRef = useRef<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  const selectionsKey = useMemo(
    () => selections.map((sel) => `${sel.recipeId}:${sel.servings}`).join('|'),
    [selections]
  );

  useEffect(() => {
    if (!open) {
      sessionKeyRef.current = null;
      return;
    }
    if (sessionKeyRef.current === selectionsKey) {
      return;
    }
    sessionKeyRef.current = selectionsKey;
    setDecisionsByKey({});
    setErrorMessage(null);
  }, [open, selectionsKey]);

  const recipeSelections = useMemo(() => {
    const list: { recipe: Recipe; targetServings: number }[] = [];
    for (const sel of selections) {
      const recipe = recipes.find((r) => r.id === sel.recipeId);
      if (recipe) {
        list.push({
          recipe,
          targetServings: Math.max(1, Math.min(100, Math.round(sel.servings))),
        });
      }
    }
    return list;
  }, [recipes, selections]);

  const candidates = useMemo(
    () => computeMultiUseChecksFromRecipes(recipeSelections, inventoryItems, pendingItems),
    [recipeSelections, inventoryItems, pendingItems]
  );

  const actions = useMemo(
    () => resolveMultiUseConfirmationActions(candidates, decisionsByKey),
    [candidates, decisionsByKey]
  );

  if (!open) return null;

  const setDecision = (key: string, next: Exclude<MultiUseAvailabilityDecision, 'undecided'>) => {
    setDecisionsByKey((prev) => ({
      ...prev,
      [key]: prev[key] === next ? 'undecided' : next,
    }));
  };

  const decidedCount = candidates.filter(
    (c) => (decisionsByKey[c.key] ?? 'undecided') !== 'undecided'
  ).length;
  const confirmedAvailableCount = candidates.filter(
    (c) => decisionsByKey[c.key] === 'available'
  ).length;

  const handleConfirm = async () => {
    if (decidedCount === 0) return;
    setErrorMessage(null);
    setSubmitting(true);

    try {
      let deletedCount = 0;
      let createdCount = 0;
      let updatedCount = 0;

      if (actions.itemIdsToDeleteFromShoppingList.length > 0) {
        deletedCount = await removeItems(actions.itemIdsToDeleteFromShoppingList);
      }

      if (actions.itemsToAddToShoppingList.length > 0) {
        const addRes = await addGeneratedItems(actions.itemsToAddToShoppingList, {
          skipIfSameRecipeAlreadyIncluded: true,
        });
        createdCount = addRes.createdCount;
        updatedCount = addRes.updatedCount;
      }

      onSuccess?.({
        deletedCount,
        createdCount,
        updatedCount,
        confirmedAvailableCount,
      });
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not update your shopping list for multiple-use ingredients.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const deleteCount = actions.itemIdsToDeleteFromShoppingList.length;
  const addCount = actions.itemsToAddToShoppingList.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/45 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="multi-use-modal-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#C6A46A]/20 text-[#9E7835] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="multi-use-modal-title"
                className="font-serif text-xl font-semibold text-[#102B23]"
              >
                Check Multiple-Use Ingredients
              </h2>
              <p className="mt-0.5 text-xs text-[#102B23]/70">
                Reminder: spices, herbs, oil, tomato paste, and similar items are not consumed all
                at once. Please check your kitchen before updating the shopping list.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close multiple-use availability check"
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

        {candidates.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/60 p-4 text-sm text-[#102B23]/75">
            No multiple-use ingredients found for the selected recipe.
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-[#173D30]/10 border-t border-b border-[#173D30]/10">
            {candidates.map((item) => {
              const decision = decisionsByKey[item.key] ?? 'undecided';
              return (
                <li key={item.key} className="py-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#102B23]">{item.productName}</p>
                      <p className="text-xs text-[#102B23]/65 tabular-nums">
                        Recipe needs {formatQuantity(item.quantity, item.unit)}
                        {item.hasInventoryRecord && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>
                              Tracked in kitchen:{' '}
                              {item.inventoryBatches
                                .map((b) => formatQuantity(b.quantity, b.unit))
                                .join(', ')}
                            </span>
                          </>
                        )}
                      </p>
                      {item.alreadyOnShoppingList && (
                        <p className="mt-0.5 text-xs font-medium text-[#9E7835]">
                          Currently on your shopping list — confirm &quot;Still available&quot; to
                          remove it.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDecision(item.key, 'available')}
                      disabled={submitting}
                      className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                        decision === 'available'
                          ? 'border-[#173D30] bg-[#173D30] text-[#FFFDF7]'
                          : 'border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] hover:bg-[#A5B6A1]/25'
                      }`}
                    >
                      {item.alreadyOnShoppingList ? (
                        <Trash2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <Check className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {item.alreadyOnShoppingList
                          ? 'Still available (remove from list)'
                          : 'Still available'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDecision(item.key, 'not_available')}
                      disabled={submitting}
                      className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                        decision === 'not_available'
                          ? 'border-[#C47C62] bg-[#C47C62] text-[#FFFDF7]'
                          : 'border-[#C47C62]/35 bg-[#FFFDF7] text-[#A5583F] hover:bg-[#C47C62]/10'
                      }`}
                    >
                      <ShoppingBag className="w-4 h-4 shrink-0" />
                      <span>Not available (add to list)</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {decidedCount > 0 && (
          <div className="mt-4 flex items-center gap-2 text-xs text-[#102B23]/75 tabular-nums">
            <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0" />
            <span>
              {deleteCount > 0 && `${deleteCount} will be deleted from shopping list`}
              {deleteCount > 0 && addCount > 0 && ' · '}
              {addCount > 0 && `${addCount} will be added to shopping list`}
              {deleteCount === 0 &&
                addCount === 0 &&
                `${confirmedAvailableCount} confirmed available (not currently on shopping list)`}
            </span>
          </div>
        )}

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
            disabled={submitting || decidedCount === 0}
            className="min-h-[48px] rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
          >
            {submitting
              ? 'Updating Shopping List...'
              : deleteCount > 0 && addCount > 0
              ? `Confirm (${deleteCount} remove, ${addCount} add)`
              : deleteCount > 0
              ? `Remove ${deleteCount} from Shopping List`
              : addCount > 0
              ? `Add ${addCount} to Shopping List`
              : 'Confirm Availability'}
          </button>
        </div>
      </div>
    </div>
  );
};
