import { normalizeProductName, roundQuantity } from './inventoryLogic';
import type { InventoryItem } from '../types/inventory';
import type {
  BatchDeductionPlan,
  IncompatibleBatchInfo,
  IngredientAvailability,
  Recipe,
  RecipeAvailabilitySummary,
  RecipeFormInput,
  RecipeIngredient,
  RecipeReadinessFilter,
  RecipeSortMode,
  RecipeValidationResult,
} from '../types/recipe';
import type { RecipeRecommendation } from '../types/recommendation';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generatePrefixedId(prefix: string): string {
  const values = new Uint32Array(18);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(values);
    const suffix = Array.from(values, (v) => ID_ALPHABET[v % ID_ALPHABET.length]).join('');
    return `${prefix}_${suffix}`;
  }
  throw new Error('Cryptographically secure random number generator is unavailable.');
}

export function generateRecipeId(): string {
  return generatePrefixedId('rec');
}

export function generateCookingTransactionId(): string {
  return generatePrefixedId('cook');
}

const UNIT_ALIASES: Record<string, string> = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  l: 'l',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',
  pc: 'pcs',
  pcs: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tsp: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  cup: 'cup',
  cups: 'cup',
  handful: 'handful',
  handfuls: 'handful',
  pinch: 'pinch',
  pinches: 'pinch',
  clove: 'clove',
  cloves: 'clove',
  slice: 'slice',
  slices: 'slice',
  package: 'package',
  packages: 'package',
  pkg: 'package',
};

export function normalizeUnitKey(unit: string): string {
  const cleaned = unit.trim().toLowerCase().replace(/\s+/g, ' ');
  return UNIT_ALIASES[cleaned] ?? cleaned;
}

const MASS_TO_G: Record<string, number> = {
  g: 1,
  kg: 1000,
};

const VOLUME_TO_ML: Record<string, number> = {
  ml: 1,
  l: 1000,
};

const SPOON_TO_TSP: Record<string, number> = {
  tsp: 1,
  tbsp: 3,
};

/**
 * Converts between exact, ingredient-independent unit pairs only.
 * Returns null for incompatible or ingredient-dependent conversions (e.g., g <-> cup).
 */
export function convertCompatibleQuantity(
  quantity: number,
  fromUnit: string,
  toUnit: string
): number | null {
  if (!Number.isFinite(quantity)) return null;
  const fromKey = normalizeUnitKey(fromUnit);
  const toKey = normalizeUnitKey(toUnit);
  if (!fromKey || !toKey) return null;
  if (fromKey === toKey) return roundQuantity(quantity);

  if (fromKey in MASS_TO_G && toKey in MASS_TO_G) {
    return roundQuantity((quantity * MASS_TO_G[fromKey]) / MASS_TO_G[toKey]);
  }
  if (fromKey in VOLUME_TO_ML && toKey in VOLUME_TO_ML) {
    return roundQuantity((quantity * VOLUME_TO_ML[fromKey]) / VOLUME_TO_ML[toKey]);
  }
  if (fromKey in SPOON_TO_TSP && toKey in SPOON_TO_TSP) {
    return roundQuantity((quantity * SPOON_TO_TSP[fromKey]) / SPOON_TO_TSP[toKey]);
  }
  return null;
}

export function scaleIngredientQuantity(
  baseQuantity: number,
  baseServings: number,
  targetServings: number
): number {
  if (!Number.isFinite(baseQuantity) || baseQuantity <= 0) return 0;
  if (!Number.isFinite(baseServings) || baseServings <= 0) return roundQuantity(baseQuantity);
  if (!Number.isFinite(targetServings) || targetServings <= 0) return 0;
  return roundQuantity((baseQuantity * targetServings) / baseServings);
}

/**
 * Sorts available inventory batches by FEFO (First Expired, First Out):
 * dated batches earliest expiration first, followed by undated batches.
 */
export function sortBatchesFefo(batches: InventoryItem[]): InventoryItem[] {
  return batches
    .filter((b) => b.quantity > 0)
    .sort((a, b) => {
      const aHas = Boolean(a.expirationDate);
      const bHas = Boolean(b.expirationDate);
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;
      if (aHas && bHas && a.expirationDate !== b.expirationDate) {
        return (a.expirationDate as string).localeCompare(b.expirationDate as string);
      }
      if (a.createdAtMillis !== b.createdAtMillis) {
        return a.createdAtMillis - b.createdAtMillis;
      }
      return a.id.localeCompare(b.id);
    });
}

export function planFefoDeductionForIngredient(
  requiredQuantity: number,
  recipeUnit: string,
  matchingBatches: InventoryItem[],
  virtualRemainingById?: Map<string, number>
): {
  availableQuantity: number;
  missingQuantity: number;
  plannedDeductions: BatchDeductionPlan[];
  incompatibleBatches: IncompatibleBatchInfo[];
} {
  const ordered = sortBatchesFefo(matchingBatches);
  const incompatibleBatches: IncompatibleBatchInfo[] = [];
  const plannedDeductions: BatchDeductionPlan[] = [];

  let totalAvailableInRecipeUnit = 0;
  let remainingNeed = Math.max(0, roundQuantity(requiredQuantity));

  for (const batch of ordered) {
    const currentQty = virtualRemainingById
      ? (virtualRemainingById.get(batch.id) ?? batch.quantity)
      : batch.quantity;

    if (currentQty <= 0) continue;

    const availInRecipeUnit = convertCompatibleQuantity(currentQty, batch.unit, recipeUnit);
    if (availInRecipeUnit === null) {
      incompatibleBatches.push({
        itemId: batch.id,
        productName: batch.productName,
        quantity: roundQuantity(currentQty),
        unit: batch.unit,
      });
      continue;
    }

    totalAvailableInRecipeUnit = roundQuantity(totalAvailableInRecipeUnit + availInRecipeUnit);

    if (remainingNeed > 0 && availInRecipeUnit > 0) {
      const takeInRecipeUnit = roundQuantity(Math.min(remainingNeed, availInRecipeUnit));
      const convertedTakeInBatchUnit = convertCompatibleQuantity(
        takeInRecipeUnit,
        recipeUnit,
        batch.unit
      );
      if (convertedTakeInBatchUnit !== null && convertedTakeInBatchUnit > 0) {
        const deductInBatchUnit = roundQuantity(Math.min(currentQty, convertedTakeInBatchUnit));
        const remainingInBatchUnit = Math.max(0, roundQuantity(currentQty - deductInBatchUnit));
        const actualDeductRecipeUnit =
          convertCompatibleQuantity(deductInBatchUnit, batch.unit, recipeUnit) ?? takeInRecipeUnit;

        plannedDeductions.push({
          itemId: batch.id,
          productName: batch.productName,
          storageLocation: batch.storageLocation,
          expirationDate: batch.expirationDate,
          batchUnit: batch.unit,
          currentQuantity: roundQuantity(currentQty),
          deductInBatchUnit,
          remainingInBatchUnit,
          deductInRecipeUnit: actualDeductRecipeUnit,
        });

        if (virtualRemainingById) {
          virtualRemainingById.set(batch.id, remainingInBatchUnit);
        }

        remainingNeed = Math.max(0, roundQuantity(remainingNeed - actualDeductRecipeUnit));
      }
    }
  }

  const missingQuantity = Math.max(0, roundQuantity(requiredQuantity - totalAvailableInRecipeUnit));

  return {
    availableQuantity: totalAvailableInRecipeUnit,
    missingQuantity,
    plannedDeductions,
    incompatibleBatches,
  };
}

export function isIngredientMultiUse(
  ingredient: Pick<RecipeIngredient, 'normalizedName' | 'isMultiUse'>,
  inventory: Pick<InventoryItem, 'normalizedProductName' | 'isMultiUse'>[]
): boolean {
  if (ingredient.isMultiUse) return true;
  return inventory.some(
    (item) => item.isMultiUse === true && item.normalizedProductName === ingredient.normalizedName
  );
}

export function evaluateRecipeAvailability(
  recipe: Recipe,
  inventory: InventoryItem[],
  targetServings: number = recipe.servings
): RecipeAvailabilitySummary {
  const safeTargetServings =
    Number.isFinite(targetServings) && targetServings >= 1
      ? Math.round(targetServings)
      : recipe.servings;

  // Group inventory by normalized product name for fast lookup
  const batchesByName = new Map<string, InventoryItem[]>();
  const virtualRemainingById = new Map<string, number>();

  for (const item of inventory) {
    virtualRemainingById.set(item.id, item.quantity);
    const list = batchesByName.get(item.normalizedProductName) ?? [];
    list.push(item);
    batchesByName.set(item.normalizedProductName, list);
  }

  let availableCount = 0;
  let partialCount = 0;
  let missingCount = 0;
  let incompatibleCount = 0;
  let multiUseCount = 0;

  const items: IngredientAvailability[] = recipe.ingredients.map((ingredient) => {
    const scaledQuantity = scaleIngredientQuantity(
      ingredient.quantity,
      recipe.servings,
      safeTargetServings
    );
    const matchingBatches = batchesByName.get(ingredient.normalizedName) ?? [];
    const isMultiUse = isIngredientMultiUse(ingredient, matchingBatches);
    if (isMultiUse) {
      multiUseCount += 1;
    }

    const plan = planFefoDeductionForIngredient(
      scaledQuantity,
      ingredient.unit,
      matchingBatches,
      virtualRemainingById
    );

    const hasIncompatibleUnits =
      plan.incompatibleBatches.length > 0 && plan.availableQuantity === 0;

    let status: IngredientAvailability['status'];
    if (plan.availableQuantity >= scaledQuantity && scaledQuantity > 0) {
      status = 'available';
      availableCount += 1;
    } else if (plan.availableQuantity > 0) {
      status = 'partial';
      partialCount += 1;
    } else if (hasIncompatibleUnits) {
      status = 'incompatible_unit';
      incompatibleCount += 1;
    } else {
      status = 'missing';
      missingCount += 1;
    }

    return {
      ingredient,
      scaledQuantity,
      availableQuantity: plan.availableQuantity,
      missingQuantity: plan.missingQuantity,
      status,
      isMultiUse,
      hasIncompatibleUnits,
      incompatibleBatches: plan.incompatibleBatches,
      plannedDeductions: plan.plannedDeductions,
    };
  });

  return {
    recipeId: recipe.id,
    targetServings: safeTargetServings,
    totalIngredients: recipe.ingredients.length,
    availableCount,
    partialCount,
    missingCount,
    incompatibleCount,
    multiUseCount,
    readyToCook:
      recipe.ingredients.length > 0 && availableCount === recipe.ingredients.length,
    items,
  };
}

/**
 * Aggregates all batch deductions across a recipe's availability summary
 * so multiple ingredient rows sharing the same batch combine cleanly into one write per batch.
 */
export function aggregateBatchDeductions(
  items: IngredientAvailability[],
  includedIngredientIds?: Set<string>
): {
  itemId: string;
  productName: string;
  unit: string;
  totalDeducted: number;
}[] {
  const byItemId = new Map<
    string,
    { itemId: string; productName: string; unit: string; totalDeducted: number }
  >();

  for (const item of items) {
    if (includedIngredientIds && !includedIngredientIds.has(item.ingredient.id)) {
      continue;
    }
    for (const plan of item.plannedDeductions) {
      if (plan.deductInBatchUnit <= 0) continue;
      const existing = byItemId.get(plan.itemId);
      if (existing) {
        existing.totalDeducted = roundQuantity(existing.totalDeducted + plan.deductInBatchUnit);
      } else {
        byItemId.set(plan.itemId, {
          itemId: plan.itemId,
          productName: plan.productName,
          unit: plan.batchUnit,
          totalDeducted: roundQuantity(plan.deductInBatchUnit),
        });
      }
    }
  }

  return Array.from(byItemId.values());
}

export function validateRecipeInput(input: RecipeFormInput): RecipeValidationResult {
  const errors: string[] = [];

  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) {
    errors.push('Recipe name cannot be empty.');
  } else if (name.length > 120) {
    errors.push('Recipe name must be 120 characters or fewer.');
  }

  const description = input.description?.trim().replace(/\s+/g, ' ') || undefined;
  if (description && description.length > 600) {
    errors.push('Description must be 600 characters or fewer.');
  }

  const imageUrl = input.imageUrl?.trim() || undefined;
  if (imageUrl) {
    if (imageUrl.length > 500) {
      errors.push('Image URL must be 500 characters or fewer.');
    } else {
      try {
        const parsed = new URL(imageUrl);
        if (parsed.protocol !== 'https:') {
          errors.push('Image URL must start with https://.');
        }
      } catch {
        errors.push('Image URL must be a valid https:// URL.');
      }
    }
  }

  const prepRaw =
    typeof input.preparationTime === 'string'
      ? Number(input.preparationTime)
      : input.preparationTime;
  if (!Number.isFinite(prepRaw) || !Number.isInteger(prepRaw) || prepRaw < 0 || prepRaw > 1440) {
    errors.push('Preparation time must be a whole number between 0 and 1440 minutes.');
  }

  const cookRaw =
    typeof input.cookingTime === 'string' ? Number(input.cookingTime) : input.cookingTime;
  if (!Number.isFinite(cookRaw) || !Number.isInteger(cookRaw) || cookRaw < 0 || cookRaw > 1440) {
    errors.push('Cooking time must be a whole number between 0 and 1440 minutes.');
  }

  const servingsRaw =
    typeof input.servings === 'string' ? Number(input.servings) : input.servings;
  if (
    !Number.isFinite(servingsRaw) ||
    !Number.isInteger(servingsRaw) ||
    servingsRaw < 1 ||
    servingsRaw > 100
  ) {
    errors.push('Servings must be a whole number between 1 and 100.');
  }

  const category = input.category.trim().replace(/\s+/g, ' ');
  if (!category) {
    errors.push('Please select or enter a recipe category.');
  } else if (category.length > 60) {
    errors.push('Category must be 60 characters or fewer.');
  }

  const normalizedIngredients: RecipeIngredient[] = [];
  if (!Array.isArray(input.ingredients) || input.ingredients.length === 0) {
    errors.push('Add at least one ingredient.');
  } else if (input.ingredients.length > 50) {
    errors.push('Recipes can contain at most 50 ingredients.');
  } else {
    input.ingredients.forEach((rawIng, index) => {
      const ingName = rawIng.name.trim().replace(/\s+/g, ' ');
      const qtyRaw =
        typeof rawIng.quantity === 'string' ? Number(rawIng.quantity) : rawIng.quantity;
      const unit = rawIng.unit.trim().replace(/\s+/g, ' ');
      const notes = rawIng.notes?.trim().replace(/\s+/g, ' ') || undefined;

      if (!ingName) {
        errors.push(`Ingredient ${index + 1} needs a name.`);
      } else if (ingName.length > 120) {
        errors.push(`Ingredient ${index + 1} name must be 120 characters or fewer.`);
      }

      if (!Number.isFinite(qtyRaw) || qtyRaw <= 0) {
        errors.push(`Ingredient "${ingName || `#${index + 1}`}" needs a positive quantity.`);
      }

      if (!unit) {
        errors.push(`Ingredient "${ingName || `#${index + 1}`}" needs a measurement unit.`);
      } else if (unit.length > 32) {
        errors.push(`Ingredient "${ingName || `#${index + 1}`}" unit must be 32 characters or fewer.`);
      }

      if (notes && notes.length > 200) {
        errors.push(`Ingredient "${ingName || `#${index + 1}`}" notes must be 200 characters or fewer.`);
      }

      if (ingName && Number.isFinite(qtyRaw) && qtyRaw > 0 && unit) {
        normalizedIngredients.push({
          id: rawIng.id?.trim() || `ing_${index + 1}`,
          name: ingName,
          normalizedName: normalizeProductName(ingName),
          quantity: roundQuantity(qtyRaw),
          unit,
          ...(notes ? { notes } : {}),
          ...(rawIng.isMultiUse ? { isMultiUse: true } : {}),
        });
      }
    });
  }

  const normalizedInstructions = (input.instructions ?? [])
    .map((step) => step.trim())
    .filter((step) => step.length > 0);

  if (normalizedInstructions.length === 0) {
    errors.push('Add at least one cooking instruction step.');
  } else if (normalizedInstructions.length > 40) {
    errors.push('Recipes can contain at most 40 instruction steps.');
  } else {
    normalizedInstructions.forEach((step, idx) => {
      if (step.length > 1000) {
        errors.push(`Instruction step ${idx + 1} must be 1000 characters or fewer.`);
      }
    });
  }

  const normalizedTags = (input.tags ?? [])
    .map((t) => t.trim().replace(/\s+/g, ' '))
    .filter((t) => t.length > 0);
  const uniqueTags = Array.from(new Set(normalizedTags));
  if (uniqueTags.length > 15) {
    errors.push('Recipes can have at most 15 tags.');
  } else if (uniqueTags.some((t) => t.length > 40)) {
    errors.push('Each recipe tag must be 40 characters or fewer.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      name,
      normalizedName: normalizeProductName(name),
      ...(description ? { description } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      preparationTime: prepRaw,
      cookingTime: cookRaw,
      servings: servingsRaw,
      category,
      ingredients: normalizedIngredients,
      instructions: normalizedInstructions,
      ...(uniqueTags.length > 0 ? { tags: uniqueTags } : {}),
    },
  };
}

export function filterAndSortRecipes(
  recipes: Recipe[],
  options: {
    search?: string;
    category?: string;
    readiness?: RecipeReadinessFilter;
    sort?: RecipeSortMode;
    availabilityById?: Record<string, RecipeAvailabilitySummary>;
    recommendationById?: Record<string, RecipeRecommendation>;
  }
): Recipe[] {
  const search = (options.search ?? '').trim().toLowerCase();
  const category = options.category ?? 'All';
  const readiness = options.readiness ?? 'all';
  const sort = options.sort ?? 'name_asc';
  const availabilityById = options.availabilityById ?? {};
  const recommendationById = options.recommendationById ?? {};

  const filtered = recipes.filter((recipe) => {
    if (category !== 'All' && recipe.category !== category) {
      return false;
    }

    if (readiness !== 'all') {
      const summary = availabilityById[recipe.id];
      const rec = recommendationById[recipe.id];
      const ready = summary?.readyToCook ?? false;
      if (readiness === 'expiring' && (!rec || rec.expiringMatches.length === 0)) return false;
      if (readiness === 'ready' && !ready) return false;
      if (readiness === 'missing' && ready) return false;
    }

    if (search) {
      const ingText = recipe.ingredients.map((i) => i.name).join(' ');
      const tagText = (recipe.tags ?? []).join(' ');
      const haystack = `${recipe.name} ${recipe.description ?? ''} ${recipe.category} ${ingText} ${tagText}`.toLowerCase();
      if (!haystack.includes(search)) {
        return false;
      }
    }

    return true;
  });

  if (sort === 'smart') {
    return [...filtered].sort((a, b) => {
      const recA = recommendationById[a.id];
      const recB = recommendationById[b.id];
      if (recA && recB) {
        if (recA.score !== recB.score) return recB.score - recA.score;
        const aSoon = recA.soonestExpirationDays ?? 999;
        const bSoon = recB.soonestExpirationDays ?? 999;
        if (aSoon !== bSoon) return aSoon - bSoon;
        if (recA.missingOrPartialCount !== recB.missingOrPartialCount) {
          return recA.missingOrPartialCount - recB.missingOrPartialCount;
        }
      }
      const aTotalTime = a.preparationTime + a.cookingTime;
      const bTotalTime = b.preparationTime + b.cookingTime;
      if (aTotalTime !== bTotalTime) {
        return aTotalTime - bTotalTime;
      }
      return a.normalizedName.localeCompare(b.normalizedName);
    });
  }

  return [...filtered].sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
}
