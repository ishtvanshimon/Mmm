import {
  isValidIsoCalendarDate,
  normalizeProductName,
  roundQuantity,
} from './inventoryLogic';
import {
  convertCompatibleQuantity,
  normalizeUnitKey,
  scaleIngredientQuantity,
} from './recipeLogic';
import { STORAGE_LOCATIONS, type InventoryItem } from '../types/inventory';
import type { IncompatibleBatchInfo } from '../types/recipe';
import type {
  GeneratedShoppingCandidate,
  MultiUseAvailabilityDecision,
  MultiUseShoppingCandidate,
  PurchaseConfirmInput,
  PurchaseConfirmValidationResult,
  RecipeShoppingSelection,
  ShoppingFilterView,
  ShoppingItem,
  ShoppingItemFormInput,
  ShoppingSortMode,
  ShoppingValidationResult,
} from '../types/shopping';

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

export function generateShoppingItemId(): string {
  return generatePrefixedId('shop');
}

export function generatePurchaseTransactionId(): string {
  return generatePrefixedId('pur');
}

const KEYWORD_CATEGORY_RULES: { pattern: RegExp; category: string }[] = [
  { pattern: /\b(milk|cream|butter|cheese|yogurt|yoghurt|cheddar|mozzarella|parmesan|ricotta|feta)\b/i, category: 'Dairy' },
  { pattern: /\b(egg|eggs)\b/i, category: 'Eggs' },
  { pattern: /\b(tomato|tomatoes|onion|onions|garlic|carrot|carrots|potato|potatoes|spinach|pepper|peppers|lettuce|cucumber|broccoli|zucchini|mushroom|mushrooms|celery|avocado)\b/i, category: 'Vegetables' },
  { pattern: /\b(apple|apples|banana|bananas|lemon|lemons|lime|limes|orange|oranges|berry|berries|strawberry|strawberries|blueberry|blueberries)\b/i, category: 'Fruits' },
  { pattern: /\b(chicken|beef|pork|turkey|lamb|bacon|ham|sausage|steak|mince)\b/i, category: 'Meat' },
  { pattern: /\b(salmon|tuna|cod|shrimp|prawns|fish|seafood)\b/i, category: 'Fish and Seafood' },
  { pattern: /\b(pasta|spaghetti|penne|macaroni|rice|oats|oatmeal|flour|quinoa|couscous|noodle|noodles)\b/i, category: 'Grains and Pasta' },
  { pattern: /\b(bread|loaf|baguette|bun|buns|tortilla|tortillas|pita|croissant)\b/i, category: 'Bakery' },
  { pattern: /\b(olive oil|vegetable oil|canola oil|sesame oil|soy sauce|vinegar|ketchup|mustard|mayonnaise|mayo|salsa|pesto)\b/i, category: 'Oils and Sauces' },
  { pattern: /\b(salt|black pepper|paprika|cumin|oregano|basil|thyme|rosemary|cinnamon|nutmeg|chili|curry|parsley|cilantro)\b/i, category: 'Spices and Herbs' },
  { pattern: /\b(canned|beans|chickpeas|lentils|tomato paste|broth|stock)\b/i, category: 'Canned Goods' },
  { pattern: /\b(coffee|tea|juice|water|soda|sparkling)\b/i, category: 'Beverages' },
];

export function inferShoppingCategory(productName: string, inventory: InventoryItem[]): string {
  const normalized = normalizeProductName(productName);
  const matchingInv = inventory.find(
    (item) => item.normalizedProductName === normalized && item.category && item.category !== 'Other'
  );
  if (matchingInv) {
    return matchingInv.category;
  }

  for (const rule of KEYWORD_CATEGORY_RULES) {
    if (rule.pattern.test(productName)) {
      return rule.category;
    }
  }

  return 'Other';
}

export function getUnitFamilyInfo(unit: string): {
  familyKey: string;
  canonicalUnit: string;
} {
  const key = normalizeUnitKey(unit);
  if (key === 'g' || key === 'kg') {
    return { familyKey: '__mass__', canonicalUnit: 'g' };
  }
  if (key === 'ml' || key === 'l') {
    return { familyKey: '__volume__', canonicalUnit: 'ml' };
  }
  if (key === 'tsp' || key === 'tbsp') {
    return { familyKey: '__spoon__', canonicalUnit: 'tsp' };
  }
  return { familyKey: key, canonicalUnit: key };
}

export function formatCanonicalQuantityAndUnit(
  canonicalQuantity: number,
  familyKey: string,
  preferredOriginalUnit: string
): { quantity: number; unit: string } {
  if (familyKey === '__mass__') {
    if (canonicalQuantity >= 1000) {
      return { quantity: roundQuantity(canonicalQuantity / 1000), unit: 'kg' };
    }
    return { quantity: roundQuantity(canonicalQuantity), unit: 'g' };
  }

  if (familyKey === '__volume__') {
    if (canonicalQuantity >= 1000) {
      return { quantity: roundQuantity(canonicalQuantity / 1000), unit: 'L' };
    }
    return { quantity: roundQuantity(canonicalQuantity), unit: 'ml' };
  }

  if (familyKey === '__spoon__') {
    if (canonicalQuantity >= 3 && roundQuantity(canonicalQuantity % 3) === 0) {
      return { quantity: roundQuantity(canonicalQuantity / 3), unit: 'tbsp' };
    }
    return { quantity: roundQuantity(canonicalQuantity), unit: 'tsp' };
  }

  return {
    quantity: roundQuantity(canonicalQuantity),
    unit: preferredOriginalUnit,
  };
}

export function validateShoppingItemInput(input: ShoppingItemFormInput): ShoppingValidationResult {
  const errors: string[] = [];

  const productName = input.productName.trim().replace(/\s+/g, ' ');
  if (!productName) {
    errors.push('Item name cannot be empty.');
  } else if (productName.length > 120) {
    errors.push('Item name must be 120 characters or fewer.');
  }

  const rawQuantity = typeof input.quantity === 'string' ? Number(input.quantity) : input.quantity;
  if (!Number.isFinite(rawQuantity) || rawQuantity <= 0) {
    errors.push('Quantity must be greater than zero.');
  }

  const unit = input.unit.trim().replace(/\s+/g, ' ');
  if (!unit) {
    errors.push('Please select or enter a measurement unit.');
  } else if (unit.length > 32) {
    errors.push('Unit must be 32 characters or fewer.');
  }

  const category = input.category.trim().replace(/\s+/g, ' ');
  if (!category) {
    errors.push('Please select or enter a category.');
  } else if (category.length > 60) {
    errors.push('Category must be 60 characters or fewer.');
  }

  const notes = input.notes?.trim().replace(/\s+/g, ' ') || undefined;
  if (notes && notes.length > 300) {
    errors.push('Notes must be 300 characters or fewer.');
  }

  const isMultiUse = Boolean(input.isMultiUse);

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      productName,
      normalizedProductName: normalizeProductName(productName),
      quantity: roundQuantity(rawQuantity),
      unit,
      category,
      ...(notes ? { notes } : {}),
      ...(isMultiUse ? { isMultiUse: true } : {}),
    },
  };
}

export function validatePurchaseConfirmInput(
  input: PurchaseConfirmInput
): PurchaseConfirmValidationResult {
  const errors: string[] = [];

  const rawQuantity =
    typeof input.purchasedQuantity === 'string'
      ? Number(input.purchasedQuantity)
      : input.purchasedQuantity;

  if (!Number.isFinite(rawQuantity) || rawQuantity <= 0) {
    errors.push('Purchased quantity must be greater than zero.');
  }

  if (!STORAGE_LOCATIONS.includes(input.storageLocation)) {
    errors.push('Please select a valid storage location.');
  }

  const expirationDate = input.expirationDate?.trim() || undefined;
  if (expirationDate && !isValidIsoCalendarDate(expirationDate)) {
    errors.push('Expiration date must be a valid calendar date.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      purchasedQuantity: roundQuantity(rawQuantity),
      storageLocation: input.storageLocation,
      ...(expirationDate ? { expirationDate } : {}),
    },
  };
}

interface RequirementAccumulator {
  key: string;
  normalizedName: string;
  productName: string;
  familyKey: string;
  canonicalUnit: string;
  preferredOriginalUnit: string;
  totalCanonicalRequired: number;
  sourceRecipeIds: Set<string>;
  sourceRecipeNames: Set<string>;
}

/**
 * Computes aggregated missing ingredients across one or more selected recipes
 * (or a weekly meal plan selection), converting only exact compatible units and
 * subtracting compatible inventory stock without ever creating inaccurate merges.
 */
export function computeShoppingNeedsFromRecipes(
  selections: RecipeShoppingSelection[],
  inventory: InventoryItem[],
  existingPendingItems: ShoppingItem[] = []
): GeneratedShoppingCandidate[] {
  const multiUseInventoryNames = new Set(
    inventory
      .filter((item) => item.isMultiUse === true)
      .map((item) => item.normalizedProductName)
  );

  const buckets = new Map<string, RequirementAccumulator>();

  for (const selection of selections) {
    const { recipe, targetServings } = selection;
    const safeServings =
      Number.isFinite(targetServings) && targetServings >= 1
        ? Math.round(targetServings)
        : recipe.servings;

    for (const ing of recipe.ingredients) {
      if (ing.isMultiUse || multiUseInventoryNames.has(ing.normalizedName)) {
        continue;
      }

      const scaledQty = scaleIngredientQuantity(ing.quantity, recipe.servings, safeServings);
      if (scaledQty <= 0) continue;

      const { familyKey, canonicalUnit } = getUnitFamilyInfo(ing.unit);
      const bucketKey = `${ing.normalizedName}::${familyKey}`;
      const qtyInCanonical =
        convertCompatibleQuantity(scaledQty, ing.unit, canonicalUnit) ?? scaledQty;

      const existing = buckets.get(bucketKey);
      if (existing) {
        existing.totalCanonicalRequired = roundQuantity(
          existing.totalCanonicalRequired + qtyInCanonical
        );
        existing.sourceRecipeIds.add(recipe.id);
        existing.sourceRecipeNames.add(recipe.name);
      } else {
        buckets.set(bucketKey, {
          key: bucketKey,
          normalizedName: ing.normalizedName,
          productName: ing.name,
          familyKey,
          canonicalUnit,
          preferredOriginalUnit: ing.unit,
          totalCanonicalRequired: roundQuantity(qtyInCanonical),
          sourceRecipeIds: new Set([recipe.id]),
          sourceRecipeNames: new Set([recipe.name]),
        });
      }
    }
  }

  // Group inventory by normalized name once
  const inventoryByName = new Map<string, InventoryItem[]>();
  for (const item of inventory) {
    if (item.quantity <= 0) continue;
    const list = inventoryByName.get(item.normalizedProductName) ?? [];
    list.push(item);
    inventoryByName.set(item.normalizedProductName, list);
  }

  const results: GeneratedShoppingCandidate[] = [];

  for (const bucket of buckets.values()) {
    const matchingBatches = inventoryByName.get(bucket.normalizedName) ?? [];
    let availableCanonical = 0;
    const incompatibleBatches: IncompatibleBatchInfo[] = [];

    for (const batch of matchingBatches) {
      const converted = convertCompatibleQuantity(
        batch.quantity,
        batch.unit,
        bucket.canonicalUnit
      );
      if (converted !== null) {
        availableCanonical = roundQuantity(availableCanonical + converted);
      } else {
        incompatibleBatches.push({
          itemId: batch.id,
          productName: batch.productName,
          quantity: roundQuantity(batch.quantity),
          unit: batch.unit,
        });
      }
    }

    const missingCanonical = roundQuantity(bucket.totalCanonicalRequired - availableCanonical);
    if (missingCanonical <= 0) {
      continue;
    }

    const formattedMissing = formatCanonicalQuantityAndUnit(
      missingCanonical,
      bucket.familyKey,
      bucket.preferredOriginalUnit
    );
    const totalRequiredDisplay =
      convertCompatibleQuantity(
        bucket.totalCanonicalRequired,
        bucket.canonicalUnit,
        formattedMissing.unit
      ) ?? bucket.totalCanonicalRequired;
    const availableDisplay =
      convertCompatibleQuantity(
        availableCanonical,
        bucket.canonicalUnit,
        formattedMissing.unit
      ) ?? 0;

    // Inspect already pending compatible shopping items
    const matchingPending = existingPendingItems.filter((item) => {
      if (item.status !== 'pending') return false;
      if (item.normalizedProductName !== bucket.normalizedName) return false;
      return convertCompatibleQuantity(item.quantity, item.unit, formattedMissing.unit) !== null;
    });

    let alreadyPendingQuantity = 0;
    const existingSourceIds = new Set<string>();
    for (const pending of matchingPending) {
      const conv = convertCompatibleQuantity(pending.quantity, pending.unit, formattedMissing.unit);
      if (conv !== null) {
        alreadyPendingQuantity = roundQuantity(alreadyPendingQuantity + conv);
      }
      for (const id of pending.sourceRecipeIds ?? []) {
        existingSourceIds.add(id);
      }
    }

    const recipeIds = Array.from(bucket.sourceRecipeIds);
    const alreadyCoveredBySameRecipes =
      recipeIds.length > 0 && recipeIds.every((id) => existingSourceIds.has(id));

    results.push({
      key: bucket.key,
      normalizedName: bucket.normalizedName,
      productName: bucket.productName,
      quantity: formattedMissing.quantity,
      unit: formattedMissing.unit,
      category: inferShoppingCategory(bucket.productName, inventory),
      totalRequired: roundQuantity(totalRequiredDisplay),
      availableInInventory: roundQuantity(availableDisplay),
      alreadyPendingQuantity,
      alreadyCoveredBySameRecipes,
      sourceType: 'recipe',
      sourceRecipeIds: recipeIds,
      sourceRecipeNames: Array.from(bucket.sourceRecipeNames),
      hasIncompatibleInventory: incompatibleBatches.length > 0,
      incompatibleBatches,
    });
  }

  return results.sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
}

/**
 * Computes long-term / multiple-use ingredients referenced by the selected recipes
 * so the user is reminded to check kitchen availability and confirm whether each
 * item should be removed from or added to the shopping list.
 */
export function computeMultiUseChecksFromRecipes(
  selections: RecipeShoppingSelection[],
  inventory: InventoryItem[],
  existingPendingItems: ShoppingItem[] = []
): MultiUseShoppingCandidate[] {
  const multiUseInventoryNames = new Set(
    inventory
      .filter((item) => item.isMultiUse === true)
      .map((item) => item.normalizedProductName)
  );

  const buckets = new Map<
    string,
    {
      normalizedName: string;
      productName: string;
      familyKey: string;
      canonicalUnit: string;
      preferredOriginalUnit: string;
      totalCanonicalRequired: number;
      sourceRecipeIds: Set<string>;
      sourceRecipeNames: Set<string>;
    }
  >();

  for (const selection of selections) {
    const { recipe, targetServings } = selection;
    const safeServings =
      Number.isFinite(targetServings) && targetServings >= 1
        ? Math.round(targetServings)
        : recipe.servings;

    for (const ing of recipe.ingredients) {
      const isMultiUse = Boolean(ing.isMultiUse || multiUseInventoryNames.has(ing.normalizedName));
      if (!isMultiUse) continue;

      const scaledQty = scaleIngredientQuantity(ing.quantity, recipe.servings, safeServings);
      if (scaledQty <= 0) continue;

      const { familyKey, canonicalUnit } = getUnitFamilyInfo(ing.unit);
      const qtyInCanonical =
        convertCompatibleQuantity(scaledQty, ing.unit, canonicalUnit) ?? scaledQty;

      const existing = buckets.get(ing.normalizedName);
      if (existing) {
        existing.sourceRecipeIds.add(recipe.id);
        existing.sourceRecipeNames.add(recipe.name);
        if (existing.familyKey === familyKey) {
          existing.totalCanonicalRequired = roundQuantity(
            existing.totalCanonicalRequired + qtyInCanonical
          );
        }
      } else {
        buckets.set(ing.normalizedName, {
          normalizedName: ing.normalizedName,
          productName: ing.name,
          familyKey,
          canonicalUnit,
          preferredOriginalUnit: ing.unit,
          totalCanonicalRequired: roundQuantity(qtyInCanonical),
          sourceRecipeIds: new Set([recipe.id]),
          sourceRecipeNames: new Set([recipe.name]),
        });
      }
    }
  }

  const results: MultiUseShoppingCandidate[] = [];

  for (const bucket of buckets.values()) {
    const formatted = formatCanonicalQuantityAndUnit(
      bucket.totalCanonicalRequired,
      bucket.familyKey,
      bucket.preferredOriginalUnit
    );

    const inventoryBatches = inventory
      .filter((item) => item.normalizedProductName === bucket.normalizedName && item.quantity > 0)
      .map((item) => ({
        itemId: item.id,
        productName: item.productName,
        quantity: roundQuantity(item.quantity),
        unit: item.unit,
        storageLocation: item.storageLocation,
      }));

    const matchingPendingItemIds = existingPendingItems
      .filter(
        (item) => item.status === 'pending' && item.normalizedProductName === bucket.normalizedName
      )
      .map((item) => item.id);

    results.push({
      key: `multi::${bucket.normalizedName}`,
      normalizedName: bucket.normalizedName,
      productName: bucket.productName,
      quantity: formatted.quantity,
      unit: formatted.unit,
      category: inferShoppingCategory(bucket.productName, inventory),
      sourceRecipeIds: Array.from(bucket.sourceRecipeIds),
      sourceRecipeNames: Array.from(bucket.sourceRecipeNames),
      hasInventoryRecord: inventoryBatches.length > 0,
      inventoryBatches,
      matchingPendingItemIds,
      alreadyOnShoppingList: matchingPendingItemIds.length > 0,
    });
  }

  return results.sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
}

/**
 * Resolves confirmed multi-use availability choices:
 * - 'available': schedules any matching pending shopping list entries for deletion.
 * - 'not_available': schedules adding the ingredient to the shopping list.
 * - 'undecided': performs no changes.
 */
export function resolveMultiUseConfirmationActions(
  candidates: MultiUseShoppingCandidate[],
  decisionsByKey: Record<string, MultiUseAvailabilityDecision>
): {
  itemIdsToDeleteFromShoppingList: string[];
  itemsToAddToShoppingList: {
    productName: string;
    quantity: number;
    unit: string;
    category: string;
    sourceType: 'recipe';
    sourceRecipeIds: string[];
    sourceRecipeNames: string[];
    isMultiUse: true;
  }[];
} {
  const deleteIds = new Set<string>();
  const itemsToAddToShoppingList: {
    productName: string;
    quantity: number;
    unit: string;
    category: string;
    sourceType: 'recipe';
    sourceRecipeIds: string[];
    sourceRecipeNames: string[];
    isMultiUse: true;
  }[] = [];

  for (const candidate of candidates) {
    const decision = decisionsByKey[candidate.key] ?? 'undecided';
    if (decision === 'available') {
      for (const id of candidate.matchingPendingItemIds) {
        deleteIds.add(id);
      }
    } else if (decision === 'not_available') {
      itemsToAddToShoppingList.push({
        productName: candidate.productName,
        quantity: candidate.quantity,
        unit: candidate.unit,
        category: candidate.category,
        sourceType: 'recipe',
        sourceRecipeIds: candidate.sourceRecipeIds,
        sourceRecipeNames: candidate.sourceRecipeNames,
        isMultiUse: true,
      });
    }
  }

  return {
    itemIdsToDeleteFromShoppingList: Array.from(deleteIds),
    itemsToAddToShoppingList,
  };
}

/**
 * Computes shopping top-ups for inventory items whose total stock is below minimumStock.
 */
export function computeLowStockShoppingNeeds(
  inventory: InventoryItem[],
  existingPendingItems: ShoppingItem[] = []
): GeneratedShoppingCandidate[] {
  const thresholdBuckets = new Map<
    string,
    {
      key: string;
      normalizedName: string;
      productName: string;
      category: string;
      familyKey: string;
      canonicalUnit: string;
      preferredUnit: string;
      minCanonical: number;
    }
  >();

  for (const item of inventory) {
    if (!item.minimumStock || item.minimumStock <= 0) continue;
    const { familyKey, canonicalUnit } = getUnitFamilyInfo(item.unit);
    const key = `${item.normalizedProductName}::${familyKey}`;
    const minCanonical =
      convertCompatibleQuantity(item.minimumStock, item.unit, canonicalUnit) ?? item.minimumStock;

    const existing = thresholdBuckets.get(key);
    if (existing) {
      existing.minCanonical = Math.max(existing.minCanonical, minCanonical);
    } else {
      thresholdBuckets.set(key, {
        key,
        normalizedName: item.normalizedProductName,
        productName: item.productName,
        category: item.category || 'Other',
        familyKey,
        canonicalUnit,
        preferredUnit: item.unit,
        minCanonical,
      });
    }
  }

  const candidates: GeneratedShoppingCandidate[] = [];

  for (const bucket of thresholdBuckets.values()) {
    let availableCanonical = 0;
    for (const item of inventory) {
      if (item.normalizedProductName !== bucket.normalizedName) continue;
      const conv = convertCompatibleQuantity(item.quantity, item.unit, bucket.canonicalUnit);
      if (conv !== null) {
        availableCanonical = roundQuantity(availableCanonical + conv);
      }
    }

    const missingCanonical = roundQuantity(bucket.minCanonical - availableCanonical);
    if (missingCanonical <= 0) continue;

    const formatted = formatCanonicalQuantityAndUnit(
      missingCanonical,
      bucket.familyKey,
      bucket.preferredUnit
    );
    const totalRequiredDisplay =
      convertCompatibleQuantity(bucket.minCanonical, bucket.canonicalUnit, formatted.unit) ??
      bucket.minCanonical;
    const availableDisplay =
      convertCompatibleQuantity(availableCanonical, bucket.canonicalUnit, formatted.unit) ?? 0;

    let alreadyPendingQuantity = 0;
    for (const pending of existingPendingItems) {
      if (pending.status !== 'pending') continue;
      if (pending.normalizedProductName !== bucket.normalizedName) continue;
      const conv = convertCompatibleQuantity(pending.quantity, pending.unit, formatted.unit);
      if (conv !== null) {
        alreadyPendingQuantity = roundQuantity(alreadyPendingQuantity + conv);
      }
    }

    candidates.push({
      key: bucket.key,
      normalizedName: bucket.normalizedName,
      productName: bucket.productName,
      quantity: formatted.quantity,
      unit: formatted.unit,
      category: bucket.category,
      totalRequired: roundQuantity(totalRequiredDisplay),
      availableInInventory: roundQuantity(availableDisplay),
      alreadyPendingQuantity,
      alreadyCoveredBySameRecipes: alreadyPendingQuantity >= formatted.quantity,
      sourceType: 'low_stock',
      sourceRecipeIds: [],
      sourceRecipeNames: [],
      hasIncompatibleInventory: false,
      incompatibleBatches: [],
    });
  }

  return candidates.sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
}

export interface MergedShoppingPlanResult {
  action: 'create' | 'update';
  targetItemId?: string;
  mergedQuantity: number;
  mergedUnit: string;
  mergedSourceRecipeIds: string[];
  mergedSourceRecipeNames: string[];
}

/**
 * Pure helper determining how an incoming shopping requirement merges into an existing
 * compatible pending shopping list item without creating duplicates.
 */
export function planPendingShoppingMerge(
  existingPending: ShoppingItem[],
  incoming: {
    normalizedName: string;
    quantity: number;
    unit: string;
    sourceType: 'manual' | 'recipe' | 'low_stock';
    sourceRecipeIds?: string[];
    sourceRecipeNames?: string[];
    skipIfSameRecipeAlreadyIncluded?: boolean;
  }
): MergedShoppingPlanResult {
  const compatibleMatch = existingPending.find((item) => {
    if (item.status !== 'pending') return false;
    if (item.normalizedProductName !== incoming.normalizedName) return false;
    return convertCompatibleQuantity(incoming.quantity, incoming.unit, item.unit) !== null;
  });

  const incomingIds = incoming.sourceRecipeIds ?? [];
  const incomingNames = incoming.sourceRecipeNames ?? [];

  if (!compatibleMatch) {
    return {
      action: 'create',
      mergedQuantity: roundQuantity(incoming.quantity),
      mergedUnit: incoming.unit,
      mergedSourceRecipeIds: incomingIds.slice(0, 30),
      mergedSourceRecipeNames: incomingNames.slice(0, 30),
    };
  }

  const { familyKey, canonicalUnit } = getUnitFamilyInfo(compatibleMatch.unit);
  const existingCanonical =
    convertCompatibleQuantity(compatibleMatch.quantity, compatibleMatch.unit, canonicalUnit) ??
    compatibleMatch.quantity;
  const incomingCanonical =
    convertCompatibleQuantity(incoming.quantity, incoming.unit, canonicalUnit) ?? incoming.quantity;

  const existingIds = new Set(compatibleMatch.sourceRecipeIds ?? []);
  const allIncomingAlreadyPresent =
    incoming.skipIfSameRecipeAlreadyIncluded &&
    incomingIds.length > 0 &&
    incomingIds.every((id) => existingIds.has(id));

  const nextCanonical = allIncomingAlreadyPresent
    ? Math.max(existingCanonical, incomingCanonical)
    : roundQuantity(existingCanonical + incomingCanonical);

  const formatted = formatCanonicalQuantityAndUnit(
    nextCanonical,
    familyKey,
    compatibleMatch.unit
  );

  const mergedSourceRecipeIds = Array.from(
    new Set([...(compatibleMatch.sourceRecipeIds ?? []), ...incomingIds])
  ).slice(0, 30);
  const mergedSourceRecipeNames = Array.from(
    new Set([...(compatibleMatch.sourceRecipeNames ?? []), ...incomingNames])
  ).slice(0, 30);

  return {
    action: 'update',
    targetItemId: compatibleMatch.id,
    mergedQuantity: formatted.quantity,
    mergedUnit: formatted.unit,
    mergedSourceRecipeIds,
    mergedSourceRecipeNames,
  };
}

export function filterAndSortShoppingItems(
  items: ShoppingItem[],
  options: {
    search?: string;
    view?: ShoppingFilterView;
    sort?: ShoppingSortMode;
  }
): ShoppingItem[] {
  const search = (options.search ?? '').trim().toLowerCase();
  const view = options.view ?? 'pending';
  const sort = options.sort ?? 'category_asc';

  const filtered = items.filter((item) => {
    if (view !== 'all' && item.status !== view) {
      return false;
    }

    if (search) {
      const recipeNames = (item.sourceRecipeNames ?? []).join(' ');
      const haystack = `${item.productName} ${item.category} ${item.notes ?? ''} ${recipeNames}`.toLowerCase();
      if (!haystack.includes(search)) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'pending' ? -1 : 1;
    }

    if (a.status === 'purchased') {
      const aTime = a.purchasedAtMillis ?? a.updatedAtMillis;
      const bTime = b.purchasedAtMillis ?? b.updatedAtMillis;
      return bTime - aTime;
    }

    if (sort === 'category_asc') {
      const byCategory = a.category.localeCompare(b.category);
      if (byCategory !== 0) return byCategory;
    }
    return a.normalizedProductName.localeCompare(b.normalizedProductName);
  });
}
