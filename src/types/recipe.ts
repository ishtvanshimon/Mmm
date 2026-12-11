export const RECIPE_CATEGORIES = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Soup & Stew',
  'Pasta & Grains',
  'Salad',
  'Side Dish',
  'Dessert',
  'Snack',
  'Drink',
  'Other',
] as const;

export interface RecipeIngredient {
  id: string;
  name: string;
  normalizedName: string;
  quantity: number;
  unit: string;
  notes?: string;
  isMultiUse?: boolean;
}

export interface RecipeIngredientInput {
  id?: string;
  name: string;
  quantity: number | string;
  unit: string;
  notes?: string;
  isMultiUse?: boolean;
}

export interface Recipe {
  id: string;
  householdId: string;
  name: string;
  normalizedName: string;
  description?: string;
  imageUrl?: string;
  preparationTime: number;
  cookingTime: number;
  servings: number;
  category: string;
  ingredients: RecipeIngredient[];
  instructions: string[];
  tags?: string[];
  createdByUid: string;
  updatedByUid: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface RecipeFormInput {
  name: string;
  description?: string;
  imageUrl?: string;
  preparationTime: number | string;
  cookingTime: number | string;
  servings: number | string;
  category: string;
  ingredients: RecipeIngredientInput[];
  instructions: string[];
  tags?: string[];
}

export interface NormalizedRecipePayload {
  name: string;
  normalizedName: string;
  description?: string;
  imageUrl?: string;
  preparationTime: number;
  cookingTime: number;
  servings: number;
  category: string;
  ingredients: RecipeIngredient[];
  instructions: string[];
  tags?: string[];
}

export interface RecipeValidationResult {
  valid: boolean;
  errors: string[];
  data?: NormalizedRecipePayload;
}

export type IngredientAvailabilityStatus =
  | 'available'
  | 'partial'
  | 'missing'
  | 'incompatible_unit';

export interface BatchDeductionPlan {
  itemId: string;
  productName: string;
  storageLocation: string;
  expirationDate?: string;
  batchUnit: string;
  currentQuantity: number;
  deductInBatchUnit: number;
  remainingInBatchUnit: number;
  deductInRecipeUnit: number;
}

export interface IncompatibleBatchInfo {
  itemId: string;
  productName: string;
  quantity: number;
  unit: string;
}

export interface IngredientAvailability {
  ingredient: RecipeIngredient;
  scaledQuantity: number;
  availableQuantity: number;
  missingQuantity: number;
  status: IngredientAvailabilityStatus;
  isMultiUse: boolean;
  hasIncompatibleUnits: boolean;
  incompatibleBatches: IncompatibleBatchInfo[];
  plannedDeductions: BatchDeductionPlan[];
}

export interface RecipeAvailabilitySummary {
  recipeId: string;
  targetServings: number;
  totalIngredients: number;
  availableCount: number;
  partialCount: number;
  missingCount: number;
  incompatibleCount: number;
  multiUseCount: number;
  readyToCook: boolean;
  items: IngredientAvailability[];
}

export type RecipeReadinessFilter = 'all' | 'expiring' | 'ready' | 'missing';

export type RecipeSortMode = 'smart' | 'name_asc';

export interface CookingBatchDeductionRecord {
  itemId: string;
  productName: string;
  unit: string;
  deductedQuantity: number;
  remainingQuantity: number;
}

export interface CookingTransaction {
  id: string;
  householdId: string;
  recipeId: string;
  recipeName: string;
  servingsCooked: number;
  deductions: CookingBatchDeductionRecord[];
  cookedByUid: string;
  createdAtMillis: number;
}
