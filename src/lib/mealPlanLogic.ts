import {
  getLocalIsoDate,
  isValidIsoCalendarDate,
  roundQuantity,
} from './inventoryLogic';
import {
  isIngredientMultiUse,
  planFefoDeductionForIngredient,
  scaleIngredientQuantity,
} from './recipeLogic';
import type { InventoryItem } from '../types/inventory';
import {
  DAY_LABELS,
  DAY_SHORT_LABELS,
  DAYS_OF_WEEK,
  MEAL_TYPES,
  type DayOfWeek,
  type MealPlanSlot,
  type MealPlanSlotFormInput,
  type MealPlanValidationResult,
  type MealType,
  type SlotReadinessStatus,
  type WeekDayDescriptor,
  type WeeklyMealPlanSummary,
  type WeeklySlotReadiness,
} from '../types/mealPlan';
import type { Recipe } from '../types/recipe';
import type { RecipeShoppingSelection } from '../types/shopping';

const SLOT_ID_SAFE_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const base = parseUtcDate(isoDate);
  const shifted = new Date(base.getTime() + deltaDays * 86_400_000);
  return formatUtcIsoDate(shifted);
}

/**
 * Returns the Monday ISO calendar date (YYYY-MM-DD) for the week containing referenceIsoDate.
 */
export function getMondayOfWeekIso(referenceIsoDate: string = getLocalIsoDate()): string {
  const safeRef = isValidIsoCalendarDate(referenceIsoDate)
    ? referenceIsoDate
    : getLocalIsoDate();
  const utc = parseUtcDate(safeRef);
  const utcDay = utc.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const offsetToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  return shiftIsoDateDays(safeRef, offsetToMonday);
}

export function isMondayIsoDate(isoDate: string): boolean {
  if (!isValidIsoCalendarDate(isoDate)) return false;
  return parseUtcDate(isoDate).getUTCDay() === 1;
}

export function getWeekDates(weekStartDate: string): WeekDayDescriptor[] {
  const mondayIso = isMondayIsoDate(weekStartDate)
    ? weekStartDate
    : getMondayOfWeekIso(weekStartDate);

  return DAYS_OF_WEEK.map((dayOfWeek, index) => {
    const isoDate = shiftIsoDateDays(mondayIso, index);
    const utc = parseUtcDate(isoDate);
    const displayDate = `${MONTH_SHORT_NAMES[utc.getUTCMonth()]} ${utc.getUTCDate()}`;
    return {
      dayOfWeek,
      label: DAY_LABELS[dayOfWeek],
      shortLabel: DAY_SHORT_LABELS[dayOfWeek],
      isoDate,
      displayDate,
    };
  });
}

export function formatWeekRangeLabel(weekStartDate: string): string {
  const days = getWeekDates(weekStartDate);
  const first = parseUtcDate(days[0].isoDate);
  const last = parseUtcDate(days[6].isoDate);

  const firstMonth = MONTH_SHORT_NAMES[first.getUTCMonth()];
  const lastMonth = MONTH_SHORT_NAMES[last.getUTCMonth()];
  const firstYear = first.getUTCFullYear();
  const lastYear = last.getUTCFullYear();

  if (firstYear !== lastYear) {
    return `${firstMonth} ${first.getUTCDate()}, ${firstYear} – ${lastMonth} ${last.getUTCDate()}, ${lastYear}`;
  }
  if (firstMonth === lastMonth) {
    return `${firstMonth} ${first.getUTCDate()} – ${last.getUTCDate()}, ${lastYear}`;
  }
  return `${firstMonth} ${first.getUTCDate()} – ${lastMonth} ${last.getUTCDate()}, ${lastYear}`;
}

export function buildMealPlanSlotId(
  weekStartDate: string,
  dayOfWeek: DayOfWeek,
  mealType: MealType
): string {
  return `mp_${weekStartDate}_${dayOfWeek}_${mealType}`;
}

export function validateMealPlanSlotInput(
  input: MealPlanSlotFormInput
): MealPlanValidationResult {
  const errors: string[] = [];

  const weekStartDate = input.weekStartDate.trim();
  if (!isValidIsoCalendarDate(weekStartDate)) {
    errors.push('Week start date must be a valid calendar date.');
  } else if (!isMondayIsoDate(weekStartDate)) {
    errors.push('Week start date must be a Monday.');
  }

  if (!DAYS_OF_WEEK.includes(input.dayOfWeek)) {
    errors.push('Please select a valid day of the week.');
  }

  if (!MEAL_TYPES.includes(input.mealType)) {
    errors.push('Please select Lunch or Dinner.');
  }

  const mealTitle = input.mealTitle.trim().replace(/\s+/g, ' ');
  if (!mealTitle) {
    errors.push('Meal title cannot be empty.');
  } else if (mealTitle.length > 120) {
    errors.push('Meal title must be 120 characters or fewer.');
  }

  const recipeId = input.recipeId?.trim() || undefined;
  if (recipeId && !SLOT_ID_SAFE_REGEX.test(recipeId)) {
    errors.push('Linked recipe ID is invalid.');
  }

  const rawServings =
    typeof input.servings === 'string' ? Number(input.servings) : input.servings;
  if (
    !Number.isFinite(rawServings) ||
    !Number.isInteger(rawServings) ||
    rawServings < 1 ||
    rawServings > 100
  ) {
    errors.push('Servings must be a whole number between 1 and 100.');
  }

  const notes = input.notes?.trim().replace(/\s+/g, ' ') || undefined;
  if (notes && notes.length > 300) {
    errors.push('Notes must be 300 characters or fewer.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      weekStartDate,
      dayOfWeek: input.dayOfWeek,
      mealType: input.mealType,
      mealTitle,
      ...(recipeId ? { recipeId } : {}),
      servings: rawServings,
      ...(notes ? { notes } : {}),
    },
  };
}

export function sortMealPlanSlotsChronologically(slots: MealPlanSlot[]): MealPlanSlot[] {
  const dayOrder = new Map<DayOfWeek, number>(DAYS_OF_WEEK.map((d, idx) => [d, idx]));
  const mealOrder = new Map<MealType, number>(MEAL_TYPES.map((m, idx) => [m, idx]));

  return [...slots].sort((a, b) => {
    if (a.weekStartDate !== b.weekStartDate) {
      return a.weekStartDate.localeCompare(b.weekStartDate);
    }
    const dayDiff = (dayOrder.get(a.dayOfWeek) ?? 0) - (dayOrder.get(b.dayOfWeek) ?? 0);
    if (dayDiff !== 0) return dayDiff;
    return (mealOrder.get(a.mealType) ?? 0) - (mealOrder.get(b.mealType) ?? 0);
  });
}

/**
 * Builds combined per-recipe serving requests for a set of planned slots
 * (defaulting to uncooked linked recipe slots) to feed directly into shopping generation.
 */
export function buildWeeklyRecipeSelections(
  slots: MealPlanSlot[],
  recipes: Recipe[],
  options: { includeCooked?: boolean } = {}
): RecipeShoppingSelection[] {
  const includeCooked = Boolean(options.includeCooked);
  const recipesById = new Map(recipes.map((r) => [r.id, r]));
  const servingsByRecipeId = new Map<string, number>();

  for (const slot of slots) {
    if (!includeCooked && slot.cookedAtMillis) continue;
    if (!slot.recipeId) continue;
    if (!recipesById.has(slot.recipeId)) continue;

    const current = servingsByRecipeId.get(slot.recipeId) ?? 0;
    servingsByRecipeId.set(slot.recipeId, current + Math.max(1, Math.round(slot.servings)));
  }

  const selections: RecipeShoppingSelection[] = [];
  for (const recipe of recipes) {
    const totalServings = servingsByRecipeId.get(recipe.id);
    if (totalServings && totalServings >= 1) {
      selections.push({
        recipe,
        targetServings: totalServings,
      });
    }
  }
  return selections;
}

/**
 * Simulates cumulative FEFO inventory usage across a week's planned slots in chronological
 * Monday-Lunch -> Sunday-Dinner order so shared ingredients accurately reflect whether later
 * meals in the week will run short.
 */
export function evaluateWeeklyMealPlanReadiness(
  weekSlots: MealPlanSlot[],
  recipes: Recipe[],
  inventory: InventoryItem[]
): WeeklyMealPlanSummary {
  const ordered = sortMealPlanSlotsChronologically(weekSlots);
  const recipesById = new Map(recipes.map((r) => [r.id, r]));

  const batchesByName = new Map<string, InventoryItem[]>();
  const virtualRemainingById = new Map<string, number>();

  for (const item of inventory) {
    virtualRemainingById.set(item.id, roundQuantity(item.quantity));
    const list = batchesByName.get(item.normalizedProductName) ?? [];
    list.push(item);
    batchesByName.set(item.normalizedProductName, list);
  }

  const readinessBySlotId: Record<string, WeeklySlotReadiness> = {};
  let cookedCount = 0;
  let linkedRecipeCount = 0;
  let customMealCount = 0;
  let readyCount = 0;
  let needsShoppingCount = 0;
  let multiUseReminderCount = 0;

  for (const slot of ordered) {
    if (slot.cookedAtMillis) {
      cookedCount += 1;
      if (slot.recipeId) linkedRecipeCount += 1;
      else customMealCount += 1;
      readinessBySlotId[slot.id] = {
        slotId: slot.id,
        status: 'cooked',
        availableCount: 0,
        totalIngredients: 0,
        multiUseCount: 0,
        missingIngredientNames: [],
      };
      continue;
    }

    if (!slot.recipeId) {
      customMealCount += 1;
      readinessBySlotId[slot.id] = {
        slotId: slot.id,
        status: 'custom',
        availableCount: 0,
        totalIngredients: 0,
        multiUseCount: 0,
        missingIngredientNames: [],
      };
      continue;
    }

    linkedRecipeCount += 1;
    const recipe = recipesById.get(slot.recipeId);
    if (!recipe) {
      readinessBySlotId[slot.id] = {
        slotId: slot.id,
        status: 'recipe_deleted',
        availableCount: 0,
        totalIngredients: 0,
        multiUseCount: 0,
        missingIngredientNames: [],
      };
      continue;
    }

    let availableCount = 0;
    let partialStockCount = 0;
    let missingCount = 0;
    let incompatibleCount = 0;
    let multiUseCount = 0;
    const missingIngredientNames: string[] = [];

    for (const ingredient of recipe.ingredients) {
      const scaledQty = scaleIngredientQuantity(
        ingredient.quantity,
        recipe.servings,
        slot.servings
      );
      const matchingBatches = batchesByName.get(ingredient.normalizedName) ?? [];
      const isMultiUse = isIngredientMultiUse(ingredient, matchingBatches);
      if (isMultiUse) {
        multiUseCount += 1;
      }

      const plan = planFefoDeductionForIngredient(
        scaledQty,
        ingredient.unit,
        matchingBatches,
        virtualRemainingById
      );

      if (plan.availableQuantity >= scaledQty && scaledQty > 0) {
        availableCount += 1;
      } else if (plan.availableQuantity > 0) {
        partialStockCount += 1;
        missingIngredientNames.push(ingredient.name);
      } else if (plan.incompatibleBatches.length > 0) {
        incompatibleCount += 1;
        missingIngredientNames.push(ingredient.name);
      } else {
        missingCount += 1;
        missingIngredientNames.push(ingredient.name);
      }
    }

    let status: SlotReadinessStatus;
    if (recipe.ingredients.length > 0 && availableCount === recipe.ingredients.length) {
      status = 'ready';
      readyCount += 1;
    } else if (
      availableCount === 0 &&
      partialStockCount === 0 &&
      incompatibleCount > 0 &&
      missingCount === 0
    ) {
      status = 'incompatible_unit';
      needsShoppingCount += 1;
    } else if (availableCount > 0 || partialStockCount > 0) {
      status = 'partial';
      needsShoppingCount += 1;
    } else {
      status = 'missing';
      needsShoppingCount += 1;
    }

    if (multiUseCount > 0) {
      multiUseReminderCount += 1;
    }

    readinessBySlotId[slot.id] = {
      slotId: slot.id,
      status,
      availableCount,
      totalIngredients: recipe.ingredients.length,
      multiUseCount,
      missingIngredientNames,
    };
  }

  return {
    totalPlanned: ordered.length,
    cookedCount,
    linkedRecipeCount,
    customMealCount,
    readyCount,
    needsShoppingCount,
    multiUseReminderCount,
    readinessBySlotId,
  };
}
