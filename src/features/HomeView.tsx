import React from 'react';
import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  Plus,
  ScanBarcode,
  ShoppingBag,
  UserPlus,
} from 'lucide-react';
import { MouseMascot } from '../components/MouseMascot';
import { useHousehold } from '../context/HouseholdContext';
import { useInventory } from '../context/InventoryContext';
import { useMealPlan } from '../context/MealPlanContext';
import { useRecipes } from '../context/RecipeContext';
import { useShopping } from '../context/ShoppingContext';
import { formatDashboardDate, getTimeAwareGreeting } from '../lib/householdValidation';
import { getMondayOfWeekIso } from '../lib/mealPlanLogic';
import type { AppTab } from '../types/household';
import type { InventoryFilterView } from '../types/inventory';

interface HomeViewProps {
  onNavigate: (tab: AppTab) => void;
  onOpenInventory: (options?: {
    filterView?: InventoryFilterView;
    openAdd?: boolean;
    openScanner?: boolean;
  }) => void;
  onOpenRecipes: (options?: { openAdd?: boolean }) => void;
  onOpenShopping: (options?: { openAdd?: boolean; openGenerate?: boolean }) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onOpenInventory,
  onOpenRecipes,
  onOpenShopping,
}) => {
  const { household, members, syncStatus } = useHousehold();
  const { summary } = useInventory();
  const { recipes, availabilityById } = useRecipes();
  const { pendingItems } = useShopping();
  const { getSlotsForWeek } = useMealPlan();
  const greeting = getTimeAwareGreeting();
  const formattedDate = formatDashboardDate();

  const deviceCount = household?.memberCount ?? members.length ?? 1;
  const readyRecipeCount = recipes.filter((r) => availabilityById[r.id]?.readyToCook).length;
  const pendingShoppingCount = pendingItems.length;
  const thisWeekPlannedCount = getSlotsForWeek(getMondayOfWeekIso()).length;

  return (
    <div className="space-y-6">
      {/* Welcome Area */}
      <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-7 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0">
              <MouseMascot variant="welcome" className="w-full h-full" />
            </div>
            <div>
              <p className="text-xs font-medium text-[#173D30]/75">
                {formattedDate}
                <span aria-hidden="true"> · </span>
                <span>
                  {deviceCount} {deviceCount === 1 ? 'device' : 'devices'} paired
                </span>
                <span aria-hidden="true"> · </span>
                <span className="capitalize">{syncStatus}</span>
              </p>
              <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-[#102B23]">
                {greeting}, {household?.name ?? 'Kitchen'}
              </h1>
              <p className="mt-1 text-sm text-[#102B23]/70">
                Your little kitchen companion is tracking {summary.totalItems}{' '}
                {summary.totalItems === 1 ? 'inventory batch' : 'inventory batches'}.
              </p>
            </div>
          </div>

          {deviceCount < 2 && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              Pair Second Phone
            </button>
          )}
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-labelledby="quick-actions-heading">
        <h2
          id="quick-actions-heading"
          className="font-serif text-lg font-semibold text-[#102B23] mb-3"
        >
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => onOpenInventory({ openAdd: true })}
            className="min-h-[64px] rounded-2xl p-4 text-left transition-colors flex flex-col justify-between gap-2 bg-[#173D30] text-[#FFFDF7] hover:bg-[#102B23]"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
            <div>
              <div className="text-sm font-semibold leading-tight">Add Ingredient</div>
              <div className="mt-0.5 text-xs text-[#FFFDF7]/75">Inventory batch</div>
            </div>
          </button>

          {[
            {
              label: 'Scan Barcode',
              sublabel: 'Camera & lookup',
              icon: ScanBarcode,
              onClick: () => onOpenInventory({ openScanner: true }),
            },
            {
              label: 'Add Recipe',
              sublabel: 'Household cookbook',
              icon: BookOpen,
              onClick: () => onOpenRecipes({ openAdd: true }),
            },
            {
              label: 'Shopping List',
              sublabel:
                pendingShoppingCount > 0
                  ? `${pendingShoppingCount} ${pendingShoppingCount === 1 ? 'item' : 'items'} to buy`
                  : 'Shared list',
              icon: ShoppingBag,
              onClick: () => onOpenShopping(),
            },
            {
              label: 'Plan Meals',
              sublabel:
                thisWeekPlannedCount > 0
                  ? `${thisWeekPlannedCount} planned this week`
                  : 'Weekly schedule',
              icon: CalendarDays,
              onClick: () => onNavigate('meal-plan'),
            },
          ].map(({ label, sublabel, icon: Icon, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className="min-h-[64px] rounded-2xl p-4 text-left transition-colors flex flex-col justify-between gap-2 bg-[#FFFDF7] border border-[#173D30]/12 text-[#102B23] hover:bg-[#FFFDF7]/80 hover:border-[#173D30]/30"
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold leading-tight">{label}</div>
                <div className="mt-0.5 text-xs text-[#102B23]/55">{sublabel}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Inventory & Expiration Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section
          aria-labelledby="inventory-overview-heading"
          className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs"
        >
          <div className="flex items-center justify-between gap-4">
            <h2
              id="inventory-overview-heading"
              className="font-serif text-lg font-semibold text-[#102B23]"
            >
              Inventory Overview
            </h2>
            <button
              type="button"
              onClick={() => onOpenInventory({ filterView: 'all' })}
              className="min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold text-[#173D30] hover:underline"
            >
              Open Inventory
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-[#173D30]/10 pt-4">
            {(
              [
                { label: 'Total Items', count: summary.totalItems },
                { label: 'Fridge', count: summary.fridgeCount },
                { label: 'Freezer', count: summary.freezerCount },
                { label: 'Pantry', count: summary.pantryCount },
              ] as const
            ).map((stat) => (
              <button
                key={stat.label}
                type="button"
                onClick={() => onOpenInventory({ filterView: 'all' })}
                className="min-h-[60px] rounded-xl p-2 text-left hover:bg-[#F5F0E6] transition-colors"
              >
                <p className="text-xs text-[#102B23]/65">{stat.label}</p>
                <p className="mt-1 font-serif text-2xl font-semibold text-[#102B23] tabular-nums">
                  {stat.count}
                </p>
              </button>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="expiration-overview-heading"
          className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs"
        >
          <div className="flex items-center justify-between gap-4">
            <h2
              id="expiration-overview-heading"
              className="font-serif text-lg font-semibold text-[#102B23]"
            >
              Expiration Overview
            </h2>
            <span className="text-xs text-[#102B23]/60">Dated items only</span>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-[#173D30]/10 pt-4">
            {(
              [
                {
                  label: 'Today',
                  count: summary.expiringTodayCount,
                  filterView: 'expiring_today' as InventoryFilterView,
                  alert: summary.expiringTodayCount > 0,
                },
                {
                  label: 'Within 3 Days',
                  count: summary.expiringWithin3DaysCount,
                  filterView: 'expiring_3' as InventoryFilterView,
                  alert: false,
                },
                {
                  label: 'Within 7 Days',
                  count: summary.expiringWithin7DaysCount,
                  filterView: 'expiring_7' as InventoryFilterView,
                  alert: false,
                },
                {
                  label: 'Expired',
                  count: summary.expiredCount,
                  filterView: 'expired' as InventoryFilterView,
                  alert: summary.expiredCount > 0,
                },
              ] as const
            ).map((stat) => (
              <button
                key={stat.label}
                type="button"
                onClick={() => onOpenInventory({ filterView: stat.filterView })}
                className="min-h-[60px] rounded-xl p-2 text-left hover:bg-[#F5F0E6] transition-colors"
              >
                <p className="text-xs text-[#102B23]/65">{stat.label}</p>
                <p
                  className={`mt-1 font-serif text-2xl font-semibold tabular-nums ${
                    stat.alert ? 'text-[#C47C62]' : 'text-[#102B23]'
                  }`}
                >
                  {stat.count}
                </p>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Smart Suggestions */}
      <section
        aria-labelledby="smart-suggestions-heading"
        className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-6 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 shrink-0">
              <MouseMascot variant="empty" className="w-full h-full" />
            </div>
            <div>
              <h2
                id="smart-suggestions-heading"
                className="font-serif text-lg font-semibold text-[#102B23]"
              >
                Smart Recipe Suggestions
              </h2>
              <p className="mt-1 text-sm text-[#102B23]/70 max-w-xl leading-relaxed">
                {recipes.length > 0
                  ? `${readyRecipeCount} of ${recipes.length} household ${
                      recipes.length === 1 ? 'recipe is' : 'recipes are'
                    } ready to cook with current stock. Expiration-priority smart ranking arrives in Phase 7.`
                  : summary.totalItems > 0
                  ? `You have ${summary.totalItems} ${
                      summary.totalItems === 1 ? 'batch' : 'batches'
                    } in your kitchen. Add household recipes to check ingredient availability and track FEFO cooking deductions.`
                  : 'Add kitchen inventory and household recipes to check live ingredient availability and cook meals with FEFO stock deductions.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenRecipes()}
            className="min-h-[44px] shrink-0 rounded-xl border border-[#173D30]/20 px-4 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors whitespace-nowrap"
          >
            Open Recipes
          </button>
        </div>
      </section>
    </div>
  );
};
