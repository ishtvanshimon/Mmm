import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Copy,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CookRecipeModal } from '../components/CookRecipeModal';
import { GenerateShoppingModal } from '../components/GenerateShoppingModal';
import { MealPlanSlotModal } from '../components/MealPlanSlotModal';
import { MouseMascot } from '../components/MouseMascot';
import { useHousehold } from '../context/HouseholdContext';
import { useInventory } from '../context/InventoryContext';
import { useMealPlan } from '../context/MealPlanContext';
import { useRecipes } from '../context/RecipeContext';
import { getLocalIsoDate } from '../lib/inventoryLogic';
import {
  buildMealPlanSlotId,
  buildWeeklyRecipeSelections,
  evaluateWeeklyMealPlanReadiness,
  formatWeekRangeLabel,
  getMondayOfWeekIso,
  getWeekDates,
  shiftIsoDateDays,
} from '../lib/mealPlanLogic';
import { evaluateRecipeAvailability } from '../lib/recipeLogic';
import {
  MEAL_TYPE_LABELS,
  MEAL_TYPES,
  type DayOfWeek,
  type MealPlanSlot,
  type MealType,
} from '../types/mealPlan';
import type { Recipe, RecipeAvailabilitySummary } from '../types/recipe';

interface MealPlanViewProps {
  onOpenRecipes: () => void;
  onOpenShopping: () => void;
}

export const MealPlanView: React.FC<MealPlanViewProps> = ({
  onOpenRecipes,
  onOpenShopping,
}) => {
  const { isOnline } = useHousehold();
  const { items: inventoryItems } = useInventory();
  const { recipes, cookRecipe } = useRecipes();
  const {
    loading,
    getSlotsForWeek,
    saveSlot,
    adjustSlotServings,
    markSlotCooked,
    resetSlotCooked,
    removeSlot,
    clearWeek,
    copyWeek,
  } = useMealPlan();

  const todayIso = getLocalIsoDate();
  const currentWeekStart = useMemo(() => getMondayOfWeekIso(todayIso), [todayIso]);

  const [selectedWeekStart, setSelectedWeekStart] = useState<string>(currentWeekStart);
  const [slotModalTarget, setSlotModalTarget] = useState<{
    dayOfWeek: DayOfWeek;
    dayDisplayDate: string;
    mealType: MealType;
    existingSlot: MealPlanSlot | null;
  } | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [cookTarget, setCookTarget] = useState<{
    slot: MealPlanSlot;
    recipe: Recipe;
    availability: RecipeAvailabilitySummary;
  } | null>(null);
  const [deleteSlotTarget, setDeleteSlotTarget] = useState<MealPlanSlot | null>(null);
  const [clearWeekDialogOpen, setClearWeekDialogOpen] = useState(false);
  const [copyWeekDialogOpen, setCopyWeekDialogOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type?: 'success' | 'error';
    text: string;
    showShoppingLink?: boolean;
  } | null>(null);

  const weekDays = useMemo(() => getWeekDates(selectedWeekStart), [selectedWeekStart]);
  const weekRangeLabel = useMemo(
    () => formatWeekRangeLabel(selectedWeekStart),
    [selectedWeekStart]
  );

  const weekSlots = getSlotsForWeek(selectedWeekStart);
  const previousWeekStart = useMemo(
    () => shiftIsoDateDays(selectedWeekStart, -7),
    [selectedWeekStart]
  );
  const previousWeekSlots = getSlotsForWeek(previousWeekStart);

  const recipesById = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes]
  );

  const slotById = useMemo(
    () => new Map(weekSlots.map((slot) => [slot.id, slot])),
    [weekSlots]
  );

  const weeklySummary = useMemo(
    () => evaluateWeeklyMealPlanReadiness(weekSlots, recipes, inventoryItems),
    [weekSlots, recipes, inventoryItems]
  );

  const weeklyRecipeSelections = useMemo(
    () =>
      buildWeeklyRecipeSelections(weekSlots, recipes).map((sel) => ({
        recipeId: sel.recipe.id,
        servings: sel.targetServings,
      })),
    [weekSlots, recipes]
  );

  const isViewingCurrentWeek = selectedWeekStart === currentWeekStart;

  const handleOpenCookSlot = (slot: MealPlanSlot) => {
    if (!slot.recipeId) return;
    const recipe = recipesById.get(slot.recipeId);
    if (!recipe) {
      setFeedback({ type: 'error', text: 'The linked recipe was deleted from your cookbook.' });
      return;
    }
    const availability = evaluateRecipeAvailability(recipe, inventoryItems, slot.servings);
    setCookTarget({ slot, recipe, availability });
  };

  const handleConfirmCook = async (params: {
    idempotencyKey: string;
    plannedBatchDeductions: {
      itemId: string;
      productName: string;
      unit: string;
      totalDeducted: number;
    }[];
  }) => {
    if (!cookTarget) return;
    const result = await cookRecipe({
      recipe: { id: cookTarget.recipe.id, name: cookTarget.recipe.name },
      servingsCooked: cookTarget.slot.servings,
      idempotencyKey: params.idempotencyKey,
      plannedBatchDeductions: params.plannedBatchDeductions,
    });
    await markSlotCooked(cookTarget.slot.id, result.transaction.id);
    setFeedback({
      text: `Cooked ${cookTarget.recipe.name} (${cookTarget.slot.servings} srv) and updated inventory via FEFO.`,
    });
  };

  const handleAdjustServings = async (slot: MealPlanSlot, delta: number) => {
    const nextServings = Math.max(1, Math.min(100, slot.servings + delta));
    if (nextServings === slot.servings) return;
    setBusySlotId(slot.id);
    try {
      await adjustSlotServings(slot.id, nextServings);
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Could not update servings.',
      });
    } finally {
      setBusySlotId(null);
    }
  };

  const handleResetCooked = async (slot: MealPlanSlot) => {
    setBusySlotId(slot.id);
    try {
      await resetSlotCooked(slot.id);
      setFeedback({ type: 'success', text: `Marked "${slot.mealTitle}" as planned again.` });
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Could not reset cooked status.',
      });
    } finally {
      setBusySlotId(null);
    }
  };

  const handleConfirmDeleteSlot = async () => {
    if (!deleteSlotTarget) return;
    setBusyAction(true);
    try {
      await removeSlot(deleteSlotTarget.id);
      setFeedback({
        type: 'success',
        text: `Removed "${deleteSlotTarget.mealTitle}" from the week.`,
      });
      setDeleteSlotTarget(null);
    } catch (error) {
      setDeleteSlotTarget(null);
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Could not remove planned meal.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmClearWeek = async () => {
    setBusyAction(true);
    try {
      const removed = await clearWeek(weekSlots);
      setClearWeekDialogOpen(false);
      setFeedback({
        type: 'success',
        text: `Cleared ${removed} planned ${removed === 1 ? 'meal' : 'meals'} for ${weekRangeLabel}.`,
      });
    } catch (error) {
      setClearWeekDialogOpen(false);
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Could not clear this week.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmCopyPreviousWeek = async () => {
    setBusyAction(true);
    try {
      const res = await copyWeek(previousWeekSlots, selectedWeekStart);
      setCopyWeekDialogOpen(false);
      const skippedMsg =
        res.skippedCookedCount > 0
          ? ` (${res.skippedCookedCount} already-cooked ${
              res.skippedCookedCount === 1 ? 'slot' : 'slots'
            } kept unchanged)`
          : '';
      setFeedback({
        type: 'success',
        text: `Copied ${res.copiedCount} ${
          res.copiedCount === 1 ? 'meal' : 'meals'
        } from previous week${skippedMsg}.`,
      });
    } catch (error) {
      setCopyWeekDialogOpen(false);
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Could not copy previous week.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Primary Action */}
      <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#102B23]">
              Weekly Meal Planner
            </h1>
            <p className="mt-1 text-sm text-[#102B23]/70">
              Schedule Monday through Sunday lunches and dinners with live cumulative stock checks.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setGenerateOpen(true)}
            disabled={weeklyRecipeSelections.length === 0 || !isOnline}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            Generate Weekly Shopping List
          </button>
        </div>

        {/* Week Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#173D30]/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedWeekStart(shiftIsoDateDays(selectedWeekStart, -7))}
              aria-label="Previous week"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#F5F0E6]/70 text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="px-2">
              <p className="font-serif text-base sm:text-lg font-semibold text-[#102B23] tabular-nums">
                {weekRangeLabel}
              </p>
              <p className="text-xs text-[#102B23]/60">
                {isViewingCurrentWeek ? 'Current week (Mon – Sun)' : 'Planned week (Mon – Sun)'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSelectedWeekStart(shiftIsoDateDays(selectedWeekStart, 7))}
              aria-label="Next week"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#F5F0E6]/70 text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isViewingCurrentWeek && (
              <button
                type="button"
                onClick={() => setSelectedWeekStart(currentWeekStart)}
                className="min-h-[44px] rounded-xl border border-[#173D30]/20 px-3.5 py-2 text-xs font-semibold text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
              >
                This Week
              </button>
            )}
            {previousWeekSlots.length > 0 && (
              <button
                type="button"
                onClick={() => setCopyWeekDialogOpen(true)}
                disabled={!isOnline}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 px-3.5 py-2 text-xs font-semibold text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-50 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Previous Week
              </button>
            )}
            {weekSlots.length > 0 && (
              <button
                type="button"
                onClick={() => setClearWeekDialogOpen(true)}
                disabled={!isOnline}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#C47C62]/35 px-3.5 py-2 text-xs font-semibold text-[#A5583F] hover:bg-[#C47C62]/10 disabled:opacity-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Week
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#173D30]/10">
          <div className="rounded-xl bg-[#F5F0E6]/65 px-3.5 py-2.5">
            <p className="text-xs text-[#102B23]/65">Slots Planned</p>
            <p className="mt-0.5 font-serif text-xl font-semibold text-[#102B23] tabular-nums">
              {weeklySummary.totalPlanned} / 14
            </p>
          </div>
          <div className="rounded-xl bg-[#F5F0E6]/65 px-3.5 py-2.5">
            <p className="text-xs text-[#102B23]/65">Ready in Stock</p>
            <p className="mt-0.5 font-serif text-xl font-semibold text-[#173D30] tabular-nums">
              {weeklySummary.readyCount}
            </p>
          </div>
          <div className="rounded-xl bg-[#F5F0E6]/65 px-3.5 py-2.5">
            <p className="text-xs text-[#102B23]/65">Needs Shopping</p>
            <p
              className={`mt-0.5 font-serif text-xl font-semibold tabular-nums ${
                weeklySummary.needsShoppingCount > 0 ? 'text-[#C47C62]' : 'text-[#102B23]'
              }`}
            >
              {weeklySummary.needsShoppingCount}
            </p>
          </div>
          <div className="rounded-xl bg-[#F5F0E6]/65 px-3.5 py-2.5">
            <p className="text-xs text-[#102B23]/65">Cooked / Multi-Use</p>
            <p className="mt-0.5 font-serif text-xl font-semibold text-[#102B23] tabular-nums">
              {weeklySummary.cookedCount}{' '}
              <span className="text-xs font-sans font-normal text-[#9E7835]">
                · {weeklySummary.multiUseReminderCount} check
                {weeklySummary.multiUseReminderCount === 1 ? '' : 's'}
              </span>
            </p>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-[#102B23] ${
            feedback.type === 'error'
              ? 'border-[#C47C62]/35 bg-[#C47C62]/12'
              : 'border-[#173D30]/20 bg-[#A5B6A1]/22'
          }`}
        >
          <span>{feedback.text}</span>
          <div className="flex items-center gap-3">
            {feedback.showShoppingLink && (
              <button
                type="button"
                onClick={onOpenShopping}
                className="text-xs font-semibold text-[#173D30] underline underline-offset-2"
              >
                Open Shopping List
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-medium text-[#102B23]/70 hover:text-[#102B23]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center text-sm text-[#102B23]/65">
          Loading weekly meal plan...
        </div>
      ) : (
        <>
          {weekSlots.length === 0 && (
            <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-6 shadow-xs flex flex-col sm:flex-row items-center gap-4 justify-between">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 shrink-0">
                  <MouseMascot variant="empty" className="w-full h-full" />
                </div>
                <div>
                  <h2 className="font-serif text-lg font-semibold text-[#102B23]">
                    Fresh week ready to plan
                  </h2>
                  <p className="mt-0.5 text-sm text-[#102B23]/70 max-w-xl">
                    Tap any Lunch or Dinner slot below to schedule a household recipe or custom
                    meal.{' '}
                    {recipes.length === 0 && (
                      <button
                        type="button"
                        onClick={onOpenRecipes}
                        className="font-semibold text-[#173D30] underline underline-offset-2"
                      >
                        Create recipes first
                      </button>
                    )}
                  </p>
                </div>
              </div>
              {previousWeekSlots.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCopyWeekDialogOpen(true)}
                  disabled={!isOnline}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#173D30]/25 bg-[#F5F0E6] px-4 py-2 text-xs font-semibold text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-50 shrink-0"
                >
                  <Copy className="w-4 h-4" />
                  Copy Previous Week ({previousWeekSlots.length})
                </button>
              )}
            </section>
          )}

          {/* Monday - Sunday Schedule */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {weekDays.map((day) => {
              const isToday = day.isoDate === todayIso;

              return (
                <section
                  key={day.dayOfWeek}
                  aria-labelledby={`day-heading-${day.dayOfWeek}`}
                  className={`rounded-3xl bg-[#FFFDF7] p-4 sm:p-5 shadow-xs space-y-3 border ${
                    isToday ? 'border-[#173D30]/45 ring-1 ring-[#173D30]/15' : 'border-[#173D30]/12'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#173D30]/10">
                    <div className="flex items-baseline gap-2">
                      <h2
                        id={`day-heading-${day.dayOfWeek}`}
                        className="font-serif text-lg font-semibold text-[#102B23]"
                      >
                        {day.label}
                      </h2>
                      <span className="text-xs text-[#102B23]/60">{day.displayDate}</span>
                    </div>
                    {isToday && (
                      <span className="text-xs font-semibold text-[#173D30]">Today</span>
                    )}
                  </div>

                  <div className="space-y-3">
                    {MEAL_TYPES.map((mealType) => {
                      const slotId = buildMealPlanSlotId(
                        selectedWeekStart,
                        day.dayOfWeek,
                        mealType
                      );
                      const slot = slotById.get(slotId) ?? null;
                      const readiness = slot ? weeklySummary.readinessBySlotId[slot.id] : undefined;
                      const linkedRecipe = slot?.recipeId
                        ? recipesById.get(slot.recipeId)
                        : undefined;
                      const isSlotBusy = busySlotId === slotId;

                      if (!slot) {
                        return (
                          <button
                            key={mealType}
                            type="button"
                            disabled={!isOnline}
                            onClick={() =>
                              setSlotModalTarget({
                                dayOfWeek: day.dayOfWeek,
                                dayDisplayDate: day.displayDate,
                                mealType,
                                existingSlot: null,
                              })
                            }
                            className="w-full min-h-[52px] rounded-2xl border border-dashed border-[#173D30]/22 bg-[#F5F0E6]/45 px-4 py-3 flex items-center justify-between text-left hover:bg-[#F5F0E6] hover:border-[#173D30]/40 disabled:opacity-50 transition-colors"
                          >
                            <div className="flex items-center gap-2.5">
                              <CalendarDays className="w-4 h-4 text-[#173D30]/60" />
                              <span className="text-xs font-semibold uppercase tracking-wide text-[#102B23]/65">
                                {MEAL_TYPE_LABELS[mealType]}
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#173D30]">
                              <Plus className="w-3.5 h-3.5" />
                              Plan {MEAL_TYPE_LABELS[mealType]}
                            </span>
                          </button>
                        );
                      }

                      const isCooked = Boolean(slot.cookedAtMillis);

                      return (
                        <div
                          key={mealType}
                          className={`rounded-2xl border p-3.5 space-y-2.5 ${
                            isCooked
                              ? 'border-[#173D30]/15 bg-[#A5B6A1]/14'
                              : 'border-[#173D30]/15 bg-[#FFFDF7]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#173D30]/75">
                                {MEAL_TYPE_LABELS[mealType]}
                                {linkedRecipe && (
                                  <span className="font-normal text-[#102B23]/55">
                                    {' '}
                                    · {linkedRecipe.category}
                                  </span>
                                )}
                              </p>
                              <h3 className="mt-0.5 text-base font-semibold text-[#102B23] break-words">
                                {slot.mealTitle}
                              </h3>
                            </div>

                            {/* Servings stepper */}
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleAdjustServings(slot, -1)}
                                disabled={isCooked || slot.servings <= 1 || isSlotBusy || !isOnline}
                                aria-label={`Decrease servings for ${slot.mealTitle}`}
                                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] disabled:opacity-40"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="min-w-[2.75rem] text-center text-xs font-semibold text-[#102B23] tabular-nums">
                                {slot.servings} srv
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleAdjustServings(slot, 1)}
                                disabled={isCooked || slot.servings >= 100 || isSlotBusy || !isOnline}
                                aria-label={`Increase servings for ${slot.mealTitle}`}
                                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] disabled:opacity-40"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {slot.notes && (
                            <p className="text-xs text-[#102B23]/70 leading-relaxed">
                              {slot.notes}
                            </p>
                          )}

                          {/* Cumulative Availability Status */}
                          {readiness && (
                            <div className="space-y-1 text-xs">
                              {readiness.status === 'cooked' && (
                                <p className="flex items-center gap-1.5 font-medium text-[#173D30]">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Cooked & inventory updated</span>
                                </p>
                              )}
                              {readiness.status === 'ready' && (
                                <p className="flex items-center gap-1.5 font-medium text-[#173D30]">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    All {readiness.totalIngredients} ingredients in cumulative
                                    stock
                                  </span>
                                </p>
                              )}
                              {readiness.status === 'partial' && (
                                <p className="flex items-start gap-1.5 text-[#9E7835]">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>
                                    {readiness.availableCount}/{readiness.totalIngredients} in
                                    stock · Missing: {readiness.missingIngredientNames.join(', ')}
                                  </span>
                                </p>
                              )}
                              {readiness.status === 'missing' && (
                                <p className="flex items-start gap-1.5 text-[#C47C62]">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>
                                    Missing: {readiness.missingIngredientNames.join(', ')}
                                  </span>
                                </p>
                              )}
                              {readiness.status === 'incompatible_unit' && (
                                <p className="flex items-start gap-1.5 text-[#9E7835]">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>Unit mismatch with stock — check recipe measurements</span>
                                </p>
                              )}
                              {readiness.status === 'custom' && (
                                <p className="text-[#102B23]/60">
                                  Custom meal · No automatic inventory deduction
                                </p>
                              )}
                              {readiness.status === 'recipe_deleted' && (
                                <p className="flex items-center gap-1.5 text-[#C47C62]">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Linked recipe was removed from cookbook</span>
                                </p>
                              )}
                              {readiness.multiUseCount > 0 && !isCooked && (
                                <p className="text-[11px] font-medium text-[#9E7835]">
                                  Includes {readiness.multiUseCount} multiple-use{' '}
                                  {readiness.multiUseCount === 1 ? 'ingredient' : 'ingredients'}{' '}
                                  — check kitchen availability
                                </p>
                              )}
                            </div>
                          )}

                          {/* Slot Action Buttons */}
                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-[#173D30]/8">
                            {linkedRecipe && !isCooked && (
                              <button
                                type="button"
                                onClick={() => handleOpenCookSlot(slot)}
                                disabled={isSlotBusy || !isOnline}
                                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#173D30] px-3 py-1.5 text-xs font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
                              >
                                <ChefHat className="w-3.5 h-3.5" />
                                Cook
                              </button>
                            )}
                            {isCooked && (
                              <button
                                type="button"
                                onClick={() => void handleResetCooked(slot)}
                                disabled={isSlotBusy || !isOnline}
                                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 px-3 py-1.5 text-xs font-medium text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-50 transition-colors"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reset Cooked
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setSlotModalTarget({
                                  dayOfWeek: day.dayOfWeek,
                                  dayDisplayDate: day.displayDate,
                                  mealType,
                                  existingSlot: slot,
                                })
                              }
                              disabled={isSlotBusy || !isOnline}
                              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 px-3 py-1.5 text-xs font-medium text-[#102B23] hover:bg-[#F5F0E6] disabled:opacity-50 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteSlotTarget(slot)}
                              disabled={isSlotBusy || !isOnline}
                              aria-label={`Remove ${slot.mealTitle}`}
                              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#C47C62]/30 px-3 py-1.5 text-xs font-medium text-[#A5583F] hover:bg-[#C47C62]/10 disabled:opacity-50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* Plan / Edit Slot Modal */}
      {slotModalTarget && (
        <MealPlanSlotModal
          open={Boolean(slotModalTarget)}
          weekStartDate={selectedWeekStart}
          dayOfWeek={slotModalTarget.dayOfWeek}
          dayDisplayDate={slotModalTarget.dayDisplayDate}
          mealType={slotModalTarget.mealType}
          existingSlot={slotModalTarget.existingSlot}
          onClose={() => setSlotModalTarget(null)}
          onSave={async (input) => {
            await saveSlot(input);
            setFeedback({ text: `Saved "${input.mealTitle}" to your weekly meal plan.` });
          }}
          onResetCooked={async (slotId) => {
            await resetSlotCooked(slotId);
            setFeedback({ text: 'Cooked status cleared for this meal slot.' });
          }}
        />
      )}

      {/* Generate Weekly Shopping List Modal */}
      <GenerateShoppingModal
        open={generateOpen}
        initialRecipeSelections={weeklyRecipeSelections}
        onClose={() => setGenerateOpen(false)}
        onSuccess={({ createdCount, updatedCount, deletedCount }) => {
          const parts: string[] = [];
          if (createdCount > 0) {
            parts.push(`added ${createdCount} ${createdCount === 1 ? 'item' : 'items'}`);
          }
          if (updatedCount > 0) {
            parts.push(`updated ${updatedCount} ${updatedCount === 1 ? 'item' : 'items'}`);
          }
          if (deletedCount > 0) {
            parts.push(
              `removed ${deletedCount} available multi-use ${
                deletedCount === 1 ? 'item' : 'items'
              }`
            );
          }
          setFeedback({
            text:
              parts.length > 0
                ? `Weekly shopping list updated: ${parts.join(', ')}.`
                : 'Weekly shopping list checked — no changes needed.',
            showShoppingLink: createdCount > 0 || updatedCount > 0,
          });
        }}
      />

      {/* Cook Planned Meal Modal */}
      <CookRecipeModal
        open={Boolean(cookTarget)}
        recipe={cookTarget?.recipe ?? null}
        availability={cookTarget?.availability ?? null}
        onClose={() => setCookTarget(null)}
        onConfirm={handleConfirmCook}
      />

      {/* Confirm Remove Slot */}
      <ConfirmDialog
        open={Boolean(deleteSlotTarget)}
        title="Remove Planned Meal"
        description={`Remove "${deleteSlotTarget?.mealTitle ?? ''}" from this week's schedule? Your recipe and kitchen inventory will not be affected.`}
        confirmLabel="Remove Meal"
        destructive
        busy={busyAction}
        onCancel={() => setDeleteSlotTarget(null)}
        onConfirm={() => void handleConfirmDeleteSlot()}
      />

      {/* Confirm Clear Week */}
      <ConfirmDialog
        open={clearWeekDialogOpen}
        title="Clear Entire Week"
        description={`Remove all ${weekSlots.length} planned ${
          weekSlots.length === 1 ? 'meal' : 'meals'
        } for ${weekRangeLabel}? Inventory and saved recipes will stay untouched.`}
        confirmLabel="Clear Week"
        destructive
        busy={busyAction}
        onCancel={() => setClearWeekDialogOpen(false)}
        onConfirm={() => void handleConfirmClearWeek()}
      />

      {/* Confirm Copy Previous Week */}
      <ConfirmDialog
        open={copyWeekDialogOpen}
        title="Copy Previous Week"
        description={`Copy ${previousWeekSlots.length} planned ${
          previousWeekSlots.length === 1 ? 'meal' : 'meals'
        } into ${weekRangeLabel}? Any slots already marked cooked this week will be preserved.`}
        confirmLabel="Copy Meals"
        busy={busyAction}
        onCancel={() => setCopyWeekDialogOpen(false)}
        onConfirm={() => void handleConfirmCopyPreviousWeek()}
      />
    </div>
  );
};
