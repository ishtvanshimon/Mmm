import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { evaluateRecipeAvailability } from '../lib/recipeLogic';
import { rankRecommendedRecipes } from '../lib/recommendationLogic';
import {
  addRecipe as addRecipeService,
  confirmRecipeCooking as confirmRecipeCookingService,
  deleteRecipe as deleteRecipeService,
  duplicateRecipe as duplicateRecipeService,
  subscribeToCookingTransactions,
  subscribeToRecipes,
  updateRecipe as updateRecipeService,
} from '../services/recipeService';
import type {
  CookingTransaction,
  Recipe,
  RecipeAvailabilitySummary,
  RecipeFormInput,
} from '../types/recipe';
import type { RecipeRecommendation } from '../types/recommendation';
import { useHousehold } from './HouseholdContext';
import { useInventory } from './InventoryContext';

interface RecipeContextValue {
  recipes: Recipe[];
  cookingTransactions: CookingTransaction[];
  loading: boolean;
  availabilityById: Record<string, RecipeAvailabilitySummary>;
  recommendations: RecipeRecommendation[];
  recommendationById: Record<string, RecipeRecommendation>;
  createRecipe: (input: RecipeFormInput) => Promise<string>;
  editRecipe: (recipeId: string, input: RecipeFormInput) => Promise<void>;
  copyRecipe: (source: Recipe) => Promise<string>;
  removeRecipe: (recipeId: string) => Promise<void>;
  cookRecipe: (params: {
    recipe: Pick<Recipe, 'id' | 'name'>;
    servingsCooked: number;
    idempotencyKey: string;
    plannedBatchDeductions: {
      itemId: string;
      productName: string;
      unit: string;
      totalDeducted: number;
    }[];
  }) => Promise<{ alreadyExecuted: boolean; transaction: CookingTransaction }>;
}

const RecipeContext = createContext<RecipeContextValue | null>(null);

export const RecipeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, household, isTransitioningHousehold } = useHousehold();
  const { items: inventoryItems } = useInventory();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [cookingTransactions, setCookingTransactions] = useState<CookingTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user || !household?.id) {
      setRecipes([]);
      setCookingTransactions([]);
      setLoading(false);
      return;
    }

    if (isTransitioningHousehold) {
      return;
    }

    setLoading(true);
    const unsubRecipes = subscribeToRecipes(household.id, (nextRecipes) => {
      setRecipes(nextRecipes);
      setLoading(false);
    });
    const unsubTx = subscribeToCookingTransactions(household.id, (nextTx) => {
      setCookingTransactions(nextTx);
    });

    return () => {
      unsubRecipes();
      unsubTx();
    };
  }, [user, household?.id, isTransitioningHousehold]);

  const availabilityById = useMemo(() => {
    const map: Record<string, RecipeAvailabilitySummary> = {};
    for (const recipe of recipes) {
      map[recipe.id] = evaluateRecipeAvailability(recipe, inventoryItems, recipe.servings);
    }
    return map;
  }, [recipes, inventoryItems]);

  const recommendations = useMemo(
    () => rankRecommendedRecipes(recipes, inventoryItems, availabilityById),
    [recipes, inventoryItems, availabilityById]
  );

  const recommendationById = useMemo(() => {
    const map: Record<string, RecipeRecommendation> = {};
    for (const rec of recommendations) {
      map[rec.recipe.id] = rec;
    }
    return map;
  }, [recommendations]);

  const createRecipe = useCallback(
    async (input: RecipeFormInput) => {
      if (!user || !household) {
        throw new Error('Join or create a household before adding recipes.');
      }
      return addRecipeService({
        householdId: household.id,
        uid: user.uid,
        input,
      });
    },
    [user, household]
  );

  const editRecipe = useCallback(
    async (recipeId: string, input: RecipeFormInput) => {
      if (!user || !household) {
        throw new Error('Join or create a household before editing recipes.');
      }
      await updateRecipeService({
        householdId: household.id,
        recipeId,
        uid: user.uid,
        input,
      });
    },
    [user, household]
  );

  const copyRecipe = useCallback(
    async (source: Recipe) => {
      if (!user || !household) {
        throw new Error('Join or create a household before duplicating recipes.');
      }
      return duplicateRecipeService({
        householdId: household.id,
        uid: user.uid,
        source,
      });
    },
    [user, household]
  );

  const removeRecipe = useCallback(
    async (recipeId: string) => {
      if (!household) {
        throw new Error('No active household.');
      }
      await deleteRecipeService({
        householdId: household.id,
        recipeId,
      });
    },
    [household]
  );

  const cookRecipe = useCallback(
    async (params: {
      recipe: Pick<Recipe, 'id' | 'name'>;
      servingsCooked: number;
      idempotencyKey: string;
      plannedBatchDeductions: {
        itemId: string;
        productName: string;
        unit: string;
        totalDeducted: number;
      }[];
    }) => {
      if (!user || !household) {
        throw new Error('Join or create a household before cooking recipes.');
      }
      return confirmRecipeCookingService({
        householdId: household.id,
        uid: user.uid,
        ...params,
      });
    },
    [user, household]
  );

  const value: RecipeContextValue = {
    recipes,
    cookingTransactions,
    loading,
    availabilityById,
    recommendations,
    recommendationById,
    createRecipe,
    editRecipe,
    copyRecipe,
    removeRecipe,
    cookRecipe,
  };

  return <RecipeContext.Provider value={value}>{children}</RecipeContext.Provider>;
};

export function useRecipes(): RecipeContextValue {
  const ctx = useContext(RecipeContext);
  if (!ctx) {
    throw new Error('useRecipes must be used within RecipeProvider.');
  }
  return ctx;
}
