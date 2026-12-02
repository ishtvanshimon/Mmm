export const DAYS_OF_WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export const DAY_LABELS: Record<DayOfWeek, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export const DAY_SHORT_LABELS: Record<DayOfWeek, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

export const MEAL_TYPES = ['lunch', 'dinner'] as const;

export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  lunch: 'Lunch',
  dinner: 'Dinner',
};

export interface MealPlanSlot {
  id: string;
  householdId: string;
  weekStartDate: string;
  dayOfWeek: DayOfWeek;
  mealType: MealType;
  mealTitle: string;
  recipeId?: string;
  servings: number;
  notes?: string;
  cookedAtMillis?: number;
  cookingTransactionId?: string;
  createdByUid: string;
  updatedByUid: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface MealPlanSlotFormInput {
  weekStartDate: string;
  dayOfWeek: DayOfWeek;
  mealType: MealType;
  mealTitle: string;
  recipeId?: string;
  servings: number | string;
  notes?: string;
}

export interface NormalizedMealPlanPayload {
  weekStartDate: string;
  dayOfWeek: DayOfWeek;
  mealType: MealType;
  mealTitle: string;
  recipeId?: string;
  servings: number;
  notes?: string;
}

export interface MealPlanValidationResult {
  valid: boolean;
  errors: string[];
  data?: NormalizedMealPlanPayload;
}

export interface WeekDayDescriptor {
  dayOfWeek: DayOfWeek;
  label: string;
  shortLabel: string;
  isoDate: string;
  displayDate: string;
}

export type SlotReadinessStatus =
  | 'ready'
  | 'partial'
  | 'missing'
  | 'incompatible_unit'
  | 'custom'
  | 'recipe_deleted'
  | 'cooked';

export interface WeeklySlotReadiness {
  slotId: string;
  status: SlotReadinessStatus;
  availableCount: number;
  totalIngredients: number;
  multiUseCount: number;
  missingIngredientNames: string[];
}

export interface WeeklyMealPlanSummary {
  totalPlanned: number;
  cookedCount: number;
  linkedRecipeCount: number;
  customMealCount: number;
  readyCount: number;
  needsShoppingCount: number;
  multiUseReminderCount: number;
  readinessBySlotId: Record<string, WeeklySlotReadiness>;
}
