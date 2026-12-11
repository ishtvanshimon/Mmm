import { describe, expect, it } from 'vitest';
import {
  aggregateBatchDeductions,
  convertCompatibleQuantity,
  evaluateRecipeAvailability,
  filterAndSortRecipes,
  isIngredientMultiUse,
  planFefoDeductionForIngredient,
  scaleIngredientQuantity,
  sortBatchesFefo,
  validateRecipeInput,
} from '../lib/recipeLogic';
import { evaluateRecipeRecommendation } from '../lib/recommendationLogic';
import type { InventoryItem } from '../types/inventory';
import type { Recipe } from '../types/recipe';

function makeBatch(overrides: Partial<InventoryItem> & { id: string }): InventoryItem {
  return {
    id: overrides.id,
    householdId: 'hh_1',
    productName: overrides.productName ?? 'Whole Milk',
    normalizedProductName: (overrides.productName ?? 'Whole Milk').trim().toLowerCase(),
    category: overrides.category ?? 'Dairy & Eggs',
    quantity: overrides.quantity ?? 1,
    unit: overrides.unit ?? 'L',
    storageLocation: overrides.storageLocation ?? 'Fridge',
    expirationDate: overrides.expirationDate,
    isMultiUse: overrides.isMultiUse,
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: overrides.createdAtMillis ?? 1000,
    updatedAtMillis: overrides.updatedAtMillis ?? 1000,
  };
}

function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: overrides.id ?? 'rec_1',
    householdId: 'hh_1',
    name: overrides.name ?? 'Creamy Oats',
    normalizedName: (overrides.name ?? 'Creamy Oats').trim().toLowerCase(),
    preparationTime: overrides.preparationTime ?? 5,
    cookingTime: overrides.cookingTime ?? 10,
    servings: overrides.servings ?? 2,
    category: overrides.category ?? 'Breakfast',
    ingredients: overrides.ingredients ?? [
      {
        id: 'ing_1',
        name: 'Whole Milk',
        normalizedName: 'whole milk',
        quantity: 1.5,
        unit: 'L',
      },
    ],
    instructions: overrides.instructions ?? ['Warm milk and oats together.'],
    tags: overrides.tags,
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: 1000,
    updatedAtMillis: 1000,
  };
}

describe('Phase 3 — Recipe Scaling, Availability & FEFO Deductions', () => {
  it('scales ingredient quantities proportionally without mutating base recipe data', () => {
    expect(scaleIngredientQuantity(200, 2, 5)).toBe(500);
    expect(scaleIngredientQuantity(1.5, 4, 2)).toBe(0.75);
    expect(scaleIngredientQuantity(1, 3, 2)).toBe(0.667);
  });

  it('converts only exact compatible unit pairs and rejects incompatible ones', () => {
    expect(convertCompatibleQuantity(1.5, 'kg', 'g')).toBe(1500);
    expect(convertCompatibleQuantity(500, 'ml', 'L')).toBe(0.5);
    expect(convertCompatibleQuantity(2, 'tbsp', 'tsp')).toBe(6);
    expect(convertCompatibleQuantity(3, 'pieces', 'pcs')).toBe(3);

    // Incompatible or density-dependent conversions must return null
    expect(convertCompatibleQuantity(250, 'g', 'cup')).toBeNull();
    expect(convertCompatibleQuantity(200, 'ml', 'g')).toBeNull();
  });

  it('deducts earliest-expiring inventory batches first (FEFO) across multiple batches', () => {
    const milkA = makeBatch({
      id: 'batch_a',
      productName: 'Whole Milk',
      quantity: 1,
      unit: 'L',
      expirationDate: '2026-12-05',
      createdAtMillis: 2000,
    });
    const milkB = makeBatch({
      id: 'batch_b',
      productName: 'Whole Milk',
      quantity: 2,
      unit: 'L',
      expirationDate: '2026-12-12',
      createdAtMillis: 1000,
    });
    const milkUndated = makeBatch({
      id: 'batch_c',
      productName: 'Whole Milk',
      quantity: 1,
      unit: 'L',
      createdAtMillis: 500,
    });

    const ordered = sortBatchesFefo([milkUndated, milkB, milkA]);
    expect(ordered.map((b) => b.id)).toEqual(['batch_a', 'batch_b', 'batch_c']);

    const plan = planFefoDeductionForIngredient(1.5, 'L', [milkB, milkA]);
    expect(plan.availableQuantity).toBe(3);
    expect(plan.missingQuantity).toBe(0);
    expect(plan.plannedDeductions).toEqual([
      expect.objectContaining({
        itemId: 'batch_a',
        deductInBatchUnit: 1,
        remainingInBatchUnit: 0,
      }),
      expect.objectContaining({
        itemId: 'batch_b',
        deductInBatchUnit: 0.5,
        remainingInBatchUnit: 1.5,
      }),
    ]);
  });

  it('handles compatible cross-unit FEFO deductions (recipe in ml, inventory in L) and clamps to zero', () => {
    const milk = makeBatch({
      id: 'batch_l',
      productName: 'Whole Milk',
      quantity: 0.4,
      unit: 'L',
      expirationDate: '2026-12-05',
    });

    const plan = planFefoDeductionForIngredient(600, 'ml', [milk]);
    expect(plan.availableQuantity).toBe(400);
    expect(plan.missingQuantity).toBe(200);
    expect(plan.plannedDeductions[0]).toMatchObject({
      itemId: 'batch_l',
      deductInBatchUnit: 0.4,
      remainingInBatchUnit: 0,
    });
  });

  it('detects available, partial, missing, and incompatible_unit ingredient states without double-counting shared stock', () => {
    const recipe = makeRecipe({
      servings: 2,
      ingredients: [
        { id: 'i_milk_1', name: 'Whole Milk', normalizedName: 'whole milk', quantity: 0.8, unit: 'L' },
        { id: 'i_milk_2', name: 'Whole Milk', normalizedName: 'whole milk', quantity: 0.5, unit: 'L' },
        { id: 'i_flour', name: 'Flour', normalizedName: 'flour', quantity: 2, unit: 'cup' },
        { id: 'i_cinnamon', name: 'Cinnamon', normalizedName: 'cinnamon', quantity: 1, unit: 'tsp' },
      ],
    });

    const inventory = [
      makeBatch({ id: 'b_milk', productName: 'Whole Milk', quantity: 1, unit: 'L' }),
      makeBatch({ id: 'b_flour', productName: 'Flour', quantity: 500, unit: 'g' }),
    ];

    const summary = evaluateRecipeAvailability(recipe, inventory, 2);
    expect(summary.readyToCook).toBe(false);
    expect(summary.availableCount).toBe(1);
    expect(summary.partialCount).toBe(1);
    expect(summary.incompatibleCount).toBe(1);
    expect(summary.missingCount).toBe(1);

    expect(summary.items[0].status).toBe('available');
    expect(summary.items[1].status).toBe('partial');
    expect(summary.items[1].availableQuantity).toBe(0.2);
    expect(summary.items[1].missingQuantity).toBe(0.3);

    expect(summary.items[2].status).toBe('incompatible_unit');
    expect(summary.items[2].incompatibleBatches).toHaveLength(1);
    expect(summary.items[3].status).toBe('missing');

    // Aggregated batch deduction combines both rows sharing b_milk cleanly without exceeding 1 L
    const aggregated = aggregateBatchDeductions(summary.items);
    expect(aggregated).toEqual([
      {
        itemId: 'b_milk',
        productName: 'Whole Milk',
        unit: 'L',
        totalDeducted: 1,
      },
    ]);
  });

  it('evaluates scaled recipe availability dynamically when servings change', () => {
    const recipe = makeRecipe({
      servings: 2,
      ingredients: [
        { id: 'i_oats', name: 'Rolled Oats', normalizedName: 'rolled oats', quantity: 100, unit: 'g' },
      ],
    });
    const oats = makeBatch({ id: 'b_oats', productName: 'Rolled Oats', quantity: 150, unit: 'g' });

    const twoServings = evaluateRecipeAvailability(recipe, [oats], 2);
    expect(twoServings.readyToCook).toBe(true);
    expect(twoServings.items[0].scaledQuantity).toBe(100);

    const fourServings = evaluateRecipeAvailability(recipe, [oats], 4);
    expect(fourServings.readyToCook).toBe(false);
    expect(fourServings.items[0].scaledQuantity).toBe(200);
    expect(fourServings.items[0].missingQuantity).toBe(50);
  });

  it('validates recipe input bounds and normalizes fields', () => {
    const invalid = validateRecipeInput({
      name: '  ',
      preparationTime: -1,
      cookingTime: 15,
      servings: 0,
      category: '',
      ingredients: [{ name: '', quantity: 0, unit: '' }],
      instructions: ['   '],
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThanOrEqual(4);

    const valid = validateRecipeInput({
      name: '  Garlic   Pasta  ',
      description: 'Quick dinner',
      preparationTime: '10',
      cookingTime: '15',
      servings: '2',
      category: 'Pasta & Grains',
      ingredients: [{ name: ' Spaghetti ', quantity: '250', unit: 'g', notes: 'dried' }],
      instructions: ['Boil salted water.', '   ', 'Toss with garlic oil.'],
      tags: ['quick', 'quick', 'vegetarian'],
    });

    expect(valid.valid).toBe(true);
    expect(valid.data?.name).toBe('Garlic Pasta');
    expect(valid.data?.normalizedName).toBe('garlic pasta');
    expect(valid.data?.instructions).toEqual(['Boil salted water.', 'Toss with garlic oil.']);
    expect(valid.data?.tags).toEqual(['quick', 'vegetarian']);
  });

  it('filters and sorts recipes by search, category, and readiness', () => {
    const r1 = makeRecipe({ id: 'r1', name: 'Zucchini Soup', category: 'Soup & Stew', tags: ['light'] });
    const r2 = makeRecipe({ id: 'r2', name: 'Apple Pancakes', category: 'Breakfast', tags: ['sweet'] });

    const availabilityById = {
      r1: evaluateRecipeAvailability(r1, [], 2),
      r2: evaluateRecipeAvailability(
        r2,
        [makeBatch({ id: 'm1', productName: 'Whole Milk', quantity: 2, unit: 'L' })],
        2
      ),
    };

    expect(
      filterAndSortRecipes([r1, r2], { readiness: 'ready', availabilityById }).map((r) => r.id)
    ).toEqual(['r2']);
    expect(
      filterAndSortRecipes([r1, r2], { search: 'light', availabilityById }).map((r) => r.id)
    ).toEqual(['r1']);
    expect(
      filterAndSortRecipes([r1, r2], { availabilityById }).map((r) => r.id)
    ).toEqual(['r2', 'r1']);
  });

  it('tracks multi-use ingredients from recipe flags or inventory and preserves isMultiUse during validation', () => {
    const validated = validateRecipeInput({
      name: 'Herb Tomato Sauce',
      preparationTime: 5,
      cookingTime: 20,
      servings: 2,
      category: 'Dinner',
      ingredients: [
        { name: 'Crushed Tomatoes', quantity: 400, unit: 'g', isMultiUse: false },
        { name: 'Dried Oregano', quantity: 1, unit: 'tsp', isMultiUse: true },
        { name: 'Olive Oil', quantity: 2, unit: 'tbsp' },
      ],
      instructions: ['Simmer tomatoes with oregano and olive oil.'],
    });

    expect(validated.valid).toBe(true);
    expect(validated.data?.ingredients[0].isMultiUse).toBeUndefined();
    expect(validated.data?.ingredients[1].isMultiUse).toBe(true);

    const recipe = makeRecipe({
      servings: 2,
      ingredients: validated.data!.ingredients,
    });

    const inventory = [
      makeBatch({
        id: 'inv_oil',
        productName: 'Olive Oil',
        quantity: 500,
        unit: 'ml',
        storageLocation: 'Pantry / Cupboard',
        isMultiUse: true,
      }),
    ];

    expect(
      isIngredientMultiUse(
        { normalizedName: 'olive oil', isMultiUse: false },
        inventory
      )
    ).toBe(true);
    expect(
      isIngredientMultiUse(
        { normalizedName: 'dried oregano', isMultiUse: true },
        inventory
      )
    ).toBe(true);

    const summary = evaluateRecipeAvailability(recipe, inventory, 2);
    expect(summary.multiUseCount).toBe(2);
    expect(summary.items[0].isMultiUse).toBe(false);
    expect(summary.items[1].isMultiUse).toBe(true);
    expect(summary.items[2].isMultiUse).toBe(true);
  });

  it('rejects non-HTTPS or malformed imageUrl values in validateRecipeInput', () => {
    const baseInput = {
      name: 'Roasted Carrots',
      preparationTime: 10,
      cookingTime: 25,
      servings: 2,
      category: 'Dinner',
      ingredients: [{ name: 'Carrots', quantity: 500, unit: 'g' }],
      instructions: ['Roast until tender.'],
    };

    for (const badUrl of [
      'javascript:alert(1)',
      'data:image/svg+xml,<svg/>',
      'http://example.com/carrots.jpg',
      'not-a-url',
    ]) {
      const res = validateRecipeInput({ ...baseInput, imageUrl: badUrl });
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.toLowerCase().includes('https://'))).toBe(true);
    }

    const ok = validateRecipeInput({
      ...baseInput,
      imageUrl: 'https://images.example.com/roasted-carrots.jpg',
    });
    expect(ok.valid).toBe(true);
    expect(ok.data?.imageUrl).toBe('https://images.example.com/roasted-carrots.jpg');
  });

  it('uses preparationTime + cookingTime as tie-breaker in smart sort to match Home recommendations', () => {
    const milk = makeBatch({ id: 'b_milk', productName: 'Whole Milk', quantity: 5, unit: 'L' });
    const slow = makeRecipe({
      id: 'slow',
      name: 'Apple Pie',
      preparationTime: 30,
      cookingTime: 45,
    });
    const quick = makeRecipe({
      id: 'quick',
      name: 'Zucchini Stir-Fry',
      preparationTime: 15,
      cookingTime: 25,
    });

    const recommendationById = {
      slow: evaluateRecipeRecommendation(slow, [milk], undefined, '2026-12-11'),
      quick: evaluateRecipeRecommendation(quick, [milk], undefined, '2026-12-11'),
    };

    expect(recommendationById.slow.score).toBe(recommendationById.quick.score);

    const sorted = filterAndSortRecipes([slow, quick], {
      sort: 'smart',
      recommendationById,
    });
    expect(sorted.map((r) => r.id)).toEqual(['quick', 'slow']);
  });
});

