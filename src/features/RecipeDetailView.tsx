import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { formatQuantity } from '../lib/inventoryLogic';
import { evaluateRecipeAvailability } from '../lib/recipeLogic';
import {
  evaluateRecipeRecommendation,
  formatExpiringMatchSummary,
} from '../lib/recommendationLogic';
import type { Recipe, RecipeAvailabilitySummary } from '../types/recipe';

interface RecipeDetailViewProps {
  recipe: Recipe;
  onBack: () => void;
  onEdit: (recipe: Recipe) => void;
  onDuplicate: (recipe: Recipe) => Promise<void>;
  onDelete: (recipe: Recipe) => void;
  onOpenCook: (recipe: Recipe, availability: RecipeAvailabilitySummary) => void;
  onAddMissingToShopping: (recipe: Recipe, targetServings: number) => void;
  onCheckMultiUse?: (recipe: Recipe, targetServings: number) => void;
  isOnline: boolean;
  busy?: boolean;
}

export const RecipeDetailView: React.FC<RecipeDetailViewProps> = ({
  recipe,
  onBack,
  onEdit,
  onDuplicate,
  onDelete,
  onOpenCook,
  onAddMissingToShopping,
  onCheckMultiUse,
  isOnline,
  busy = false,
}) => {
  const { items: inventoryItems } = useInventory();
  const [targetServings, setTargetServings] = useState<number>(recipe.servings);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setTargetServings(recipe.servings);
    setImageFailed(false);
  }, [recipe.id, recipe.servings]);

  const availability = useMemo(
    () => evaluateRecipeAvailability(recipe, inventoryItems, targetServings),
    [recipe, inventoryItems, targetServings]
  );

  const recommendation = useMemo(
    () => evaluateRecipeRecommendation(recipe, inventoryItems, availability),
    [recipe, inventoryItems, availability]
  );

  const totalTime = recipe.preparationTime + recipe.cookingTime;
  const isScaled = targetServings !== recipe.servings;

  return (
    <div className="space-y-5">
      {/* Navigation & Management Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Recipes
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onEdit(recipe)}
            disabled={!isOnline || busy}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-xs sm:text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-45 transition-colors"
          >
            <Pencil className="w-4 h-4" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => void onDuplicate(recipe)}
            disabled={!isOnline || busy}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-xs sm:text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-45 transition-colors"
          >
            <Copy className="w-4 h-4" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(recipe)}
            disabled={!isOnline || busy}
            aria-label={`Delete ${recipe.name}`}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[#C47C62]/30 bg-[#FFFDF7] px-3 py-2 text-xs sm:text-sm font-medium text-[#C47C62] hover:bg-[#C47C62]/10 disabled:opacity-45 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Recipe Hero Card */}
      <article className="overflow-hidden rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 shadow-xs">
        {recipe.imageUrl && !imageFailed ? (
          <div className="aspect-[16/7] w-full max-h-72 overflow-hidden bg-[#F5F0E6]">
            <img
              src={recipe.imageUrl}
              alt={recipe.name}
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="h-full w-full object-cover"
            />
          </div>
        ) : (
          <div className="h-24 w-full bg-gradient-to-r from-[#173D30]/10 via-[#A5B6A1]/20 to-[#C6A46A]/15 flex items-center px-6">
            <div className="flex items-center gap-2.5 text-[#173D30]/75">
              <UtensilsCrossed className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                {recipe.category}
              </span>
            </div>
          </div>
        )}

        <div className="p-5 sm:p-7 space-y-5">
          <div>
            <p className="text-xs font-medium text-[#173D30]/75 tabular-nums">
              <span>{recipe.category}</span>
              <span aria-hidden="true"> · </span>
              <span>Prep {recipe.preparationTime} min</span>
              <span aria-hidden="true"> · </span>
              <span>Cook {recipe.cookingTime} min</span>
              <span aria-hidden="true"> · </span>
              <span>Total {totalTime} min</span>
            </p>
            <h1 className="mt-1.5 font-serif text-2xl sm:text-3xl font-semibold text-[#102B23]">
              {recipe.name}
            </h1>
            {recipe.description && (
              <p className="mt-2 text-sm text-[#102B23]/75 leading-relaxed max-w-2xl">
                {recipe.description}
              </p>
            )}
            {recipe.tags && recipe.tags.length > 0 && (
              <p className="mt-2 text-xs text-[#102B23]/60">
                Tags: {recipe.tags.join(' · ')}
              </p>
            )}
            {recommendation.expiringMatches.length > 0 && (
              <div
                className={`mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  recommendation.expiringTodayCount > 0
                    ? 'border-[#C47C62]/30 bg-[#C47C62]/10 text-[#102B23]'
                    : 'border-[#C6A46A]/35 bg-[#C6A46A]/12 text-[#102B23]'
                }`}
              >
                <Sparkles
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    recommendation.expiringTodayCount > 0 ? 'text-[#C47C62]' : 'text-[#9E7835]'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  <span className="font-semibold">Helps prevent waste:</span> uses{' '}
                  {formatExpiringMatchSummary(recommendation.expiringMatches, 4)} (FEFO deducts
                  earliest-expiring batches first).
                </span>
              </div>
            )}
          </div>

          {/* Serving Scaler & Cook CTA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#173D30]/10 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium text-[#102B23]">Servings</span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTargetServings((prev) => Math.max(1, prev - 1))}
                  disabled={targetServings <= 1}
                  aria-label="Decrease servings"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-40 transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="min-w-[3.25rem] text-center font-serif text-xl font-semibold text-[#102B23] tabular-nums">
                  {targetServings}
                </span>
                <button
                  type="button"
                  onClick={() => setTargetServings((prev) => Math.min(100, prev + 1))}
                  disabled={targetServings >= 100}
                  aria-label="Increase servings"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-40 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {isScaled && (
                <button
                  type="button"
                  onClick={() => setTargetServings(recipe.servings)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 px-3 py-1.5 text-xs font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset ({recipe.servings})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!availability.readyToCook && (
                <button
                  type="button"
                  onClick={() => onAddMissingToShopping(recipe, targetServings)}
                  disabled={!isOnline || busy}
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] px-4 py-3 text-sm font-semibold text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Add Missing to List
                </button>
              )}

              {availability.multiUseCount > 0 && onCheckMultiUse && (
                <button
                  type="button"
                  onClick={() => onCheckMultiUse(recipe, targetServings)}
                  disabled={!isOnline || busy}
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#C6A46A]/55 bg-[#C6A46A]/15 px-4 py-3 text-sm font-semibold text-[#102B23] hover:bg-[#C6A46A]/25 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <AlertTriangle className="w-4 h-4 text-[#9E7835]" />
                  Check Multi-Use ({availability.multiUseCount})
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenCook(recipe, availability)}
                disabled={!isOnline || busy}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-3 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ChefHat className="w-4 h-4" />
                Cook This Recipe
              </button>
            </div>
          </div>
        </div>
      </article>

      {/* Ingredients & Instructions Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Scaled Ingredients + Live Availability */}
        <section
          aria-labelledby="recipe-ingredients-heading"
          className="lg:col-span-5 rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="recipe-ingredients-heading"
                className="font-serif text-lg font-semibold text-[#102B23]"
              >
                Ingredients
              </h2>
              <p className="mt-0.5 text-xs text-[#102B23]/65 tabular-nums">
                Scaled for {targetServings} {targetServings === 1 ? 'serving' : 'servings'}
                {isScaled ? ` (base ${recipe.servings})` : ''}
              </p>
            </div>

            <div className="text-right text-xs font-semibold tabular-nums">
              {availability.readyToCook ? (
                <span className="inline-flex items-center gap-1 text-[#173D30]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  All ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#9E7835]">
                  <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {availability.availableCount}/{availability.totalIngredients} ready
                </span>
              )}
            </div>
          </div>

          {availability.multiUseCount > 0 && (
            <div className="rounded-2xl border border-[#C6A46A]/45 bg-[#C6A46A]/12 p-3.5 space-y-2">
              <div className="flex items-start gap-2.5 text-xs text-[#102B23]">
                <AlertTriangle className="w-4 h-4 text-[#9E7835] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Reminder: Check multiple-use ingredients (
                    {availability.items
                      .filter((item) => item.isMultiUse)
                      .map((item) => item.ingredient.name)
                      .join(', ')}
                    )
                  </p>
                  <p className="mt-0.5 text-[#102B23]/75">
                    Confirm whether each is still available in your kitchen (to delete from your
                    shopping list) or not available (to add to your shopping list).
                  </p>
                </div>
              </div>
              {onCheckMultiUse && (
                <button
                  type="button"
                  onClick={() => onCheckMultiUse(recipe, targetServings)}
                  disabled={!isOnline || busy}
                  className="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-xs font-semibold text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-45 transition-colors"
                >
                  Check Availability &amp; Update Shopping List
                </button>
              )}
            </div>
          )}

          <ul className="divide-y divide-[#173D30]/10 border-t border-[#173D30]/10">
            {availability.items.map((item) => (
              <li key={item.ingredient.id} className="py-3 space-y-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold text-[#102B23]">
                    {item.ingredient.name}
                  </span>
                  <span className="text-sm font-semibold text-[#173D30] tabular-nums shrink-0">
                    {formatQuantity(item.scaledQuantity, item.ingredient.unit)}
                  </span>
                </div>

                {item.ingredient.notes && (
                  <p className="text-xs text-[#102B23]/60">{item.ingredient.notes}</p>
                )}

                {item.isMultiUse && (
                  <p className="text-xs font-medium text-[#9E7835]">
                    Long-term / multiple-use · Reminder: check kitchen availability
                  </p>
                )}

                {item.status === 'available' && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#173D30] tabular-nums">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      In stock ({formatQuantity(item.availableQuantity, item.ingredient.unit)})
                    </span>
                  </p>
                )}

                {item.status === 'partial' && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#9E7835] tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Have {formatQuantity(item.availableQuantity, item.ingredient.unit)} · missing{' '}
                      {formatQuantity(item.missingQuantity, item.ingredient.unit)}
                    </span>
                  </p>
                )}

                {item.status === 'incompatible_unit' && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#9E7835]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      In stock as{' '}
                      {item.incompatibleBatches
                        .map((b) => formatQuantity(b.quantity, b.unit))
                        .join(', ')}{' '}
                      (incompatible with {item.ingredient.unit})
                    </span>
                  </p>
                )}

                {item.status === 'missing' && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#C47C62] tabular-nums">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Missing {formatQuantity(item.missingQuantity, item.ingredient.unit)}
                    </span>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Cooking Instructions */}
        <section
          aria-labelledby="recipe-instructions-heading"
          className="lg:col-span-7 rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div>
            <h2
              id="recipe-instructions-heading"
              className="font-serif text-lg font-semibold text-[#102B23]"
            >
              Instructions
            </h2>
            <p className="mt-0.5 text-xs text-[#102B23]/65 tabular-nums">
              {recipe.instructions.length}{' '}
              {recipe.instructions.length === 1 ? 'step' : 'steps'}
            </p>
          </div>

          <ol className="divide-y divide-[#173D30]/10 border-t border-[#173D30]/10">
            {recipe.instructions.map((step, index) => (
              <li key={index} className="py-3.5 flex items-start gap-3.5">
                <span className="font-serif text-base font-semibold text-[#173D30] tabular-nums shrink-0 w-7">
                  {String(index + 1).padStart(2, '0')}.
                </span>
                <p className="text-sm text-[#102B23]/85 leading-relaxed">{step}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};
