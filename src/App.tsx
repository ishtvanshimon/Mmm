import React, { useCallback, useEffect, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MouseMascot } from './components/MouseMascot';
import { OfflineBanner } from './components/OfflineBanner';
import { TopBar } from './components/TopBar';
import { HouseholdProvider, useHousehold } from './context/HouseholdContext';
import { InventoryProvider } from './context/InventoryContext';
import { MealPlanProvider } from './context/MealPlanContext';
import { RecipeProvider } from './context/RecipeContext';
import { ShoppingProvider } from './context/ShoppingContext';
import { HomeView } from './features/HomeView';
import { InventoryView } from './features/InventoryView';
import { MealPlanView } from './features/MealPlanView';
import { OnboardingView } from './features/OnboardingView';
import { RecipesView } from './features/RecipesView';
import { SettingsView } from './features/SettingsView';
import { ShoppingView } from './features/ShoppingView';
import type { AppTab } from './types/household';
import type { InventoryFilterView } from './types/inventory';
import type { RecipeReadinessFilter, RecipeSortMode } from './types/recipe';

const KitchenWorkspace: React.FC = () => {
  const { authReady, authError, profileReady, userProfile, household, syncStatus } = useHousehold();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [inventoryIntent, setInventoryIntent] = useState<{
    filterView: InventoryFilterView;
    openAdd: boolean;
    openScanner: boolean;
  }>({
    filterView: 'all',
    openAdd: false,
    openScanner: false,
  });
  const [recipeIntent, setRecipeIntent] = useState<{
    openAdd: boolean;
    openRecipeId: string | null;
    sortMode?: RecipeSortMode;
    readinessFilter?: RecipeReadinessFilter;
  }>({ openAdd: false, openRecipeId: null });
  const [shoppingIntent, setShoppingIntent] = useState<{
    openAdd: boolean;
    openGenerate: boolean;
  }>({ openAdd: false, openGenerate: false });

  useEffect(() => {
    setActiveTab('home');
    setInventoryIntent({ filterView: 'all', openAdd: false, openScanner: false });
    setRecipeIntent({ openAdd: false, openRecipeId: null });
    setShoppingIntent({ openAdd: false, openGenerate: false });
  }, [household?.id]);

  const handleOpenInventory = useCallback(
    (options?: {
      filterView?: InventoryFilterView;
      openAdd?: boolean;
      openScanner?: boolean;
    }) => {
      setInventoryIntent({
        filterView: options?.filterView ?? 'all',
        openAdd: Boolean(options?.openAdd),
        openScanner: Boolean(options?.openScanner),
      });
      setActiveTab('inventory');
    },
    []
  );

  const handleConsumeInventoryIntent = useCallback(() => {
    setInventoryIntent((prev) => ({ ...prev, openAdd: false, openScanner: false }));
  }, []);

  const handleOpenRecipes = useCallback(
    (options?: {
      openAdd?: boolean;
      openRecipeId?: string;
      sortMode?: RecipeSortMode;
      readinessFilter?: RecipeReadinessFilter;
    }) => {
      setRecipeIntent({
        openAdd: Boolean(options?.openAdd),
        openRecipeId: options?.openRecipeId ?? null,
        sortMode: options?.sortMode,
        readinessFilter: options?.readinessFilter,
      });
      setActiveTab('recipes');
    },
    []
  );

  const handleConsumeRecipeIntent = useCallback(() => {
    setRecipeIntent({
      openAdd: false,
      openRecipeId: null,
      sortMode: undefined,
      readinessFilter: undefined,
    });
  }, []);

  const handleOpenShopping = useCallback(
    (options?: { openAdd?: boolean; openGenerate?: boolean }) => {
      setShoppingIntent({
        openAdd: Boolean(options?.openAdd),
        openGenerate: Boolean(options?.openGenerate),
      });
      setActiveTab('shopping');
    },
    []
  );

  const handleConsumeShoppingIntent = useCallback(() => {
    setShoppingIntent({ openAdd: false, openGenerate: false });
  }, []);

  if (!authReady || (!authError && !profileReady)) {
    return (
      <div className="min-h-screen bg-[#F5F0E6] text-[#102B23] flex flex-col items-center justify-center p-6">
        <div className="w-24 h-24">
          <MouseMascot variant="welcome" className="w-full h-full" />
        </div>
        <h1 className="mt-4 font-serif text-xl font-semibold text-[#173D30]">
          MMM — Meal Management Mouse
        </h1>
        <p className="mt-1 text-sm text-[#102B23]/70">Preparing your kitchen workspace...</p>
      </div>
    );
  }

  if (authError || !userProfile || !household) {
    return (
      <>
        <OfflineBanner />
        <OnboardingView />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F0E6] text-[#102B23] flex flex-col">
      <OfflineBanner />
      <TopBar
        householdName={household.name}
        syncStatus={syncStatus}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 pt-5 pb-24 md:pb-10">
        {activeTab === 'home' && (
          <HomeView
            onNavigate={setActiveTab}
            onOpenInventory={handleOpenInventory}
            onOpenRecipes={handleOpenRecipes}
            onOpenShopping={handleOpenShopping}
          />
        )}
        {activeTab === 'inventory' && (
          <InventoryView
            initialFilterView={inventoryIntent.filterView}
            openAddOnMount={inventoryIntent.openAdd}
            openScannerOnMount={inventoryIntent.openScanner}
            onConsumeIntent={handleConsumeInventoryIntent}
          />
        )}
        {activeTab === 'recipes' && (
          <RecipesView
            openAddOnMount={recipeIntent.openAdd}
            initialRecipeId={recipeIntent.openRecipeId}
            initialSortMode={recipeIntent.sortMode}
            initialReadinessFilter={recipeIntent.readinessFilter}
            onConsumeIntent={handleConsumeRecipeIntent}
          />
        )}
        {activeTab === 'shopping' && (
          <ShoppingView
            openAddOnMount={shoppingIntent.openAdd}
            openGenerateOnMount={shoppingIntent.openGenerate}
            onConsumeIntent={handleConsumeShoppingIntent}
          />
        )}
        {activeTab === 'settings' && <SettingsView />}
        {activeTab === 'meal-plan' && (
          <MealPlanView
            onOpenRecipes={() => handleOpenRecipes()}
            onOpenShopping={() => handleOpenShopping()}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <HouseholdProvider>
        <InventoryProvider>
          <RecipeProvider>
            <ShoppingProvider>
              <MealPlanProvider>
                <KitchenWorkspace />
              </MealPlanProvider>
            </ShoppingProvider>
          </RecipeProvider>
        </InventoryProvider>
      </HouseholdProvider>
    </ErrorBoundary>
  );
}
