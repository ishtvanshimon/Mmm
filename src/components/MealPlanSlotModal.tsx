import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Utensils,
  X,
} from 'lucide-react';
import { useRecipes } from '../context/RecipeContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import {
  DAY_LABELS,
  MEAL_TYPE_LABELS,
  type DayOfWeek,
  type MealPlanSlot,
  type MealPlanSlotFormInput,
  type MealType,
} from '../types/mealPlan';

interface MealPlanSlotModalProps {
  open: boolean;
  weekStartDate: string;
  dayOfWeek: DayOfWeek;
  dayDisplayDate: string;
  mealType: MealType;
  existingSlot: MealPlanSlot | null;
  onClose: () => void;
  onSave: (input: MealPlanSlotFormInput) => Promise<void>;
  onResetCooked?: (slotId: string) => Promise<void>;
}

type PlanEntryMode = 'recipe' | 'custom';

export const MealPlanSlotModal: React.FC<MealPlanSlotModalProps> = ({
  open,
  weekStartDate,
  dayOfWeek,
  dayDisplayDate,
  mealType,
  existingSlot,
  onClose,
  onSave,
  onResetCooked,
}) => {
  const { recipes, availabilityById } = useRecipes();

  const [mode, setMode] = useState<PlanEntryMode>('recipe');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState('');
  const [servings, setServings] = useState<number>(2);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setRecipeSearch('');

    if (existingSlot) {
      if (existingSlot.recipeId) {
        setMode('recipe');
        setSelectedRecipeId(existingSlot.recipeId);
        setCustomTitle('');
      } else {
        setMode('custom');
        setSelectedRecipeId('');
        setCustomTitle(existingSlot.mealTitle);
      }
      setServings(existingSlot.servings);
      setNotes(existingSlot.notes ?? '');
    } else {
      const defaultMode: PlanEntryMode = recipes.length > 0 ? 'recipe' : 'custom';
      setMode(defaultMode);
      setSelectedRecipeId('');
      setCustomTitle('');
      setServings(2);
      setNotes('');
    }
  }, [open, existingSlot, recipes.length]);

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    const sorted = [...recipes].sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
    if (!q) return sorted;
    return sorted.filter((recipe) => {
      const ingText = recipe.ingredients.map((i) => i.name).join(' ');
      return `${recipe.name} ${recipe.category} ${ingText}`.toLowerCase().includes(q);
    });
  }, [recipes, recipeSearch]);

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) ?? null,
    [recipes, selectedRecipeId]
  );

  if (!open) return null;

  const handleSelectRecipe = (recipeId: string) => {
    setSelectedRecipeId(recipeId);
    const recipe = recipes.find((r) => r.id === recipeId);
    if (recipe && (!existingSlot || existingSlot.recipeId !== recipeId)) {
      setServings(recipe.servings);
    }
  };

  const adjustServings = (delta: number) => {
    setServings((prev) => Math.max(1, Math.min(100, prev + delta)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (mode === 'recipe') {
      if (!selectedRecipe) {
        setErrorMessage('Select a household recipe or switch to Custom Meal.');
        return;
      }
    } else if (!customTitle.trim()) {
      setErrorMessage('Enter a meal title.');
      return;
    }

    setSubmitting(true);
    try {
      await onSave({
        weekStartDate,
        dayOfWeek,
        mealType,
        mealTitle: mode === 'recipe' && selectedRecipe ? selectedRecipe.name : customTitle,
        recipeId: mode === 'recipe' && selectedRecipe ? selectedRecipe.id : undefined,
        servings,
        notes,
      });
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to save planned meal.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetCooked = async () => {
    if (!existingSlot || !onResetCooked) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await onResetCooked(existingSlot.id);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to reset cooked status.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const scaleFactor =
    mode === 'recipe' && selectedRecipe && selectedRecipe.servings > 0
      ? Math.round((servings / selectedRecipe.servings) * 100) / 100
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/45 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meal-slot-modal-title"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#173D30]/10 text-[#173D30] flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="meal-slot-modal-title"
                className="font-serif text-xl font-semibold text-[#102B23]"
              >
                {existingSlot ? 'Edit Planned Meal' : 'Plan Meal'}
              </h2>
              <p className="mt-0.5 text-xs text-[#102B23]/70">
                {DAY_LABELS[dayOfWeek]} ({dayDisplayDate}) · {MEAL_TYPE_LABELS[mealType]}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close meal slot editor"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {existingSlot?.cookedAtMillis && (
          <div className="mt-4 rounded-xl border border-[#173D30]/20 bg-[#A5B6A1]/20 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 text-xs text-[#102B23]">
              <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0 mt-0.5" />
              <span>
                This meal slot is marked <strong>cooked</strong>. Updating it preserves cooked
                history unless you reset cooked status.
              </span>
            </div>
            {onResetCooked && (
              <button
                type="button"
                onClick={() => void handleResetCooked()}
                disabled={submitting}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#173D30]/25 bg-[#FFFDF7] px-3 py-1.5 text-xs font-semibold text-[#173D30] hover:bg-[#F5F0E6] shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Cooked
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

        {/* Entry Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-[#F5F0E6] p-1 border border-[#173D30]/10">
          <button
            type="button"
            onClick={() => setMode('recipe')}
            disabled={submitting}
            className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'recipe'
                ? 'bg-[#173D30] text-[#FFFDF7]'
                : 'text-[#102B23]/75 hover:text-[#102B23]'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Household Recipe
          </button>
          <button
            type="button"
            onClick={() => setMode('custom')}
            disabled={submitting}
            className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'custom'
                ? 'bg-[#173D30] text-[#FFFDF7]'
                : 'text-[#102B23]/75 hover:text-[#102B23]'
            }`}
          >
            <Utensils className="w-4 h-4" />
            Custom Meal
          </button>
        </div>

        {mode === 'recipe' ? (
          <div className="mt-4 space-y-2.5">
            <label htmlFor="meal-recipe-search" className="block text-xs font-semibold text-[#102B23]">
              Choose from Household Cookbook
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#102B23]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="meal-recipe-search"
                type="search"
                value={recipeSearch}
                onChange={(e) => setRecipeSearch(e.target.value)}
                placeholder="Search recipes by title or ingredient..."
                disabled={submitting}
                className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] pl-10 pr-3.5 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:outline-hidden focus:ring-2 focus:ring-[#173D30]"
              />
            </div>

            {recipes.length === 0 ? (
              <div className="rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/65 p-4 text-xs text-[#102B23]/75">
                No household recipes yet. Switch to <strong>Custom Meal</strong> above or create a
                recipe in the Recipes tab.
              </div>
            ) : filteredRecipes.length === 0 ? (
              <div className="rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/65 p-4 text-xs text-[#102B23]/75">
                No recipes match &ldquo;{recipeSearch}&rdquo;.
              </div>
            ) : (
              <ul className="max-h-56 overflow-y-auto divide-y divide-[#173D30]/10 rounded-2xl border border-[#173D30]/15 bg-[#FFFDF7]">
                {filteredRecipes.map((recipe) => {
                  const isSelected = selectedRecipeId === recipe.id;
                  const avail = availabilityById[recipe.id];
                  const readyText = avail?.readyToCook
                    ? 'Ready in stock'
                    : avail && avail.availableCount > 0
                    ? `${avail.availableCount}/${avail.totalIngredients} in stock`
                    : 'Needs ingredients';

                  return (
                    <li key={recipe.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectRecipe(recipe.id)}
                        disabled={submitting}
                        className={`w-full px-3.5 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                          isSelected ? 'bg-[#173D30]/8' : 'hover:bg-[#F5F0E6]/65'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#102B23] truncate">
                            {recipe.name}
                          </p>
                          <p className="text-xs text-[#102B23]/65 tabular-nums">
                            {recipe.category} · Base {recipe.servings}{' '}
                            {recipe.servings === 1 ? 'serving' : 'servings'} ·{' '}
                            <span
                              className={
                                avail?.readyToCook ? 'text-[#173D30] font-medium' : 'text-[#9E7835]'
                              }
                            >
                              {readyText}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-[#173D30] bg-[#173D30] text-[#FFFDF7]'
                              : 'border-[#173D30]/30'
                          }`}
                        >
                          {isSelected && <span className="w-2 h-2 rounded-full bg-[#FFFDF7]" />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-1.5">
            <label htmlFor="custom-meal-title" className="block text-xs font-semibold text-[#102B23]">
              Meal Description
            </label>
            <input
              id="custom-meal-title"
              type="text"
              maxLength={120}
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="e.g. Leftover lasagna, Dinner out, Soup & bread"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:outline-hidden focus:ring-2 focus:ring-[#173D30]"
            />
            <p className="text-[11px] text-[#102B23]/60">
              Custom meals appear on your schedule without deducting inventory automatically.
            </p>
          </div>
        )}

        {/* Servings */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/60 px-4 py-3">
          <div>
            <label htmlFor="meal-slot-servings" className="block text-xs font-semibold text-[#102B23]">
              Planned Servings
            </label>
            <p className="text-[11px] text-[#102B23]/65 tabular-nums">
              {scaleFactor !== null && selectedRecipe
                ? `Scales ${selectedRecipe.name} (${selectedRecipe.servings} base → ${scaleFactor}×)`
                : 'Number of portions to prepare'}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustServings(-1)}
              disabled={servings <= 1 || submitting}
              aria-label="Decrease planned servings"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] text-[#173D30] disabled:opacity-40"
            >
              <Minus className="w-4 h-4" />
            </button>
            <input
              id="meal-slot-servings"
              type="number"
              min={1}
              max={100}
              step={1}
              value={servings}
              disabled={submitting}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) {
                  setServings(Math.max(1, Math.min(100, Math.round(val))));
                }
              }}
              className="w-16 min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] text-center text-sm font-semibold text-[#102B23] tabular-nums focus:outline-hidden focus:ring-2 focus:ring-[#173D30]"
            />
            <button
              type="button"
              onClick={() => adjustServings(1)}
              disabled={servings >= 100 || submitting}
              aria-label="Increase planned servings"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] text-[#173D30] disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Notes */}
        <div className="mt-4 space-y-1.5">
          <label htmlFor="meal-slot-notes" className="block text-xs font-semibold text-[#102B23]">
            Notes (optional)
          </label>
          <textarea
            id="meal-slot-notes"
            rows={2}
            maxLength={300}
            value={notes}
            disabled={submitting}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Defrost chicken in the morning, double garlic..."
            className="w-full rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2.5 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:outline-hidden focus:ring-2 focus:ring-[#173D30]"
          />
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
            type="submit"
            disabled={submitting || (mode === 'recipe' && !selectedRecipe)}
            className="min-h-[48px] rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Saving Meal...' : existingSlot ? 'Save Changes' : 'Add to Week'}
          </button>
        </div>
      </form>
    </div>
  );
};
