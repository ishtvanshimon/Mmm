import { describe, expect, it } from 'vitest';
import { filterAndSortRecipes } from '../lib/recipeLogic';
import {
  evaluateRecipeRecommendation,
  formatExpiringMatchSummary,
  getTopDashboardRecommendations,
  rankRecommendedRecipes,
} from '../lib/recommendationLogic';
import type { InventoryItem } from '../types/inventory';
import type { Recipe } from '../types/recipe';

const REF_DATE = '2026-06-10';

function makeBatch(overrides: Partial<InventoryItem>): InventoryItem {
  const name = overrides.productName ?? 'Spinach';
  return {
    id: overrides.id ?? 'inv_1',
    householdId: 'hh_test',
    productName: name,
    normalizedProductName: name.toLowerCase(),
    category: 'Vegetables',
    quantity: 300,
    unit: 'g',
    storageLocation: 'Fridge',
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: 1700000000000,
    updatedAtMillis: 1700000000000,
    ...overrides,
  };
}

function makeRecipe(overrides: Partial<Recipe>): Recipe {
  const name = overrides.name ?? 'Spinach Omelette';
  return {
    id: overrides.id ?? 'rec_1',
    householdId: 'hh_test',
    name,
    normalizedName: name.toLowerCase(),
    preparationTime: 10,
    cookingTime: 10,
    servings: 2,
    category: 'Dinner',
    ingredients: overrides.ingredients ?? [
      { id: 'ing_1', name: 'Spinach', normalizedName: 'spinach', quantity: 100, unit: 'g' },
      { id: 'ing_2', name: 'Eggs', normalizedName: 'eggs', quantity: 4, unit: 'pcs' },
    ],
    instructions: ['Cook together.'],
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: 1700000000000,
    updatedAtMillis: 1700000000000,
    ...overrides,
  };
}

describe('recommendationLogic', () => {
  it('ranks ready recipes using expiring-today stock ahead of non-urgent ready recipes', () => {
    const inventory: InventoryItem[] = [
      makeBatch({ id: 'inv_spinach', productName: 'Spinach', quantity: 200, unit: 'g', expirationDate: '2026-06-10' }),
      makeBatch({ id: 'inv_eggs', productName: 'Eggs', quantity: 10, unit: 'pcs', expirationDate: '2026-06-25' }),
      makeBatch({ id: 'inv_pasta', productName: 'Spaghetti', quantity: 500, unit: 'g', expirationDate: '2027-01-01' }),
    ];

    const expiringRecipe = makeRecipe({
      id: 'rec_spinach',
      name: 'Spinach Omelette',
      ingredients: [
        { id: 'i1', name: 'Spinach', normalizedName: 'spinach', quantity: 100, unit: 'g' },
        { id: 'i2', name: 'Eggs', normalizedName: 'eggs', quantity: 4, unit: 'pcs' },
      ],
    });

    const pantryRecipe = makeRecipe({
      id: 'rec_pasta',
      name: 'Simple Pasta',
      ingredients: [
        { id: 'i3', name: 'Spaghetti', normalizedName: 'spaghetti', quantity: 200, unit: 'g' },
      ],
    });

    const ranked = rankRecommendedRecipes([pantryRecipe, expiringRecipe], inventory, {}, REF_DATE);
    expect(ranked.map((r) => r.recipe.id)).toEqual(['rec_spinach', 'rec_pasta']);
    expect(ranked[0].tier).toBe('cook_now_expiring');
    expect(ranked[0].expiringTodayCount).toBe(1);
    expect(ranked[0].primaryReason).toContain('Spinach (today)');
    expect(ranked[1].tier).toBe('ready_to_cook');
  });

  it('prioritizes sooner expirations: today > 2 days > 6 days', () => {
    const inventory: InventoryItem[] = [
      makeBatch({ id: 'b0', productName: 'Milk', quantity: 1, unit: 'L', expirationDate: '2026-06-10' }),
      makeBatch({ id: 'b2', productName: 'Yogurt', quantity: 500, unit: 'g', expirationDate: '2026-06-12' }),
      makeBatch({ id: 'b6', productName: 'Carrots', quantity: 500, unit: 'g', expirationDate: '2026-06-16' }),
    ];

    const rToday = makeRecipe({
      id: 'r_today',
      name: 'Warm Milk',
      ingredients: [{ id: '1', name: 'Milk', normalizedName: 'milk', quantity: 250, unit: 'ml' }],
    });
    const rSoon3 = makeRecipe({
      id: 'r_soon3',
      name: 'Yogurt Bowl',
      ingredients: [{ id: '2', name: 'Yogurt', normalizedName: 'yogurt', quantity: 200, unit: 'g' }],
    });
    const rSoon7 = makeRecipe({
      id: 'r_soon7',
      name: 'Carrot Soup',
      ingredients: [{ id: '3', name: 'Carrots', normalizedName: 'carrots', quantity: 300, unit: 'g' }],
    });

    const ranked = rankRecommendedRecipes([rSoon7, rSoon3, rToday], inventory, {}, REF_DATE);
    expect(ranked.map((r) => r.recipe.id)).toEqual(['r_today', 'r_soon3', 'r_soon7']);
    expect(ranked[0].soonestExpirationDays).toBe(0);
    expect(ranked[1].soonestExpirationDays).toBe(2);
    expect(ranked[2].soonestExpirationDays).toBe(6);
  });

  it('never rewards already-expired batches as expiration-rescue bonuses', () => {
    const inventory: InventoryItem[] = [
      makeBatch({ id: 'b_expired', productName: 'Spinach', quantity: 200, unit: 'g', expirationDate: '2026-06-08' }),
      makeBatch({ id: 'b_eggs', productName: 'Eggs', quantity: 6, unit: 'pcs' }),
    ];

    const recipe = makeRecipe({ id: 'rec_1', name: 'Spinach Omelette' });
    const rec = evaluateRecipeRecommendation(recipe, inventory, undefined, REF_DATE);

    expect(rec.expiringMatches).toEqual([]);
    expect(rec.soonestExpirationDays).toBeNull();
    expect(rec.tier).toBe('ready_to_cook');
  });

  it('classifies almost-ready recipes using expiring stock and avoids double-counting duplicate ingredient rows', () => {
    const inventory: InventoryItem[] = [
      makeBatch({ id: 'b_spinach', productName: 'Spinach', quantity: 200, unit: 'g', expirationDate: '2026-06-11' }),
      makeBatch({ id: 'b_eggs', productName: 'Eggs', quantity: 6, unit: 'pcs' }),
    ];

    const recipe = makeRecipe({
      id: 'rec_almost',
      name: 'Spinach Feta Bake',
      ingredients: [
        { id: 'i1', name: 'Spinach', normalizedName: 'spinach', quantity: 80, unit: 'g' },
        { id: 'i2', name: 'Spinach', normalizedName: 'spinach', quantity: 40, unit: 'g' },
        { id: 'i3', name: 'Eggs', normalizedName: 'eggs', quantity: 4, unit: 'pcs' },
        { id: 'i4', name: 'Feta', normalizedName: 'feta', quantity: 100, unit: 'g' },
      ],
    });

    const rec = evaluateRecipeRecommendation(recipe, inventory, undefined, REF_DATE);
    expect(rec.tier).toBe('almost_ready_expiring');
    expect(rec.expiringMatches).toHaveLength(1);
    expect(rec.expiringSoon3Count).toBe(1);
    expect(rec.missingOrPartialCount).toBe(1);
    expect(rec.primaryReason).toBe('Uses Spinach (tomorrow) · 1 item short');
  });

  it('formats multi-ingredient expiring match summaries cleanly', () => {
    const summary = formatExpiringMatchSummary(
      [
        {
          ingredientName: 'Spinach',
          normalizedName: 'spinach',
          expirationDate: '2026-06-10',
          daysUntilExpiration: 0,
          urgency: 'today',
          coveredByStock: true,
        },
        {
          ingredientName: 'Milk',
          normalizedName: 'milk',
          expirationDate: '2026-06-11',
          daysUntilExpiration: 1,
          urgency: 'soon_3',
          coveredByStock: true,
        },
        {
          ingredientName: 'Carrots',
          normalizedName: 'carrots',
          expirationDate: '2026-06-15',
          daysUntilExpiration: 5,
          urgency: 'soon_7',
          coveredByStock: true,
        },
      ],
      2
    );

    expect(summary).toBe('Spinach (today), Milk (tomorrow) +1 more');
  });

  it('filters actionable top dashboard recommendations and supports smart sort + expiring filter in filterAndSortRecipes', () => {
    const inventory: InventoryItem[] = [
      makeBatch({ id: 'b1', productName: 'Tomatoes', quantity: 400, unit: 'g', expirationDate: '2026-06-11' }),
      makeBatch({ id: 'b2', productName: 'Rice', quantity: 500, unit: 'g' }),
    ];

    const rTomato = makeRecipe({
      id: 'r_z_tomato',
      name: 'Zesty Tomato Rice',
      ingredients: [
        { id: '1', name: 'Tomatoes', normalizedName: 'tomatoes', quantity: 200, unit: 'g' },
        { id: '2', name: 'Rice', normalizedName: 'rice', quantity: 200, unit: 'g' },
      ],
    });
    const rPlain = makeRecipe({
      id: 'r_a_rice',
      name: 'Apple Rice Pudding',
      ingredients: [
        { id: '3', name: 'Rice', normalizedName: 'rice', quantity: 150, unit: 'g' },
        { id: '4', name: 'Apples', normalizedName: 'apples', quantity: 2, unit: 'pcs' },
        { id: '5', name: 'Cream', normalizedName: 'cream', quantity: 200, unit: 'ml' },
        { id: '6', name: 'Sugar', normalizedName: 'sugar', quantity: 50, unit: 'g' },
      ],
    });

    const ranked = rankRecommendedRecipes([rPlain, rTomato], inventory, {}, REF_DATE);
    const top = getTopDashboardRecommendations(ranked, 3);
    // Only rTomato is actionable (ready/expiring/coverage >= 0.5); rPlain has 25% coverage and no expiring match
    expect(top.map((t) => t.recipe.id)).toEqual(['r_z_tomato']);

    const recById = Object.fromEntries(ranked.map((r) => [r.recipe.id, r]));
    const availById = Object.fromEntries(ranked.map((r) => [r.recipe.id, r.availability]));

    const smartSorted = filterAndSortRecipes([rPlain, rTomato], {
      sort: 'smart',
      availabilityById: availById,
      recommendationById: recById,
    });
    expect(smartSorted.map((r) => r.id)).toEqual(['r_z_tomato', 'r_a_rice']);

    const expiringOnly = filterAndSortRecipes([rPlain, rTomato], {
      readiness: 'expiring',
      sort: 'smart',
      availabilityById: availById,
      recommendationById: recById,
    });
    expect(expiringOnly.map((r) => r.id)).toEqual(['r_z_tomato']);
  });
});
