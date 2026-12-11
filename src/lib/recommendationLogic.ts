import { getExpirationStatus, getLocalIsoDate } from './inventoryLogic';
import { evaluateRecipeAvailability } from './recipeLogic';
import type { InventoryItem } from '../types/inventory';
import type { Recipe, RecipeAvailabilitySummary } from '../types/recipe';
import type {
  ExpiringIngredientMatch,
  ExpiringUrgency,
  RecipeRecommendation,
  RecommendationTier,
} from '../types/recommendation';

function formatDaysTag(daysUntilExpiration: number): string {
  if (daysUntilExpiration === 0) return 'today';
  if (daysUntilExpiration === 1) return 'tomorrow';
  return `in ${daysUntilExpiration}d`;
}

export function formatExpiringMatchSummary(
  matches: ExpiringIngredientMatch[],
  maxNames: number = 2
): string {
  if (matches.length === 0) return '';
  const shown = matches
    .slice(0, maxNames)
    .map((m) => `${m.ingredientName} (${formatDaysTag(m.daysUntilExpiration)})`);
  const extra = matches.length - shown.length;
  if (extra > 0) {
    return `${shown.join(', ')} +${extra} more`;
  }
  return shown.join(', ');
}

function getTierLabel(tier: RecommendationTier): string {
  switch (tier) {
    case 'cook_now_expiring':
      return 'Cook soon · uses expiring stock';
    case 'ready_to_cook':
      return 'Ready with current stock';
    case 'almost_ready_expiring':
      return 'Almost ready · uses expiring stock';
    case 'almost_ready':
      return 'Almost ready';
    case 'needs_shopping':
    default:
      return 'Needs shopping';
  }
}

export function evaluateRecipeRecommendation(
  recipe: Recipe,
  inventory: InventoryItem[],
  availability?: RecipeAvailabilitySummary,
  referenceIsoDate: string = getLocalIsoDate()
): RecipeRecommendation {
  const resolvedAvailability =
    availability ?? evaluateRecipeAvailability(recipe, inventory, recipe.servings);

  // Index active non-expired in-stock batches expiring within 0..7 days by normalized product name
  const soonestSafeBatchByName = new Map<
    string,
    { expirationDate: string; daysUntilExpiration: number; urgency: ExpiringUrgency }
  >();

  for (const batch of inventory) {
    if (batch.quantity <= 0 || !batch.expirationDate) continue;
    const { status, daysUntilExpiration } = getExpirationStatus(
      batch.expirationDate,
      referenceIsoDate
    );
    if (
      daysUntilExpiration === null ||
      daysUntilExpiration < 0 ||
      daysUntilExpiration > 7 ||
      (status !== 'today' && status !== 'soon_3' && status !== 'soon_7')
    ) {
      continue;
    }

    const existing = soonestSafeBatchByName.get(batch.normalizedProductName);
    if (!existing || daysUntilExpiration < existing.daysUntilExpiration) {
      soonestSafeBatchByName.set(batch.normalizedProductName, {
        expirationDate: batch.expirationDate,
        daysUntilExpiration,
        urgency: status,
      });
    }
  }

  // Deduplicate by normalized ingredient name so repeated rows of the same ingredient don't double-count
  const expiringMap = new Map<string, ExpiringIngredientMatch>();

  for (const item of resolvedAvailability.items) {
    const key = item.ingredient.normalizedName;
    const coveredByStock = item.status === 'available' || item.status === 'partial';

    // Prefer the earliest expiring safe batch actually planned for FEFO deduction, else fallback to stock map
    let bestMatch: {
      expirationDate: string;
      daysUntilExpiration: number;
      urgency: ExpiringUrgency;
    } | null = null;

    for (const plan of item.plannedDeductions) {
      if (!plan.expirationDate) continue;
      const { status, daysUntilExpiration } = getExpirationStatus(
        plan.expirationDate,
        referenceIsoDate
      );
      if (
        daysUntilExpiration !== null &&
        daysUntilExpiration >= 0 &&
        daysUntilExpiration <= 7 &&
        (status === 'today' || status === 'soon_3' || status === 'soon_7')
      ) {
        if (!bestMatch || daysUntilExpiration < bestMatch.daysUntilExpiration) {
          bestMatch = {
            expirationDate: plan.expirationDate,
            daysUntilExpiration,
            urgency: status,
          };
        }
      }
    }

    if (!bestMatch) {
      bestMatch = soonestSafeBatchByName.get(key) ?? null;
    }

    if (bestMatch) {
      const prev = expiringMap.get(key);
      if (!prev || bestMatch.daysUntilExpiration < prev.daysUntilExpiration) {
        expiringMap.set(key, {
          ingredientName: item.ingredient.name,
          normalizedName: key,
          expirationDate: bestMatch.expirationDate,
          daysUntilExpiration: bestMatch.daysUntilExpiration,
          urgency: bestMatch.urgency,
          coveredByStock: prev ? prev.coveredByStock || coveredByStock : coveredByStock,
        });
      }
    }
  }

  const expiringMatches = Array.from(expiringMap.values()).sort((a, b) => {
    if (a.daysUntilExpiration !== b.daysUntilExpiration) {
      return a.daysUntilExpiration - b.daysUntilExpiration;
    }
    return a.normalizedName.localeCompare(b.normalizedName);
  });

  const expiringTodayCount = expiringMatches.filter((m) => m.urgency === 'today').length;
  const expiringSoon3Count = expiringMatches.filter((m) => m.urgency === 'soon_3').length;
  const expiringSoon7Count = expiringMatches.filter((m) => m.urgency === 'soon_7').length;
  const soonestExpirationDays =
    expiringMatches.length > 0 ? expiringMatches[0].daysUntilExpiration : null;

  const totalIngredients = resolvedAvailability.totalIngredients;
  const coverageRatio =
    totalIngredients > 0 ? resolvedAvailability.availableCount / totalIngredients : 0;
  const missingOrPartialCount = Math.max(0, totalIngredients - resolvedAvailability.availableCount);
  const hasExpiring = expiringMatches.length > 0;
  const isAlmostReady =
    !resolvedAvailability.readyToCook && missingOrPartialCount <= 2 && coverageRatio >= 0.5;

  let tier: RecommendationTier;
  if (resolvedAvailability.readyToCook && hasExpiring) {
    tier = 'cook_now_expiring';
  } else if (resolvedAvailability.readyToCook) {
    tier = 'ready_to_cook';
  } else if (isAlmostReady && hasExpiring) {
    tier = 'almost_ready_expiring';
  } else if (isAlmostReady) {
    tier = 'almost_ready';
  } else {
    tier = 'needs_shopping';
  }

  const readinessBase = resolvedAvailability.readyToCook ? 100 : Math.round(coverageRatio * 60);
  const expirationBonus =
    expiringTodayCount * 45 + expiringSoon3Count * 28 + expiringSoon7Count * 14;
  const missingPenalty = missingOrPartialCount * 5;
  const quickMealBonus = recipe.preparationTime + recipe.cookingTime <= 30 ? 3 : 0;
  const score = Math.max(0, readinessBase + expirationBonus - missingPenalty + quickMealBonus);

  const expiringSummary = formatExpiringMatchSummary(expiringMatches, 2);
  let primaryReason: string;
  if (resolvedAvailability.readyToCook && hasExpiring) {
    primaryReason = `Uses ${expiringSummary} · Ready to cook`;
  } else if (resolvedAvailability.readyToCook) {
    primaryReason = `All ${totalIngredients} ${
      totalIngredients === 1 ? 'ingredient' : 'ingredients'
    } in stock`;
  } else if (hasExpiring) {
    primaryReason = `Uses ${expiringSummary} · ${missingOrPartialCount} ${
      missingOrPartialCount === 1 ? 'item' : 'items'
    } short`;
  } else {
    primaryReason = `${resolvedAvailability.availableCount} of ${totalIngredients} ingredients ready`;
  }

  return {
    recipe,
    availability: resolvedAvailability,
    score,
    tier,
    tierLabel: getTierLabel(tier),
    coverageRatio,
    missingOrPartialCount,
    expiringMatches,
    expiringTodayCount,
    expiringSoon3Count,
    expiringSoon7Count,
    soonestExpirationDays,
    primaryReason,
  };
}

export function compareRecommendations(
  a: RecipeRecommendation,
  b: RecipeRecommendation
): number {
  if (a.score !== b.score) {
    return b.score - a.score;
  }

  const aSoon = a.soonestExpirationDays ?? 999;
  const bSoon = b.soonestExpirationDays ?? 999;
  if (aSoon !== bSoon) {
    return aSoon - bSoon;
  }

  if (a.missingOrPartialCount !== b.missingOrPartialCount) {
    return a.missingOrPartialCount - b.missingOrPartialCount;
  }

  const aTime = a.recipe.preparationTime + a.recipe.cookingTime;
  const bTime = b.recipe.preparationTime + b.recipe.cookingTime;
  if (aTime !== bTime) {
    return aTime - bTime;
  }

  return a.recipe.normalizedName.localeCompare(b.recipe.normalizedName);
}

export function rankRecommendedRecipes(
  recipes: Recipe[],
  inventory: InventoryItem[],
  availabilityById: Record<string, RecipeAvailabilitySummary> = {},
  referenceIsoDate: string = getLocalIsoDate()
): RecipeRecommendation[] {
  return recipes
    .map((recipe) =>
      evaluateRecipeRecommendation(
        recipe,
        inventory,
        availabilityById[recipe.id],
        referenceIsoDate
      )
    )
    .sort(compareRecommendations);
}

export function getTopDashboardRecommendations(
  recommendations: RecipeRecommendation[],
  limit: number = 3
): RecipeRecommendation[] {
  if (limit <= 0 || recommendations.length === 0) return [];
  const actionable = recommendations.filter(
    (rec) =>
      rec.availability.readyToCook ||
      rec.expiringMatches.length > 0 ||
      rec.coverageRatio >= 0.5
  );
  if (actionable.length > 0) {
    return actionable.slice(0, limit);
  }
  return recommendations.slice(0, limit);
}
