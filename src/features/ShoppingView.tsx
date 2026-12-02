import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BookOpen,
  Check,
  CheckCircle2,
  History,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ConfirmPurchaseModal } from '../components/ConfirmPurchaseModal';
import { GenerateShoppingModal } from '../components/GenerateShoppingModal';
import { MouseMascot } from '../components/MouseMascot';
import { ShoppingFormModal } from '../components/ShoppingFormModal';
import { useHousehold } from '../context/HouseholdContext';
import { useInventory } from '../context/InventoryContext';
import { useShopping } from '../context/ShoppingContext';
import { formatQuantity } from '../lib/inventoryLogic';
import {
  computeLowStockShoppingNeeds,
  filterAndSortShoppingItems,
} from '../lib/shoppingLogic';
import type {
  PurchaseConfirmInput,
  ShoppingFilterView,
  ShoppingItem,
  ShoppingItemFormInput,
  ShoppingSortMode,
} from '../types/shopping';

interface ShoppingViewProps {
  openAddOnMount?: boolean;
  openGenerateOnMount?: boolean;
  onConsumeIntent?: () => void;
}

const VIEW_TABS: { id: ShoppingFilterView; label: string }[] = [
  { id: 'pending', label: 'To Buy' },
  { id: 'purchased', label: 'Purchased' },
  { id: 'all', label: 'All' },
];

export const ShoppingView: React.FC<ShoppingViewProps> = ({
  openAddOnMount = false,
  openGenerateOnMount = false,
  onConsumeIntent,
}) => {
  const { isOnline } = useHousehold();
  const { items: inventoryItems } = useInventory();
  const {
    items,
    pendingItems,
    purchasedItems,
    purchaseTransactions,
    loading,
    addManualItem,
    addGeneratedItems,
    editItem,
    confirmPurchase,
    restoreToPending,
    removeItem,
    clearPurchased,
  } = useShopping();

  const [search, setSearch] = useState('');
  const [viewFilter, setViewFilter] = useState<ShoppingFilterView>('pending');
  const [sortMode, setSortMode] = useState<ShoppingSortMode>('category_asc');

  const [formOpen, setFormOpen] = useState(openAddOnMount);
  const [editingItem, setEditingItem] = useState<ShoppingItem | null>(null);
  const [generateOpen, setGenerateOpen] = useState(openGenerateOnMount);
  const [purchaseTarget, setPurchaseTarget] = useState<ShoppingItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShoppingItem | null>(null);
  const [clearPurchasedOpen, setClearPurchasedOpen] = useState(false);

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [addingLowStock, setAddingLowStock] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (openAddOnMount) {
      setEditingItem(null);
      setFormOpen(true);
      onConsumeIntent?.();
    } else if (openGenerateOnMount) {
      setGenerateOpen(true);
      onConsumeIntent?.();
    }
  }, [openAddOnMount, openGenerateOnMount, onConsumeIntent]);

  const filteredItems = useMemo(
    () =>
      filterAndSortShoppingItems(items, {
        search,
        view: viewFilter,
        sort: sortMode,
      }),
    [items, search, viewFilter, sortMode]
  );

  const lowStockCandidates = useMemo(
    () =>
      computeLowStockShoppingNeeds(inventoryItems, pendingItems).filter(
        (c) => c.alreadyPendingQuantity < c.quantity
      ),
    [inventoryItems, pendingItems]
  );

  const handleOpenAdd = () => {
    setEditingItem(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (item: ShoppingItem) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const handleFormSubmit = async (
    input: ShoppingItemFormInput,
    options: { editingId?: string; mergeCompatible: boolean }
  ) => {
    setFeedback(null);
    if (options.editingId) {
      await editItem(options.editingId, input);
      setFeedback({ type: 'success', message: `Updated "${input.productName.trim()}".` });
    } else {
      const res = await addManualItem(input, { mergeCompatible: options.mergeCompatible });
      setFeedback({
        type: 'success',
        message: res.merged
          ? `Combined "${input.productName.trim()}" with existing pending item.`
          : `Added "${input.productName.trim()}" to shopping list.`,
      });
    }
  };

  const handleConfirmPurchase = async (item: ShoppingItem, input: PurchaseConfirmInput) => {
    setFeedback(null);
    const result = await confirmPurchase(item, input);
    setFeedback({
      type: 'success',
      message: result.alreadyExecuted
        ? `Purchase for "${item.productName}" was already recorded.`
        : `Purchased ${formatQuantity(
            result.transaction.purchasedQuantity,
            result.transaction.unit
          )} of ${item.productName} and added to ${result.transaction.storageLocation}.`,
    });
  };

  const handleRestore = async (item: ShoppingItem) => {
    setBusyItemId(item.id);
    setFeedback(null);
    try {
      await restoreToPending(item.id);
      setFeedback({
        type: 'success',
        message: `Moved "${item.productName}" back to To Buy.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not restore item.',
      });
    } finally {
      setBusyItemId(null);
    }
  };

  const handleAddLowStock = async () => {
    if (lowStockCandidates.length === 0) return;
    setAddingLowStock(true);
    setFeedback(null);
    try {
      const entries = lowStockCandidates.map((c) => ({
        productName: c.productName,
        quantity: Math.max(0.001, Math.round((c.quantity - c.alreadyPendingQuantity) * 1000) / 1000),
        unit: c.unit,
        category: c.category,
        sourceType: 'low_stock' as const,
      }));
      const res = await addGeneratedItems(entries, { skipIfSameRecipeAlreadyIncluded: false });
      const totalAffected = res.createdCount + res.updatedCount;
      setFeedback({
        type: 'success',
        message: `Added ${totalAffected} low-stock ${
          totalAffected === 1 ? 'item' : 'items'
        } to your shopping list.`,
      });
      setViewFilter('pending');
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not add low-stock items.',
      });
    } finally {
      setAddingLowStock(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await removeItem(deleteTarget.id);
      setFeedback({ type: 'success', message: `Removed "${deleteTarget.productName}".` });
      setDeleteTarget(null);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not remove item.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmClearPurchased = async () => {
    setDeleting(true);
    setFeedback(null);
    try {
      const count = await clearPurchased();
      setFeedback({
        type: 'success',
        message: `Cleared ${count} purchased ${count === 1 ? 'item' : 'items'} from list.`,
      });
      setClearPurchasedOpen(false);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not clear purchased items.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setViewFilter('pending');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#102B23]">
            Shopping List
          </h1>
          <p className="mt-0.5 text-sm text-[#102B23]/70 tabular-nums">
            <span>
              {pendingItems.length} {pendingItems.length === 1 ? 'item' : 'items'} to buy
            </span>
            <span aria-hidden="true"> · </span>
            <span>{purchasedItems.length} purchased</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lowStockCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => void handleAddLowStock()}
              disabled={!isOnline || addingLowStock}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Add Low Stock ({lowStockCandidates.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setGenerateOpen(true)}
            disabled={!isOnline}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            <span>From Recipes</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            disabled={!isOnline}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Item
          </button>
        </div>
      </header>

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

      {/* Search & Controls */}
      <section
        aria-label="Shopping list search and filters"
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
              aria-label="Search shopping list"
              placeholder="Search items, categories, or recipe sources..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] pl-10 pr-9 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/45 focus:border-[#173D30] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear shopping search"
                className="min-h-[36px] min-w-[36px] absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#102B23]/55 hover:bg-[#173D30]/8"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setSortMode((prev) => (prev === 'category_asc' ? 'name_asc' : 'category_asc'))
            }
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-4 h-4" />
            <span>{sortMode === 'category_asc' ? 'Sort: Category' : 'Sort: A–Z'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {VIEW_TABS.map(({ id, label }) => {
              const active = viewFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewFilter(id)}
                  className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#173D30] text-[#FFFDF7]'
                      : 'bg-[#F5F0E6] text-[#102B23]/75 hover:text-[#102B23]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {purchasedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setClearPurchasedOpen(true)}
              disabled={!isOnline}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#C47C62]/30 px-3 py-1.5 text-xs font-medium text-[#C47C62] hover:bg-[#C47C62]/10 disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Purchased ({purchasedItems.length})
            </button>
          )}
        </div>
      </section>

      {/* Shopping Items List */}
      {loading ? (
        <div className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center">
          <p className="text-sm text-[#102B23]/70">Loading shared shopping list...</p>
        </div>
      ) : items.length === 0 ? (
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center max-w-xl mx-auto">
          <div className="mx-auto w-24 h-24">
            <MouseMascot variant="empty" className="w-full h-full" />
          </div>
          <h2 className="mt-3 font-serif text-xl font-semibold text-[#102B23]">
            Your shared shopping list is clear
          </h2>
          <p className="mt-1.5 text-sm text-[#102B23]/70 leading-relaxed">
            Add groceries manually or generate missing ingredients straight from your household
            recipes. When you check off a purchased item, MMM adds it right into your inventory.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleOpenAdd}
              disabled={!isOnline}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add First Item
            </button>
            <button
              type="button"
              onClick={() => setGenerateOpen(true)}
              disabled={!isOnline}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] px-4 py-2.5 text-sm font-medium text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-50 transition-colors"
            >
              <BookOpen className="w-4 h-4" />
              Generate from Recipes
            </button>
          </div>
        </section>
      ) : filteredItems.length === 0 ? (
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center">
          <h2 className="font-serif text-lg font-semibold text-[#102B23]">
            {viewFilter === 'pending' && !search.trim()
              ? 'All items on your list are purchased'
              : viewFilter === 'purchased' && !search.trim()
              ? 'No purchased items yet'
              : 'No matching shopping items'}
          </h2>
          <p className="mt-1 text-sm text-[#102B23]/70">
            {viewFilter === 'pending' && !search.trim()
              ? 'Switch to Purchased to review or clear completed items, or add new groceries above.'
              : 'Try adjusting your search or switching list tabs.'}
          </p>
          {(search.trim() || viewFilter !== 'pending') && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#173D30]/20 px-4 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
            >
              Show To Buy Items
            </button>
          )}
        </section>
      ) : (
        <ul className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 divide-y divide-[#173D30]/10 shadow-xs">
          {filteredItems.map((item) => {
            const isPurchased = item.status === 'purchased';
            const isBusy = busyItemId === item.id;

            return (
              <li
                key={item.id}
                className={`p-4 sm:px-5 flex items-start justify-between gap-3 ${
                  isPurchased ? 'bg-[#F5F0E6]/45' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {isPurchased ? (
                    <span
                      aria-label="Purchased"
                      className="mt-0.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#173D30] text-[#FFFDF7] shrink-0"
                    >
                      <Check className="w-5 h-5" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPurchaseTarget(item)}
                      disabled={!isOnline || isBusy}
                      aria-label={`Mark ${item.productName} as purchased`}
                      className="mt-0.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border-2 border-[#173D30]/35 bg-[#FFFDF7] text-[#173D30] hover:border-[#173D30] hover:bg-[#A5B6A1]/20 disabled:opacity-45 transition-colors shrink-0"
                    >
                      <Check className="w-4 h-4 opacity-35" />
                    </button>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <h2
                        className={`font-serif text-base sm:text-lg font-semibold truncate ${
                          isPurchased
                            ? 'line-through text-[#102B23]/55'
                            : 'text-[#102B23]'
                        }`}
                      >
                        {item.productName}
                      </h2>
                      <span
                        className={`text-sm sm:text-base font-semibold tabular-nums shrink-0 ${
                          isPurchased ? 'text-[#102B23]/55' : 'text-[#173D30]'
                        }`}
                      >
                        {formatQuantity(item.quantity, item.unit)}
                      </span>
                    </div>

                    <p className="mt-0.5 text-xs text-[#102B23]/65">
                      <span>{item.category}</span>
                      {item.sourceType === 'recipe' &&
                        item.sourceRecipeNames &&
                        item.sourceRecipeNames.length > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>For: {item.sourceRecipeNames.join(', ')}</span>
                          </>
                        )}
                      {item.sourceType === 'low_stock' && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>Low-stock refill</span>
                        </>
                      )}
                      {item.isMultiUse && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-medium text-[#173D30]">Multi-use</span>
                        </>
                      )}
                    </p>

                    {item.notes && (
                      <p className="mt-1 text-xs text-[#102B23]/60">{item.notes}</p>
                    )}

                    {isPurchased && item.purchasedQuantity !== undefined && (
                      <p className="mt-1 text-xs font-medium text-[#173D30] tabular-nums">
                        Bought {formatQuantity(item.purchasedQuantity, item.unit)}
                        {item.purchasedStorageLocation
                          ? ` · Added to ${item.purchasedStorageLocation}`
                          : ''}
                        {item.purchasedExpirationDate
                          ? ` · Exp. ${item.purchasedExpirationDate}`
                          : ''}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isPurchased ? (
                    <button
                      type="button"
                      onClick={() => void handleRestore(item)}
                      disabled={!isOnline || isBusy}
                      aria-label={`Restore ${item.productName} to To Buy`}
                      title="Add back to To Buy"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-[#173D30] hover:bg-[#173D30]/8 disabled:opacity-45 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(item)}
                      disabled={!isOnline || isBusy}
                      aria-label={`Edit ${item.productName}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#173D30] hover:bg-[#173D30]/8 disabled:opacity-45 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    disabled={!isOnline || isBusy}
                    aria-label={`Delete ${item.productName}`}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#C47C62] hover:bg-[#C47C62]/12 disabled:opacity-45 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Recent Purchase Activity */}
      {purchaseTransactions.length > 0 && (
        <section
          aria-labelledby="recent-purchases-heading"
          className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-5 sm:p-6 shadow-xs space-y-3"
        >
          <div className="flex items-center gap-2 text-[#173D30]">
            <History className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2
              id="recent-purchases-heading"
              className="font-serif text-base font-semibold text-[#102B23]"
            >
              Recent Confirmed Purchases
            </h2>
          </div>
          <ul className="divide-y divide-[#173D30]/10 border-t border-[#173D30]/10">
            {purchaseTransactions.slice(0, 5).map((tx) => (
              <li
                key={tx.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="flex items-center gap-2 text-[#102B23]">
                  <ShoppingBag className="w-3.5 h-3.5 text-[#173D30]/70 shrink-0" aria-hidden="true" />
                  <span className="font-semibold">{tx.productName}</span>
                  <span className="text-[#102B23]/65 tabular-nums">
                    · {formatQuantity(tx.purchasedQuantity, tx.unit)}
                  </span>
                </div>
                <span className="text-[#102B23]/60 tabular-nums">
                  {tx.storageLocation}
                  {tx.expirationDate ? ` · exp. ${tx.expirationDate}` : ''}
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

      <ShoppingFormModal
        open={formOpen}
        editingItem={editingItem}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <ConfirmPurchaseModal
        open={Boolean(purchaseTarget)}
        item={purchaseTarget}
        onClose={() => setPurchaseTarget(null)}
        onConfirm={handleConfirmPurchase}
      />

      <GenerateShoppingModal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        onSuccess={(res) => {
          const addedTotal = res.createdCount + res.updatedCount;
          const deletedCount = res.deletedCount ?? 0;
          setViewFilter('pending');
          const parts: string[] = [];
          if (addedTotal > 0) {
            parts.push(`${res.createdCount} added, ${res.updatedCount} combined`);
          }
          if (deletedCount > 0) {
            parts.push(`${deletedCount} available multi-use removed`);
          }
          setFeedback({
            type: 'success',
            message:
              parts.length > 0
                ? `Updated shopping list (${parts.join('; ')}).`
                : 'Confirmed kitchen availability — no changes needed on your shopping list.',
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove shopping item?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.productName}" (${formatQuantity(
                deleteTarget.quantity,
                deleteTarget.unit
              )}) from your shared shopping list?`
            : ''
        }
        confirmLabel="Remove Item"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={clearPurchasedOpen}
        title="Clear purchased items?"
        description={`Remove all ${purchasedItems.length} completed ${
          purchasedItems.length === 1 ? 'item' : 'items'
        } from the shopping list? Existing inventory batches will not be affected.`}
        confirmLabel="Clear Purchased"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmClearPurchased()}
        onCancel={() => setClearPurchasedOpen(false)}
      />
    </div>
  );
};
