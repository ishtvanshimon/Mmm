import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BookOpen,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Eye,
  History,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CookRecipeModal } from '../components/CookRecipeModal';
import { GenerateShoppingModal } from '../components/GenerateShoppingModal';
import { MouseMascot } from '../components/MouseMascot';
import { MultiUseCheckModal } from '../components/MultiUseCheckModal';
import { RecipeFormModal } from '../components/RecipeFormModal';
import { useHousehold } from '../context/HouseholdContext';
import { useRecipes } from '../context/RecipeContext';
import { filterAndSortRecipes } from '../lib/recipeLogic';
import { formatExpiringMatchSummary } from '../lib/recommendationLogic';
import {
  RECIPE_CATEGORIES,
  type Recipe,
  type RecipeAvailabilitySummary,
  type RecipeFormInput,
  type RecipeReadinessFilter,
  type RecipeSortMode,
} from '../types/recipe';
import { RecipeDetailView } from './RecipeDetailView';

interface RecipesViewProps {
  openAddOnMount?: boolean;
  initialRecipeId?: string | null;
  initialSortMode?: RecipeSortMode;
  initialReadinessFilter?: RecipeReadinessFilter;
  onConsumeIntent?: () => void;
}

const READINESS_TABS: { id: RecipeReadinessFilter; label: string }[] = [
  { id: 'all', label: 'All Recipes' },
  { id: 'expiring', label: 'Uses Expiring' },
  { id: 'ready', label: 'Ready to Cook' },
  { id: 'missing', label: 'Missing Ingredients' },
];

const RecipeCardThumbnail: React.FC<{ imageUrl?: string; name: string; category: string }> = ({
  imageUrl,
  name,
  category,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (imageUrl && !failed) {
    return (
      <div className="aspect-[16/9] w-full overflow-hidden rounded-t-2xl bg-[#F5F0E6]">
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="h-12 w-full rounded-t-2xl bg-gradient-to-r from-[#173D30]/8 via-[#A5B6A1]/18 to-[#C6A46A]/14 px-4 flex items-center gap-2 text-[#173D30]/75">
      <UtensilsCrossed className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="text-[11px] font-semibold uppercase tracking-wider truncate">
        {category}
      </span>
    </div>
  );
};

export const RecipesView: React.FC<RecipesViewProps> = ({
  openAddOnMount = false,
  initialRecipeId = null,
  initialSortMode,
  initialReadinessFilter,
  onConsumeIntent,
}) => {
  const { isOnline } = useHousehold();
  const {
    recipes,
    cookingTransactions,
    loading,
    availabilityById,
    recommendationById,
    createRecipe,
    editRecipe,
    copyRecipe,
    removeRecipe,
    cookRecipe,
  } = useRecipes();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [readinessFilter, setReadinessFilter] = useState<RecipeReadinessFilter>(
    initialReadinessFilter ?? 'all'
  );
  const [sortMode, setSortMode] = useState<RecipeSortMode>(initialSortMode ?? 'smart');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(initialRecipeId);

  const [formOpen, setFormOpen] = useState(openAddOnMount);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null);
  const [cookTarget, setCookTarget] = useState<{
    recipe: Recipe;
    availability: RecipeAvailabilitySummary;
  } | null>(null);
  const [shoppingSelection, setShoppingSelection] = useState<
    { recipeId: string; servings: number }[] | null
  >(null);
  const [multiUseSelection, setMultiUseSelection] = useState<
    { recipeId: string; servings: number }[] | null
  >(null);

  const [busyRecipeId, setBusyRecipeId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (openAddOnMount || initialRecipeId || initialSortMode || initialReadinessFilter) {
      if (initialSortMode) {
        setSortMode(initialSortMode);
      }
      if (initialReadinessFilter) {
        setReadinessFilter(initialReadinessFilter);
      }
      if (openAddOnMount) {
        setEditingRecipe(null);
        setSelectedRecipeId(null);
        setFormOpen(true);
      } else if (initialRecipeId) {
        setFormOpen(false);
        setSelectedRecipeId(initialRecipeId);
      }
      onConsumeIntent?.();
    }
  }, [openAddOnMount, initialRecipeId, initialSortMode, initialReadinessFilter, onConsumeIntent]);

  const selectedRecipe = useMemo(
    () => (selectedRecipeId ? recipes.find((r) => r.id === selectedRecipeId) ?? null : null),
    [recipes, selectedRecipeId]
  );

  useEffect(() => {
    if (selectedRecipeId && !loading && !selectedRecipe) {
      setSelectedRecipeId(null);
    }
  }, [selectedRecipeId, loading, selectedRecipe]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(RECIPE_CATEGORIES);
    for (const r of recipes) {
      if (r.category) set.add(r.category);
    }
    return ['All', ...Array.from(set)];
  }, [recipes]);

  const filteredRecipes = useMemo(
    () =>
      filterAndSortRecipes(recipes, {
        search,
        category: categoryFilter,
        readiness: readinessFilter,
        sort: sortMode,
        availabilityById,
        recommendationById,
      }),
    [recipes, search, categoryFilter, readinessFilter, sortMode, availabilityById, recommendationById]
  );

  const readyCount = useMemo(
    () => recipes.filter((r) => availabilityById[r.id]?.readyToCook).length,
    [recipes, availabilityById]
  );

  const expiringMatchCount = useMemo(
    () => recipes.filter((r) => (recommendationById[r.id]?.expiringMatches.length ?? 0) > 0).length,
    [recipes, recommendationById]
  );

  const handleOpenAdd = () => {
    setEditingRecipe(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (recipe: Recipe) => {
    setEditingRecipe(recipe);
    setFormOpen(true);
  };

  const handleFormSubmit = async (input: RecipeFormInput, editingId?: string) => {
    setFeedback(null);
    if (editingId) {
      await editRecipe(editingId, input);
      setFeedback({ type: 'success', message: `Updated "${input.name.trim()}".` });
    } else {
      const createdId = await createRecipe(input);
      setFeedback({ type: 'success', message: `Saved "${input.name.trim()}" to recipes.` });
      setSelectedRecipeId(createdId);
    }
  };

  const handleDuplicate = async (recipe: Recipe) => {
    setBusyRecipeId(recipe.id);
    setFeedback(null);
    try {
      const newId = await copyRecipe(recipe);
      setFeedback({ type: 'success', message: `Duplicated "${recipe.name}".` });
      setSelectedRecipeId(newId);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not duplicate recipe.',
      });
    } finally {
      setBusyRecipeId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await removeRecipe(deleteTarget.id);
      if (selectedRecipeId === deleteTarget.id) {
        setSelectedRecipeId(null);
      }
      setFeedback({ type: 'success', message: `Deleted "${deleteTarget.name}".` });
      setDeleteTarget(null);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not delete recipe.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmCook = async (params: {
    idempotencyKey: string;
    plannedBatchDeductions: {
      itemId: string;
      productName: string;
      unit: string;
      totalDeducted: number;
    }[];
  }) => {
    if (!cookTarget) return;
    setFeedback(null);
    const result = await cookRecipe({
      recipe: { id: cookTarget.recipe.id, name: cookTarget.recipe.name },
      servingsCooked: cookTarget.availability.targetServings,
      idempotencyKey: params.idempotencyKey,
      plannedBatchDeductions: params.plannedBatchDeductions,
    });

    const count = result.transaction.deductions.length;
    setFeedback({
      type: 'success',
      message: result.alreadyExecuted
        ? `Cooking session for "${cookTarget.recipe.name}" was already recorded.`
        : count > 0
        ? `Cooked "${cookTarget.recipe.name}" (${result.transaction.servingsCooked} servings) and deducted ${count} inventory ${
            count === 1 ? 'batch' : 'batches'
          }.`
        : `Recorded cooking session for "${cookTarget.recipe.name}".`,
    });
  };

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('All');
    setReadinessFilter('all');
  };

  const hasActiveFilters =
    Boolean(search.trim()) || categoryFilter !== 'All' || readinessFilter !== 'all';

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'bg-[#C47C62]/12 border-[#C47C62]/30 text-[#102B23]'
              : 'bg-[#A5B6A1]/22 border-[#173D30]/20 text-[#102B23]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-[#C47C62] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[#173D30]/8"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {selectedRecipe ? (
        <RecipeDetailView
          recipe={selectedRecipe}
          onBack={() => setSelectedRecipeId(null)}
          onEdit={handleOpenEdit}
          onDuplicate={handleDuplicate}
          onDelete={setDeleteTarget}
          onOpenCook={(recipe, availability) => setCookTarget({ recipe, availability })}
          onAddMissingToShopping={(recipe, targetServings) =>
            setShoppingSelection([{ recipeId: recipe.id, servings: targetServings }])
          }
          onCheckMultiUse={(recipe, targetServings) =>
            setMultiUseSelection([{ recipeId: recipe.id, servings: targetServings }])
          }
          isOnline={isOnline}
          busy={busyRecipeId === selectedRecipe.id}
        />
      ) : (
        <>
          {/* Header */}
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#102B23]">
                Household Recipes
              </h1>
              <p className="mt-0.5 text-sm text-[#102B23]/70 tabular-nums">
                {recipes.length} {recipes.length === 1 ? 'recipe' : 'recipes'}
                <span aria-hidden="true"> · </span>
                <span>{readyCount} ready to cook from current stock</span>
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAdd}
              disabled={!isOnline}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Recipe
            </button>
          </header>

          {/* Search & Filters */}
          <section
            aria-label="Recipe search and filters"
            className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-4 sm:p-5 shadow-xs space-y-3.5"
          >
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[#102B23]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search recipes"
                  placeholder="Search recipes, ingredients, or tags..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] pl-10 pr-9 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/45 focus:border-[#173D30] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear recipe search"
                    className="min-h-[36px] min-w-[36px] absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#102B23]/55 hover:bg-[#173D30]/8"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  aria-label="Filter recipes by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="min-h-[44px] flex-1 sm:flex-none rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm font-medium text-[#102B23] focus:border-[#173D30] focus:outline-none"
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'All' ? 'All Categories' : cat}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    setSortMode((prev) => (prev === 'smart' ? 'name_asc' : 'smart'))
                  }
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowUpDown className="w-4 h-4" />
                  <span>{sortMode === 'smart' ? 'Sort: Smart' : 'Sort: A–Z'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {READINESS_TABS.map(({ id, label }) => {
                const active = readinessFilter === id;
                const displayLabel =
                  id === 'expiring' && expiringMatchCount > 0
                    ? `${label} (${expiringMatchCount})`
                    : label;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setReadinessFilter(id)}
                    className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'bg-[#173D30] text-[#FFFDF7]'
                        : 'bg-[#F5F0E6] text-[#102B23]/75 hover:text-[#102B23]'
                    }`}
                  >
                    {displayLabel}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Recipes Grid */}
          {loading ? (
            <div className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center">
              <p className="text-sm text-[#102B23]/70">Loading household recipes...</p>
            </div>
          ) : recipes.length === 0 ? (
            <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center max-w-xl mx-auto">
              <div className="mx-auto w-24 h-24">
                <MouseMascot variant="empty" className="w-full h-full" />
              </div>
              <h2 className="mt-3 font-serif text-xl font-semibold text-[#102B23]">
                Start your shared household cookbook
              </h2>
              <p className="mt-1.5 text-sm text-[#102B23]/70 leading-relaxed">
                Save your favorite everyday meals with ingredients, prep times, and step-by-step
                instructions. MMM will check ingredient availability against your live kitchen stock
                and scale servings automatically.
              </p>
              <button
                type="button"
                onClick={handleOpenAdd}
                disabled={!isOnline}
                className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add First Recipe
              </button>
            </section>
          ) : filteredRecipes.length === 0 ? (
            <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center">
              <h2 className="font-serif text-lg font-semibold text-[#102B23]">
                No matching recipes
              </h2>
              <p className="mt-1 text-sm text-[#102B23]/70">
                Try adjusting your search or clearing active category and readiness filters.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#173D30]/20 px-4 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
                >
                  Reset Filters
                </button>
              )}
            </section>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRecipes.map((recipe) => {
                const summary = availabilityById[recipe.id];
                const rec = recommendationById[recipe.id];
                const totalTime = recipe.preparationTime + recipe.cookingTime;
                const isBusy = busyRecipeId === recipe.id;
                const expiringSummary =
                  rec && rec.expiringMatches.length > 0
                    ? formatExpiringMatchSummary(rec.expiringMatches, 2)
                    : '';

                return (
                  <li
                    key={recipe.id}
                    className="rounded-2xl bg-[#FFFDF7] border border-[#173D30]/12 shadow-xs flex flex-col justify-between overflow-hidden"
                  >
                    <div>
                      <RecipeCardThumbnail
                        imageUrl={recipe.imageUrl}
                        name={recipe.name}
                        category={recipe.category}
                      />
                      <div className="p-4 sm:p-5 space-y-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedRecipeId(recipe.id)}
                          className="text-left w-full group"
                        >
                          <h2 className="font-serif text-lg font-semibold text-[#102B23] group-hover:text-[#173D30] group-hover:underline">
                            {recipe.name}
                          </h2>
                          <p className="mt-0.5 text-xs text-[#102B23]/65 tabular-nums">
                            <span>{recipe.category}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{totalTime} min total</span>
                            <span aria-hidden="true"> · </span>
                            <span>
                              {recipe.servings} {recipe.servings === 1 ? 'serving' : 'servings'}
                            </span>
                          </p>
                        </button>

                        {recipe.description && (
                          <p className="text-xs text-[#102B23]/70 line-clamp-2 leading-relaxed">
                            {recipe.description}
                          </p>
                        )}

                        {summary && (
                          <div
                            className={`flex items-center gap-1.5 text-xs font-medium tabular-nums ${
                              summary.readyToCook ? 'text-[#173D30]' : 'text-[#9E7835]'
                            }`}
                          >
                            {summary.readyToCook ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  All {summary.totalIngredients}{' '}
                                  {summary.totalIngredients === 1 ? 'ingredient' : 'ingredients'}{' '}
                                  in stock
                                </span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {summary.availableCount} of {summary.totalIngredients} ready
                                  {summary.partialCount > 0 ? ` · ${summary.partialCount} partial` : ''}
                                  {summary.missingCount > 0 ? ` · ${summary.missingCount} missing` : ''}
                                  {summary.incompatibleCount > 0
                                    ? ` · ${summary.incompatibleCount} unit mismatch`
                                    : ''}
                                </span>
                              </>
                            )}
                          </div>
                        )}

                        {expiringSummary && rec && (
                          <div
                            className={`flex items-start gap-1.5 text-xs font-medium ${
                              rec.expiringTodayCount > 0 ? 'text-[#C47C62]' : 'text-[#9E7835]'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>Uses expiring: {expiringSummary}</span>
                          </div>
                        )}

                        {summary && summary.multiUseCount > 0 && (
                          <p className="text-[11px] font-medium text-[#9E7835] tabular-nums">
                            Reminder: {summary.multiUseCount} multiple-use{' '}
                            {summary.multiUseCount === 1 ? 'ingredient' : 'ingredients'} to check
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-[#173D30]/10 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedRecipeId(recipe.id)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] px-3 py-1.5 text-xs font-semibold text-[#173D30] hover:bg-[#A5B6A1]/25 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                        {summary && (
                          <button
                            type="button"
                            onClick={() => setCookTarget({ recipe, availability: summary })}
                            disabled={!isOnline || isBusy}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#173D30] px-3 py-1.5 text-xs font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-45 transition-colors"
                          >
                            <ChefHat className="w-3.5 h-3.5" />
                            Cook
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(recipe)}
                          disabled={!isOnline || isBusy}
                          aria-label={`Edit ${recipe.name}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#173D30] hover:bg-[#173D30]/8 disabled:opacity-45 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(recipe)}
                          disabled={!isOnline || isBusy}
                          aria-label={`Duplicate ${recipe.name}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#173D30] hover:bg-[#173D30]/8 disabled:opacity-45 transition-colors"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(recipe)}
                          disabled={!isOnline || isBusy}
                          aria-label={`Delete ${recipe.name}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#C47C62] hover:bg-[#C47C62]/12 disabled:opacity-45 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Recent Cooking Sessions Log */}
          {cookingTransactions.length > 0 && (
            <section
              aria-labelledby="recent-cooking-heading"
              className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-3"
            >
              <div className="flex items-center gap-2 text-[#173D30]">
                <History className="w-4 h-4 shrink-0" aria-hidden="true" />
                <h2
                  id="recent-cooking-heading"
                  className="font-serif text-base font-semibold text-[#102B23]"
                >
                  Recent Cooking Activity
                </h2>
              </div>
              <ul className="divide-y divide-[#173D30]/10 border-t border-[#173D30]/10">
                {cookingTransactions.slice(0, 5).map((tx) => (
                  <li
                    key={tx.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                  >
                    <div className="flex items-center gap-2 text-[#102B23]">
                      <BookOpen className="w-3.5 h-3.5 text-[#173D30]/70 shrink-0" aria-hidden="true" />
                      <span className="font-semibold">{tx.recipeName}</span>
                      <span className="text-[#102B23]/65 tabular-nums">
                        · {tx.servingsCooked} {tx.servingsCooked === 1 ? 'serving' : 'servings'}
                      </span>
                    </div>
                    <span className="text-[#102B23]/60 tabular-nums">
                      {tx.deductions.length}{' '}
                      {tx.deductions.length === 1 ? 'batch deducted' : 'batches deducted'}
                      <span aria-hidden="true"> · </span>
                      {new Date(tx.createdAtMillis).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <RecipeFormModal
        open={formOpen}
        editingRecipe={editingRecipe}
        onClose={() => {
          setFormOpen(false);
          setEditingRecipe(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <CookRecipeModal
        open={Boolean(cookTarget)}
        recipe={cookTarget?.recipe ?? null}
        availability={cookTarget?.availability ?? null}
        onClose={() => setCookTarget(null)}
        onConfirm={handleConfirmCook}
      />

      <GenerateShoppingModal
        open={Boolean(shoppingSelection)}
        initialRecipeSelections={shoppingSelection ?? undefined}
        onClose={() => setShoppingSelection(null)}
        onSuccess={(res) => {
          const addedTotal = res.createdCount + res.updatedCount;
          const deletedCount = res.deletedCount ?? 0;
          const parts: string[] = [];
          if (addedTotal > 0) {
            parts.push(`${res.createdCount} new, ${res.updatedCount} combined`);
          }
          if (deletedCount > 0) {
            parts.push(`${deletedCount} available multi-use removed`);
          }
          setFeedback({
            type: 'success',
            message:
              parts.length > 0
                ? `Updated your shared shopping list (${parts.join('; ')}).`
                : 'Confirmed ingredient availability — no shopping list changes needed.',
          });
        }}
      />

      <MultiUseCheckModal
        open={Boolean(multiUseSelection)}
        selections={multiUseSelection ?? []}
        onClose={() => setMultiUseSelection(null)}
        onSuccess={(res) => {
          const parts: string[] = [];
          if (res.deletedCount > 0) {
            parts.push(
              `removed ${res.deletedCount} available ${
                res.deletedCount === 1 ? 'item' : 'items'
              }`
            );
          }
          const addedTotal = res.createdCount + res.updatedCount;
          if (addedTotal > 0) {
            parts.push(
              `added ${addedTotal} unavailable ${addedTotal === 1 ? 'item' : 'items'}`
            );
          }
          setFeedback({
            type: 'success',
            message:
              parts.length > 0
                ? `Updated shopping list (${parts.join(', ')}).`
                : 'Confirmed multiple-use ingredients are still available in your kitchen.',
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete recipe?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.name}" from your household cookbook? This affects all paired devices.`
            : ''
        }
        confirmLabel="Delete Recipe"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
