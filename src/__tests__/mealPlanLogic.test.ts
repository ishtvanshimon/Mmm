import { describe, expect, it } from 'vitest';
import {
  buildMealPlanSlotId,
  buildWeeklyRecipeSelections,
  evaluateWeeklyMealPlanReadiness,
  formatWeekRangeLabel,
  getMondayOfWeekIso,
  getWeekDates,
  shiftIsoDateDays,
  validateMealPlanSlotInput,
} from '../lib/mealPlanLogic';
import { computeMultiUseChecksFromRecipes, computeShoppingNeedsFromRecipes } from '../lib/shoppingLogic';
import type { InventoryItem } from '../types/inventory';
import type { MealPlanSlot } from '../types/mealPlan';
import type { Recipe } from '../types/recipe';

const makeInventoryItem = (overrides: Partial<InventoryItem>): InventoryItem => ({
  id: 'inv_1',
  householdId: 'hh_1',
  productName: 'Chicken Breast',
  normalizedProductName: 'chicken breast',
  category: 'Meat',
  quantity: 500,
  unit: 'g',
  storageLocation: 'Fridge',
  createdByUid: 'u1',
  updatedByUid: 'u1',
  createdAtMillis: 1000,
  updatedAtMillis: 1000,
  ...overrides,
});

const makeRecipe = (overrides: Partial<Recipe>): Recipe => ({
  id: 'rec_1',
  householdId: 'hh_1',
  name: 'Roast Chicken',
  normalizedName: 'roast chicken',
  preparationTime: 10,
  cookingTime: 30,
  servings: 2,
  category: 'Dinner',
  ingredients: [
    {
      id: 'ing_1',
      name: 'Chicken Breast',
      normalizedName: 'chicken breast',
      quantity: 300,
      unit: 'g',
    },
  ],
  instructions: ['Roast chicken until cooked through.'],
  createdByUid: 'u1',
  updatedByUid: 'u1',
  createdAtMillis: 1000,
  updatedAtMillis: 1000,
  ...overrides,
});

const makeSlot = (overrides: Partial<MealPlanSlot>): MealPlanSlot => ({
  id: 'mp_2026-11-30_mon_dinner',
  householdId: 'hh_1',
  weekStartDate: '2026-11-30',
  dayOfWeek: 'mon',
  mealType: 'dinner',
  mealTitle: 'Roast Chicken',
  recipeId: 'rec_1',
  servings: 2,
  createdByUid: 'u1',
  updatedByUid: 'u1',
  createdAtMillis: 1000,
  updatedAtMillis: 1000,
  ...overrides,
});

describe('Phase 5 — Weekly Meal Planner Logic', () => {
  it('computes Monday week start dates and Monday–Sunday descriptors across month and year boundaries', () => {
    expect(getMondayOfWeekIso('2026-12-02')).toBe('2026-11-30'); // Wednesday -> Monday
    expect(getMondayOfWeekIso('2026-12-06')).toBe('2026-11-30'); // Sunday -> Monday
    expect(getMondayOfWeekIso('2026-11-30')).toBe('2026-11-30'); // Monday -> same Monday

    const days = getWeekDates('2026-11-30');
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ dayOfWeek: 'mon', isoDate: '2026-11-30', displayDate: 'Nov 30' });
    expect(days[6]).toMatchObject({ dayOfWeek: 'sun', isoDate: '2026-12-06', displayDate: 'Dec 6' });

    expect(formatWeekRangeLabel('2026-11-30')).toBe('Nov 30 – Dec 6, 2026');
    expect(formatWeekRangeLabel('2026-12-28')).toBe('Dec 28, 2026 – Jan 3, 2027');
    expect(shiftIsoDateDays('2026-11-30', -7)).toBe('2026-11-23');
    expect(buildMealPlanSlotId('2026-11-30', 'wed', 'lunch')).toBe('mp_2026-11-30_wed_lunch');
  });

  it('validates meal plan slot inputs and rejects non-Monday week starts or invalid servings', () => {
    const valid = validateMealPlanSlotInput({
      weekStartDate: '2026-11-30',
      dayOfWeek: 'tue',
      mealType: 'dinner',
      mealTitle: '  Garlic   Pasta ',
      recipeId: 'rec_123',
      servings: 4,
      notes: '  Extra basil  ',
    });
    expect(valid.valid).toBe(true);
    expect(valid.data).toEqual({
      weekStartDate: '2026-11-30',
      dayOfWeek: 'tue',
      mealType: 'dinner',
      mealTitle: 'Garlic Pasta',
      recipeId: 'rec_123',
      servings: 4,
      notes: 'Extra basil',
    });

    const nonMonday = validateMealPlanSlotInput({
      weekStartDate: '2026-12-01', // Tuesday
      dayOfWeek: 'tue',
      mealType: 'lunch',
      mealTitle: 'Soup',
      servings: 2,
    });
    expect(nonMonday.valid).toBe(false);
    expect(nonMonday.errors[0]).toMatch(/Monday/i);

    const badServings = validateMealPlanSlotInput({
      weekStartDate: '2026-11-30',
      dayOfWeek: 'mon',
      mealType: 'lunch',
      mealTitle: 'Soup',
      servings: 0,
    });
    expect(badServings.valid).toBe(false);
  });

  it('evaluates cumulative FEFO readiness across weekly slots in chronological order', () => {
    const chicken = makeInventoryItem({ id: 'inv_ch', quantity: 500, unit: 'g' });
    const recipe = makeRecipe({ id: 'rec_1', servings: 2 }); // needs 300g chicken for 2 srv

    const mondayLunch = makeSlot({
      id: 'mp_2026-11-30_mon_lunch',
      dayOfWeek: 'mon',
      mealType: 'lunch',
      servings: 2, // uses 300g -> 200g left
    });
    const wednesdayDinner = makeSlot({
      id: 'mp_2026-11-30_wed_dinner',
      dayOfWeek: 'wed',
      mealType: 'dinner',
      servings: 2, // needs 300g, only 200g left -> partial!
    });
    const fridayDinner = makeSlot({
      id: 'mp_2026-11-30_fri_dinner',
      dayOfWeek: 'fri',
      mealType: 'dinner',
      recipeId: undefined,
      mealTitle: 'Dinner Out',
      servings: 2,
    });

    const summary = evaluateWeeklyMealPlanReadiness(
      [wednesdayDinner, fridayDinner, mondayLunch],
      [recipe],
      [chicken]
    );

    expect(summary.totalPlanned).toBe(3);
    expect(summary.readyCount).toBe(1);
    expect(summary.needsShoppingCount).toBe(1);
    expect(summary.customMealCount).toBe(1);
    expect(summary.readinessBySlotId[mondayLunch.id].status).toBe('ready');
    expect(summary.readinessBySlotId[wednesdayDinner.id].status).toBe('partial');
    expect(summary.readinessBySlotId[wednesdayDinner.id].missingIngredientNames).toEqual([
      'Chicken Breast',
    ]);
    expect(summary.readinessBySlotId[fridayDinner.id].status).toBe('custom');
  });

  it('skips cooked slots from cumulative stock consumption and weekly shopping selections', () => {
    const chicken = makeInventoryItem({ id: 'inv_ch', quantity: 350, unit: 'g' });
    const recipe = makeRecipe({ id: 'rec_1', servings: 2 }); // 300g

    const mondayCooked = makeSlot({
      id: 'mp_2026-11-30_mon_lunch',
      dayOfWeek: 'mon',
      mealType: 'lunch',
      servings: 2,
      cookedAtMillis: 5000,
      cookingTransactionId: 'cook_123',
    });
    const thursdayPlanned = makeSlot({
      id: 'mp_2026-11-30_thu_dinner',
      dayOfWeek: 'thu',
      mealType: 'dinner',
      servings: 2,
    });

    const summary = evaluateWeeklyMealPlanReadiness(
      [mondayCooked, thursdayPlanned],
      [recipe],
      [chicken]
    );

    expect(summary.cookedCount).toBe(1);
    expect(summary.readyCount).toBe(1);
    expect(summary.readinessBySlotId[mondayCooked.id].status).toBe('cooked');
    expect(summary.readinessBySlotId[thursdayPlanned.id].status).toBe('ready');

    const selections = buildWeeklyRecipeSelections([mondayCooked, thursdayPlanned], [recipe]);
    expect(selections).toHaveLength(1);
    expect(selections[0].targetServings).toBe(2);
  });

  it('combines repeated recipes in a week when building shopping needs and multi-use reminders', () => {
    const chicken = makeInventoryItem({ id: 'inv_ch', quantity: 200, unit: 'g' });
    const oreganoRecipe = makeRecipe({
      id: 'rec_herbs',
      name: 'Herb Chicken',
      servings: 2,
      ingredients: [
        {
          id: 'ing_1',
          name: 'Chicken Breast',
          normalizedName: 'chicken breast',
          quantity: 300,
          unit: 'g',
        },
        {
          id: 'ing_2',
          name: 'Oregano',
          normalizedName: 'oregano',
          quantity: 1,
          unit: 'tsp',
          isMultiUse: true,
        },
      ],
    });

    const slotA = makeSlot({
      id: 'mp_2026-11-30_mon_dinner',
      dayOfWeek: 'mon',
      mealType: 'dinner',
      recipeId: 'rec_herbs',
      mealTitle: 'Herb Chicken',
      servings: 2,
    });
    const slotB = makeSlot({
      id: 'mp_2026-11-30_thu_dinner',
      dayOfWeek: 'thu',
      mealType: 'dinner',
      recipeId: 'rec_herbs',
      mealTitle: 'Herb Chicken',
      servings: 4,
    });

    const selections = buildWeeklyRecipeSelections([slotA, slotB], [oreganoRecipe]);
    expect(selections).toHaveLength(1);
    expect(selections[0].targetServings).toBe(6); // 2 + 4 servings combined

    // 6 servings = 900g chicken needed - 200g in stock = 700g to buy
    const candidates = computeShoppingNeedsFromRecipes(selections, [chicken], []);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].quantity).toBe(700);
    expect(candidates[0].unit).toBe('g');

    // Oregano should surface as a multi-use check reminder, not auto-added
    const multiUseChecks = computeMultiUseChecksFromRecipes(selections, [chicken], []);
    expect(multiUseChecks).toHaveLength(1);
    expect(multiUseChecks[0].productName).toBe('Oregano');
  });
});
