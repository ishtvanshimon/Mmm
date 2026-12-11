import type { Recipe, RecipeAvailabilitySummary } from './recipe';

export type ExpiringUrgency = 'today' | 'soon_3' | 'soon_7';

export interface ExpiringIngredientMatch {
  ingredientName: string;
  normalizedName: string;
  expirationDate: string;
  daysUntilExpiration: number;
  urgency: ExpiringUrgency;
  coveredByStock: boolean;
}

export type RecommendationTier =
  | 'cook_now_expiring'
  | 'ready_to_cook'
  | 'almost_ready_expiring'
  | 'almost_ready'
  | 'needs_shopping';

export interface RecipeRecommendation {
  recipe: Recipe;
  availability: RecipeAvailabilitySummary;
  score: number;
  tier: RecommendationTier;
  tierLabel: string;
  coverageRatio: number;
  missingOrPartialCount: number;
  expiringMatches: ExpiringIngredientMatch[];
  expiringTodayCount: number;
  expiringSoon3Count: number;
  expiringSoon7Count: number;
  soonestExpirationDays: number | null;
  primaryReason: string;
}
