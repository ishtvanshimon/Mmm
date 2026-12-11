import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Minus,
  Plus,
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
  computeShoppingNeedsFromRecipes,
  resolveMultiUseConfirmationActions,
} from '../lib/shoppingLogic';
import type { IncomingShoppingEntry } from '../services/shoppingService';
import type { Recipe } from '../types/recipe';
import type { MultiUseAvailabilityDecision } from '../types/shopping';

interface GenerateShoppingModalProps {
  open: boolean;
  initialRecipeSelections?: { recipeId: string; servings: number }[];
  onClose: () => void;
  onSuccess?: (result: {
    createdCount: number;
    updatedCount: number;
    deletedCount: number;
  }) => void;
}

export const GenerateShoppingModal: React.FC<GenerateShoppingModalProps> = ({
  open,
  initialRecipeSelections,
  onClose,
  onSuccess,
}) => {
  const { recipes } = useRecipes();
  const { items: inventoryItems } = useInventory();
  const { pendingItems, addGeneratedItems, removeItems } = useShopping();

  const [selectedServingsById, setSelectedServingsById] = useState<Record<string, number>>({});
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());
  const [multiUseDecisions, setMultiUseDecisions] = useState<
    Record<string, MultiUseAvailabilityDecision>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sessionKeyRef = useRef<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  const initialSelectionsKey = useMemo(
    () => (initialRecipeSelections ?? []).map((sel) => `${sel.recipeId}:${sel.servings}`).join('|'),
    [initialRecipeSelections]
  );

  useEffect(() => {
    if (!open) {
      sessionKeyRef.current = null;
      return;
    }
    if (sessionKeyRef.current === initialSelectionsKey) {
      return;
    }
    sessionKeyRef.current = initialSelectionsKey;

    setErrorMessage(null);
    setMultiUseDecisions({});
    const nextMap: Record<string, number> = {};
    if (initialRecipeSelections && initialRecipeSelections.length > 0) {
      for (const sel of initialRecipeSelections) {
        const safeServings = Math.max(1, Math.min(100, Math.round(sel.servings)));
        nextMap[sel.recipeId] = Math.min(100, (nextMap[sel.recipeId] ?? 0) + safeServings);
      }
    }
    setSelectedServingsById(nextMap);
  }, [open, initialSelectionsKey, initialRecipeSelections]);

  const selections = useMemo(() => {
    const list: { recipe: Recipe; targetServings: number }[] = [];
    for (const recipe of recipes) {
      const servings = selectedServingsById[recipe.id];
      if (servings && servings >= 1) {
        list.push({ recipe, targetServings: servings });
      }
    }
    return list;
  }, [recipes, selectedServingsById]);

  const candidates = useMemo(
    () => computeShoppingNeedsFromRecipes(selections, inventoryItems, pendingItems),
    [selections, inventoryItems, pendingItems]
  );

  const multiUseCandidates = useMemo(
    () => computeMultiUseChecksFromRecipes(selections, inventoryItems, pendingItems),
    [selections, inventoryItems, pendingItems]
  );

  // Sync checked state whenever candidates update
  useEffect(() => {
    if (!open) return;
    const next = new Set<string>();
    for (const c of candidates) {
      if (!c.alreadyCoveredBySameRecipes) {
        next.add(c.key);
      }
    }
    setCheckedKeys(next);
  }, [open, candidates]);

  if (!open) return null;

  const toggleRecipe = (recipe: Recipe) => {
    setSelectedServingsById((prev) => {
      const next = { ...prev };
      if (next[recipe.id]) {
        delete next[recipe.id];
      } else {
        next[recipe.id] = recipe.servings;
      }
      return next;
    });
  };

  const adjustRecipeServings = (recipeId: string, delta: number) => {
    setSelectedServingsById((prev) => {
      const current = prev[recipeId] ?? 1;
      const updated = Math.max(1, Math.min(100, current + delta));
      return { ...prev, [recipeId]: updated };
    });
  };

  const toggleCandidate = (key: string) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const setMultiUseDecision = (
    key: string,
    next: Exclude<MultiUseAvailabilityDecision, 'undecided'>
  ) => {
    setMultiUseDecisions((prev) => ({
      ...prev,
      [key]: prev[key] === next ? 'undecided' : next,
    }));
  };

  const selectedCandidates = candidates.filter((c) => checkedKeys.has(c.key));
  const multiUseActions = resolveMultiUseConfirmationActions(multiUseCandidates, multiUseDecisions);
  const decidedMultiUseCount = multiUseCandidates.filter(
    (c) => (multiUseDecisions[c.key] ?? 'undecided') !== 'undecided'
  ).length;
  const hasConfirmableActions = selectedCandidates.length > 0 || decidedMultiUseCount > 0;

  const handleConfirm = async () => {
    if (!hasConfirmableActions) return;
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const regularEntries: IncomingShoppingEntry[] = selectedCandidates.map((c) => ({
        productName: c.productName,
        quantity: c.quantity,
        unit: c.unit,
        category: c.category,
        sourceType: 'recipe',
        sourceRecipeIds: c.sourceRecipeIds,
        sourceRecipeNames: c.sourceRecipeNames,
      }));

      const multiUseAddEntries: IncomingShoppingEntry[] =
        multiUseActions.itemsToAddToShoppingList.map((item) => ({
          productName: item.productName,
          quantity: item.quantity,
          unit: item.unit,
          category: item.category,
          sourceType: 'recipe',
          sourceRecipeIds: item.sourceRecipeIds,
          sourceRecipeNames: item.sourceRecipeNames,
          isMultiUse: true,
        }));

      const allEntries = [...regularEntries, ...multiUseAddEntries];

      let deletedCount = 0;
      if (multiUseActions.itemIdsToDeleteFromShoppingList.length > 0) {
        deletedCount = await removeItems(multiUseActions.itemIdsToDeleteFromShoppingList);
      }

      let createdCount = 0;
      let updatedCount = 0;
      if (allEntries.length > 0) {
        const res = await addGeneratedItems(allEntries, { skipIfSameRecipeAlreadyIncluded: true });
        createdCount = res.createdCount;
        updatedCount = res.updatedCount;
      }

      onSuccess?.({ createdCount, updatedCount, deletedCount });
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to update shopping list from recipes.'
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
      aria-labelledby="gen-shopping-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#173D30]/10 text-[#173D30] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="gen-shopping-title"
                className="font-serif text-xl font-semibold text-[#102B23]"
              >
                Generate from Recipes
              </h2>
              <p className="mt-0.5 text-xs text-[#102B23]/70">
                Aggregates compatible ingredients across recipes and subtracts current inventory.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close recipe generator"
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

        {/* Recipe Selection */}
        <div className="mt-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-[#102B23]">1. Select Recipes & Servings</h3>
          {recipes.length === 0 ? (
            <p className="rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/60 p-4 text-xs text-[#102B23]/70">
              No household recipes saved yet. Create a recipe in the Recipes tab first.
            </p>
          ) : (
            <ul className="max-h-52 overflow-y-auto divide-y divide-[#173D30]/10 rounded-2xl border border-[#173D30]/12 bg-[#FFFDF7]">
              {recipes.map((recipe) => {
                const selectedServings = selectedServingsById[recipe.id];
                const isSelected = Boolean(selectedServings);

                return (
                  <li
                    key={recipe.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={submitting}
                        onChange={() => toggleRecipe(recipe)}
                        className="h-4 w-4 rounded border-[#173D30]/35 text-[#173D30] focus:ring-[#173D30]"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#102B23] truncate">{recipe.name}</p>
                        <p className="text-xs text-[#102B23]/60 tabular-nums">
                          {recipe.category} · Base {recipe.servings}{' '}
                          {recipe.servings === 1 ? 'serving' : 'servings'}
                        </p>
                      </div>
                    </label>

                    {isSelected && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => adjustRecipeServings(recipe.id, -1)}
                          disabled={selectedServings <= 1 || submitting}
                          aria-label={`Decrease servings for ${recipe.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] disabled:opacity-40"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="min-w-[2.5rem] text-center text-xs font-semibold text-[#102B23] tabular-nums">
                          {selectedServings} srv
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustRecipeServings(recipe.id, 1)}
                          disabled={selectedServings >= 100 || submitting}
                          aria-label={`Increase servings for ${recipe.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Missing Items Preview */}
        <div className="mt-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-[#102B23]">
            2. Missing Quantities to Add
          </h3>

          {selections.length === 0 ? (
            <p className="rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/60 p-4 text-xs text-[#102B23]/70">
              Choose at least one recipe above to calculate missing ingredients.
            </p>
          ) : candidates.length === 0 ? (
            <div className="rounded-2xl border border-[#173D30]/15 bg-[#A5B6A1]/20 p-4 flex items-center gap-2.5 text-sm text-[#173D30]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {multiUseCandidates.length > 0
                  ? 'All single-use ingredients are already covered by your inventory. Check the multiple-use ingredients below.'
                  : 'All required ingredients are already covered by your current inventory.'}
              </span>
            </div>
          ) : (
            <ul className="divide-y divide-[#173D30]/10 border-t border-b border-[#173D30]/10">
              {candidates.map((item) => {
                const checked = checkedKeys.has(item.key);
                return (
                  <li key={item.key} className="py-3 space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={submitting}
                          onChange={() => toggleCandidate(item.key)}
                          className="mt-1 h-4 w-4 rounded border-[#173D30]/35 text-[#173D30] focus:ring-[#173D30]"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#102B23]">
                            {item.productName}
                          </p>
                          <p className="text-xs text-[#102B23]/65 tabular-nums">
                            Need {formatQuantity(item.totalRequired, item.unit)}
                            <span aria-hidden="true"> · </span>
                            In stock {formatQuantity(item.availableInInventory, item.unit)}
                            {item.alreadyPendingQuantity > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>
                                  On list {formatQuantity(item.alreadyPendingQuantity, item.unit)}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </label>

                      <div className="text-right shrink-0">
                        <span className="text-sm font-semibold text-[#173D30] tabular-nums">
                          +{formatQuantity(item.quantity, item.unit)}
                        </span>
                      </div>
                    </div>

                    {item.hasIncompatibleInventory && (
                      <p className="pl-7 flex items-center gap-1.5 text-xs text-[#9E7835]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Also in stock as{' '}
                          {item.incompatibleBatches
                            .map((b) => formatQuantity(b.quantity, b.unit))
                            .join(', ')}{' '}
                          (cannot auto-convert to {item.unit}).
                        </span>
                      </p>
                    )}

                    {item.alreadyCoveredBySameRecipes && (
                      <p className="pl-7 text-xs text-[#173D30]/75">
                        Already added from {item.sourceRecipeNames.join(', ')} (unchecked to avoid
                        re-adding).
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Multiple-Use Ingredients Reminder */}
        {multiUseCandidates.length > 0 && (
          <div className="mt-5 space-y-2.5">
            <div className="rounded-2xl border border-[#C6A46A]/45 bg-[#C6A46A]/12 p-3.5 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#9E7835] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#102B23]">
                  3. Reminder: Check Multiple-Use Ingredients
                </h3>
                <p className="mt-0.5 text-xs text-[#102B23]/75">
                  Spices, herbs, oil, and other long-term items are not deducted automatically.
                  Check your kitchen: confirm <strong>Still available</strong> to delete from your
                  shopping list, or <strong>Not available</strong> to add to your shopping list.
                </p>
              </div>
            </div>

            <ul className="divide-y divide-[#173D30]/10 border-t border-b border-[#173D30]/10">
              {multiUseCandidates.map((item) => {
                const decision = multiUseDecisions[item.key] ?? 'undecided';
                return (
                  <li key={item.key} className="py-3 space-y-2">
                    <div>
                      <p className="text-sm font-semibold text-[#102B23]">{item.productName}</p>
                      <p className="text-xs text-[#102B23]/65 tabular-nums">
                        Recipe uses {formatQuantity(item.quantity, item.unit)}
                        {item.hasInventoryRecord && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>
                              In kitchen:{' '}
                              {item.inventoryBatches
                                .map((b) => formatQuantity(b.quantity, b.unit))
                                .join(', ')}
                            </span>
                          </>
                        )}
                      </p>
                      {item.alreadyOnShoppingList && (
                        <p className="mt-0.5 text-xs font-medium text-[#9E7835]">
                          Already on your shopping list — confirm &quot;Still available&quot; to
                          delete it.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMultiUseDecision(item.key, 'available')}
                        disabled={submitting}
                        className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          decision === 'available'
                            ? 'border-[#173D30] bg-[#173D30] text-[#FFFDF7]'
                            : 'border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] hover:bg-[#A5B6A1]/25'
                        }`}
                      >
                        {item.alreadyOnShoppingList ? (
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {item.alreadyOnShoppingList
                            ? 'Still available (delete from list)'
                            : 'Still available'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMultiUseDecision(item.key, 'not_available')}
                        disabled={submitting}
                        className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          decision === 'not_available'
                            ? 'border-[#C47C62] bg-[#C47C62] text-[#FFFDF7]'
                            : 'border-[#C47C62]/35 bg-[#FFFDF7] text-[#A5583F] hover:bg-[#C47C62]/10'
                        }`}
                      >
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                        <span>Not available (add to list)</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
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
            disabled={submitting || !hasConfirmableActions}
            className="min-h-[48px] rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
          >
            {(() => {
              if (submitting) return 'Updating Shopping List...';
              const addCount =
                selectedCandidates.length + multiUseActions.itemsToAddToShoppingList.length;
              const delCount = multiUseActions.itemIdsToDeleteFromShoppingList.length;
              if (addCount > 0 && delCount > 0) {
                return `Confirm (${addCount} add, ${delCount} remove)`;
              }
              if (addCount > 0) {
                return `Add ${addCount} ${addCount === 1 ? 'Item' : 'Items'} to List`;
              }
              if (delCount > 0) {
                return `Remove ${delCount} Available ${delCount === 1 ? 'Item' : 'Items'}`;
              }
              return 'Confirm Availability';
            })()}
          </button>
        </div>
      </div>
    </div>
  );
};
