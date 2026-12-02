import { describe, expect, it } from 'vitest';
import {
  computeLowStockShoppingNeeds,
  computeMultiUseChecksFromRecipes,
  computeShoppingNeedsFromRecipes,
  filterAndSortShoppingItems,
  inferShoppingCategory,
  planPendingShoppingMerge,
  resolveMultiUseConfirmationActions,
  validatePurchaseConfirmInput,
  validateShoppingItemInput,
} from '../lib/shoppingLogic';
import type { InventoryItem } from '../types/inventory';
import type { Recipe } from '../types/recipe';
import type { ShoppingItem } from '../types/shopping';

function makeInventoryBatch(
  overrides: Partial<InventoryItem> & { id: string }
): InventoryItem {
  const name = overrides.productName ?? 'Tomatoes';
  return {
    id: overrides.id,
    householdId: 'hh_1',
    productName: name,
    normalizedProductName: name.trim().toLowerCase(),
    category: overrides.category ?? 'Vegetables',
    quantity: overrides.quantity ?? 100,
    unit: overrides.unit ?? 'g',
    storageLocation: overrides.storageLocation ?? 'Fridge',
    minimumStock: overrides.minimumStock,
    isMultiUse: overrides.isMultiUse,
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: 1000,
    updatedAtMillis: 1000,
  };
}

function makeRecipe(overrides: Partial<Recipe> & { id: string }): Recipe {
  const name = overrides.name ?? 'Tomato Sauce';
  return {
    id: overrides.id,
    householdId: 'hh_1',
    name,
    normalizedName: name.trim().toLowerCase(),
    preparationTime: 10,
    cookingTime: 20,
    servings: overrides.servings ?? 2,
    category: 'Dinner',
    ingredients: overrides.ingredients ?? [],
    instructions: ['Cook together.'],
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: 1000,
    updatedAtMillis: 1000,
  };
}

function makeShoppingItem(overrides: Partial<ShoppingItem> & { id: string }): ShoppingItem {
  const name = overrides.productName ?? 'Tomatoes';
  return {
    id: overrides.id,
    householdId: 'hh_1',
    productName: name,
    normalizedProductName: name.trim().toLowerCase(),
    quantity: overrides.quantity ?? 300,
    unit: overrides.unit ?? 'g',
    category: overrides.category ?? 'Vegetables',
    status: overrides.status ?? 'pending',
    sourceType: overrides.sourceType ?? 'recipe',
    sourceRecipeIds: overrides.sourceRecipeIds,
    sourceRecipeNames: overrides.sourceRecipeNames,
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: 1000,
    updatedAtMillis: 1000,
    purchasedAtMillis: overrides.purchasedAtMillis,
  };
}

describe('Phase 4 — Shopping List Calculations, Aggregation & Validation', () => {
  it('computes exact missing quantity for a single recipe and aggregates multiple recipes cleanly', () => {
    const recipeA = makeRecipe({
      id: 'rec_a',
      name: 'Marinara',
      servings: 2,
      ingredients: [
        { id: 'i1', name: 'Tomatoes', normalizedName: 'tomatoes', quantity: 500, unit: 'g' },
      ],
    });
    const recipeB = makeRecipe({
      id: 'rec_b',
      name: 'Bruschetta',
      servings: 2,
      ingredients: [
        { id: 'i2', name: 'Tomatoes', normalizedName: 'tomatoes', quantity: 300, unit: 'g' },
      ],
    });

    const inventory = [
      makeInventoryBatch({ id: 'inv_1', productName: 'Tomatoes', quantity: 200, unit: 'g' }),
    ];

    // Single recipe: 500g - 200g = 300g
    const singleNeed = computeShoppingNeedsFromRecipes(
      [{ recipe: recipeA, targetServings: 2 }],
      inventory
    );
    expect(singleNeed).toHaveLength(1);
    expect(singleNeed[0]).toMatchObject({
      productName: 'Tomatoes',
      totalRequired: 500,
      availableInInventory: 200,
      quantity: 300,
      unit: 'g',
    });

    // Combined recipes: (500g + 300g) - 200g = 600g
    const combinedNeed = computeShoppingNeedsFromRecipes(
      [
        { recipe: recipeA, targetServings: 2 },
        { recipe: recipeB, targetServings: 2 },
      ],
      inventory
    );
    expect(combinedNeed).toHaveLength(1);
    expect(combinedNeed[0]).toMatchObject({
      productName: 'Tomatoes',
      totalRequired: 800,
      availableInInventory: 200,
      quantity: 600,
      unit: 'g',
      sourceRecipeIds: ['rec_a', 'rec_b'],
    });
  });

  it('aggregates compatible units across recipes (g + kg) and accounts for serving scaling', () => {
    const recipeA = makeRecipe({
      id: 'rec_a',
      servings: 2,
      ingredients: [
        { id: 'i1', name: 'Potatoes', normalizedName: 'potatoes', quantity: 500, unit: 'g' },
      ],
    });
    const recipeB = makeRecipe({
      id: 'rec_b',
      servings: 2,
      ingredients: [
        { id: 'i2', name: 'Potatoes', normalizedName: 'potatoes', quantity: 0.5, unit: 'kg' },
      ],
    });

    const inventory = [
      makeInventoryBatch({ id: 'inv_1', productName: 'Potatoes', quantity: 200, unit: 'g' }),
    ];

    // Double recipeA servings -> 1000g + 500g = 1500g total, minus 200g = 1300g -> 1.3 kg
    const needs = computeShoppingNeedsFromRecipes(
      [
        { recipe: recipeA, targetServings: 4 },
        { recipe: recipeB, targetServings: 2 },
      ],
      inventory
    );
    expect(needs).toHaveLength(1);
    expect(needs[0]).toMatchObject({
      quantity: 1.3,
      unit: 'kg',
      totalRequired: 1.5,
      availableInInventory: 0.2,
    });
  });

  it('never silently converts or merges incompatible units (g vs cups) and omits fully covered items', () => {
    const recipe = makeRecipe({
      id: 'rec_1',
      servings: 2,
      ingredients: [
        { id: 'i_flour_mass', name: 'Flour', normalizedName: 'flour', quantity: 200, unit: 'g' },
        { id: 'i_flour_cups', name: 'Flour', normalizedName: 'flour', quantity: 2, unit: 'cups' },
        { id: 'i_salt', name: 'Salt', normalizedName: 'salt', quantity: 1, unit: 'tsp' },
      ],
    });

    const inventory = [
      makeInventoryBatch({ id: 'inv_flour', productName: 'Flour', quantity: 500, unit: 'g' }),
      makeInventoryBatch({ id: 'inv_salt', productName: 'Salt', quantity: 50, unit: 'tsp' }),
    ];

    const needs = computeShoppingNeedsFromRecipes(
      [{ recipe, targetServings: 2 }],
      inventory
    );

    // 200g flour covered by 500g; salt covered; 2 cups flour cannot convert from g so it stays flagged!
    expect(needs).toHaveLength(1);
    expect(needs[0]).toMatchObject({
      productName: 'Flour',
      quantity: 2,
      unit: 'cups',
      availableInInventory: 0,
      hasIncompatibleInventory: true,
    });
    expect(needs[0].incompatibleBatches).toHaveLength(1);
  });

  it('merges compatible pending shopping items and prevents duplicate re-adds from the same recipe', () => {
    const existingPending: ShoppingItem[] = [
      makeShoppingItem({
        id: 'shop_1',
        productName: 'Tomatoes',
        quantity: 300,
        unit: 'g',
        sourceType: 'recipe',
        sourceRecipeIds: ['rec_a'],
        sourceRecipeNames: ['Marinara'],
      }),
    ];

    // Re-adding from the same recipe does not double count
    const sameRecipeMerge = planPendingShoppingMerge(existingPending, {
      normalizedName: 'tomatoes',
      quantity: 300,
      unit: 'g',
      sourceType: 'recipe',
      sourceRecipeIds: ['rec_a'],
      sourceRecipeNames: ['Marinara'],
      skipIfSameRecipeAlreadyIncluded: true,
    });
    expect(sameRecipeMerge).toMatchObject({
      action: 'update',
      targetItemId: 'shop_1',
      mergedQuantity: 300,
      mergedUnit: 'g',
    });

    // Adding from another recipe in compatible unit (kg) aggregates properly
    const newRecipeMerge = planPendingShoppingMerge(existingPending, {
      normalizedName: 'tomatoes',
      quantity: 0.25,
      unit: 'kg',
      sourceType: 'recipe',
      sourceRecipeIds: ['rec_b'],
      sourceRecipeNames: ['Bruschetta'],
      skipIfSameRecipeAlreadyIncluded: true,
    });
    expect(newRecipeMerge).toMatchObject({
      action: 'update',
      targetItemId: 'shop_1',
      mergedQuantity: 550,
      mergedUnit: 'g',
      mergedSourceRecipeIds: ['rec_a', 'rec_b'],
    });

    // Incompatible unit creates a separate entry instead of merging inaccurately
    const incompatible = planPendingShoppingMerge(existingPending, {
      normalizedName: 'tomatoes',
      quantity: 2,
      unit: 'pcs',
      sourceType: 'manual',
    });
    expect(incompatible.action).toBe('create');
  });

  it('calculates low-stock refill needs accurately across batches', () => {
    const inventory = [
      makeInventoryBatch({
        id: 'milk_1',
        productName: 'Whole Milk',
        category: 'Dairy',
        quantity: 0.5,
        unit: 'L',
        minimumStock: 2,
      }),
      makeInventoryBatch({
        id: 'milk_2',
        productName: 'Whole Milk',
        category: 'Dairy',
        quantity: 500,
        unit: 'ml',
      }),
    ];

    const needs = computeLowStockShoppingNeeds(inventory);
    expect(needs).toHaveLength(1);
    expect(needs[0]).toMatchObject({
      productName: 'Whole Milk',
      totalRequired: 2,
      availableInInventory: 1,
      quantity: 1,
      unit: 'L',
      sourceType: 'low_stock',
    });
  });

  it('validates shopping item and purchase confirmation payloads against schema constraints', () => {
    const badItem = validateShoppingItemInput({
      productName: '   ',
      quantity: 0,
      unit: '',
      category: '',
    });
    expect(badItem.valid).toBe(false);
    expect(badItem.errors.length).toBeGreaterThanOrEqual(3);

    const goodItem = validateShoppingItemInput({
      productName: '  Olive   Oil ',
      quantity: '500',
      unit: 'ml',
      category: 'Oils and Sauces',
      notes: 'Extra virgin',
    });
    expect(goodItem.valid).toBe(true);
    expect(goodItem.data).toMatchObject({
      productName: 'Olive Oil',
      normalizedProductName: 'olive oil',
      quantity: 500,
      unit: 'ml',
    });

    const badPurchase = validatePurchaseConfirmInput({
      shoppingItemId: 'shop_1',
      idempotencyKey: 'pur_1',
      purchasedQuantity: -1,
      unit: 'ml',
      storageLocation: 'Fridge',
      expirationDate: '2026-02-31',
    });
    expect(badPurchase.valid).toBe(false);
    expect(badPurchase.errors).toHaveLength(2);

    const goodPurchase = validatePurchaseConfirmInput({
      shoppingItemId: 'shop_1',
      idempotencyKey: 'pur_1',
      purchasedQuantity: '750',
      unit: 'ml',
      storageLocation: 'Pantry / Cupboard',
      expirationDate: '2027-06-01',
    });
    expect(goodPurchase.valid).toBe(true);
    expect(goodPurchase.data).toEqual({
      purchasedQuantity: 750,
      storageLocation: 'Pantry / Cupboard',
      expirationDate: '2027-06-01',
    });
  });

  it('infers categories from existing inventory or grocery keywords and filters/sorts shopping items', () => {
    const inv = [
      makeInventoryBatch({ id: 'b1', productName: 'Oat Milk', category: 'Beverages' }),
    ];
    expect(inferShoppingCategory('Oat Milk', inv)).toBe('Beverages');
    expect(inferShoppingCategory('Fresh Garlic', inv)).toBe('Vegetables');

    const list = [
      makeShoppingItem({ id: 's1', productName: 'Apples', category: 'Fruits', status: 'pending' }),
      makeShoppingItem({
        id: 's2',
        productName: 'Bread',
        category: 'Bakery',
        status: 'purchased',
        purchasedAtMillis: 5000,
      }),
      makeShoppingItem({ id: 's3', productName: 'Almonds', category: 'Snacks', status: 'pending' }),
    ];

    expect(
      filterAndSortShoppingItems(list, { view: 'pending', sort: 'category_asc' }).map((i) => i.id)
    ).toEqual(['s1', 's3']);
    expect(
      filterAndSortShoppingItems(list, { view: 'all', sort: 'name_asc' }).map((i) => i.id)
    ).toEqual(['s3', 's1', 's2']);
  });

  it('excludes multi-use ingredients from auto-add, reminds to check availability, and resolves confirmed delete or add actions', () => {
    const validatedMultiUseItem = validateShoppingItemInput({
      productName: 'Tomato Paste',
      quantity: 1,
      unit: 'pcs',
      category: 'Canned Goods',
      isMultiUse: true,
    });
    expect(validatedMultiUseItem.valid).toBe(true);
    expect(validatedMultiUseItem.data?.isMultiUse).toBe(true);

    const recipe = makeRecipe({
      id: 'rec_herb',
      name: 'Herbed Pasta',
      servings: 2,
      ingredients: [
        { id: 'i_pasta', name: 'Penne Pasta', normalizedName: 'penne pasta', quantity: 250, unit: 'g' },
        { id: 'i_oregano', name: 'Oregano', normalizedName: 'oregano', quantity: 1, unit: 'tsp', isMultiUse: true },
        { id: 'i_oil', name: 'Olive Oil', normalizedName: 'olive oil', quantity: 2, unit: 'tbsp' },
        { id: 'i_paste', name: 'Tomato Paste', normalizedName: 'tomato paste', quantity: 1, unit: 'tbsp', isMultiUse: true },
      ],
    });

    const inventory = [
      makeInventoryBatch({
        id: 'inv_oil',
        productName: 'Olive Oil',
        category: 'Oils and Sauces',
        quantity: 0,
        unit: 'ml',
        isMultiUse: true,
      }),
    ];

    const pendingList: ShoppingItem[] = [
      makeShoppingItem({
        id: 'shop_oregano',
        productName: 'Oregano',
        category: 'Spices and Herbs',
        quantity: 1,
        unit: 'package',
        status: 'pending',
      }),
    ];

    // Automatic needs exclude Oregano, Olive Oil, and Tomato Paste, keeping only Penne Pasta
    const regularNeeds = computeShoppingNeedsFromRecipes(
      [{ recipe, targetServings: 2 }],
      inventory,
      pendingList
    );
    expect(regularNeeds.map((n) => n.normalizedName)).toEqual(['penne pasta']);

    // Multi-use candidates include Oregano (from recipe), Olive Oil (from inventory), Tomato Paste (from recipe)
    const multiUseChecks = computeMultiUseChecksFromRecipes(
      [{ recipe, targetServings: 2 }],
      inventory,
      pendingList
    );
    expect(multiUseChecks.map((c) => c.normalizedName)).toEqual([
      'olive oil',
      'oregano',
      'tomato paste',
    ]);

    const oreganoCheck = multiUseChecks.find((c) => c.normalizedName === 'oregano')!;
    expect(oreganoCheck.alreadyOnShoppingList).toBe(true);
    expect(oreganoCheck.matchingPendingItemIds).toEqual(['shop_oregano']);

    const pasteCheck = multiUseChecks.find((c) => c.normalizedName === 'tomato paste')!;
    expect(pasteCheck.alreadyOnShoppingList).toBe(false);

    // User confirms Oregano is still available (delete from list), Tomato Paste is not available (add to list), Olive Oil undecided (no-op)
    const resolved = resolveMultiUseConfirmationActions(multiUseChecks, {
      [oreganoCheck.key]: 'available',
      [pasteCheck.key]: 'not_available',
    });

    expect(resolved.itemIdsToDeleteFromShoppingList).toEqual(['shop_oregano']);
    expect(resolved.itemsToAddToShoppingList).toEqual([
      expect.objectContaining({
        productName: 'Tomato Paste',
        quantity: 1,
        unit: 'tbsp',
        sourceType: 'recipe',
        isMultiUse: true,
      }),
    ]);
  });
});
