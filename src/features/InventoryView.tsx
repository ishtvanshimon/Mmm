import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Minus,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { InventoryFormModal } from '../components/InventoryFormModal';
import { MouseMascot } from '../components/MouseMascot';
import { useHousehold } from '../context/HouseholdContext';
import { useInventory } from '../context/InventoryContext';
import {
  filterAndSortInventory,
  formatExpirationLabel,
  formatQuantity,
  getBatchCountByNormalizedName,
  getEmptyDatedInventoryItems,
  getExpirationStatus,
  getQuantityStep,
  isLowStock,
} from '../lib/inventoryLogic';
import type { BarcodePrefillDraft } from '../types/barcode';
import {
  STORAGE_LOCATIONS,
  type InventoryFilterView,
  type InventoryFormInput,
  type InventoryItem,
  type InventorySortMode,
  type StorageLocation,
} from '../types/inventory';

interface InventoryViewProps {
  initialFilterView?: InventoryFilterView;
  openAddOnMount?: boolean;
  openScannerOnMount?: boolean;
  onConsumeIntent?: () => void;
}

const VIEW_TABS: { id: InventoryFilterView; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'has_expiration', label: 'With Expiry' },
  { id: 'expiring_today', label: 'Today' },
  { id: 'expiring_3', label: 'Within 3d' },
  { id: 'expiring_7', label: 'Within 7d' },
  { id: 'expired', label: 'Expired' },
  { id: 'no_expiration', label: 'No Date' },
  { id: 'low_stock', label: 'Low Stock' },
];

export const InventoryView: React.FC<InventoryViewProps> = ({
  initialFilterView = 'all',
  openAddOnMount = false,
  openScannerOnMount = false,
  onConsumeIntent,
}) => {
  const { isOnline } = useHousehold();
  const {
    items,
    loading,
    summary,
    addBatch,
    updateBatch,
    adjustBatch,
    deleteBatch,
    deleteBatches,
  } = useInventory();

  const [search, setSearch] = useState('');
  const [viewFilter, setViewFilter] = useState<InventoryFilterView>(initialFilterView);
  const [sortMode, setSortMode] = useState<InventorySortMode>('expiration_asc');

  const [formOpen, setFormOpen] = useState(openAddOnMount);
  const [scannerOpen, setScannerOpen] = useState(openScannerOnMount);
  const [scannedPrefill, setScannedPrefill] = useState<BarcodePrefillDraft | null>(null);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [zeroPromptTarget, setZeroPromptTarget] = useState<InventoryItem | null>(null);
  const [cleanupEmptyDatedOpen, setCleanupEmptyDatedOpen] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [cleaningEmptyDated, setCleaningEmptyDated] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    setViewFilter(initialFilterView);
  }, [initialFilterView]);

  useEffect(() => {
    if (openScannerOnMount) {
      setEditingItem(null);
      setScannedPrefill(null);
      setFormOpen(false);
      setScannerOpen(true);
      onConsumeIntent?.();
    } else if (openAddOnMount) {
      setEditingItem(null);
      setScannedPrefill(null);
      setScannerOpen(false);
      setFormOpen(true);
      onConsumeIntent?.();
    }
  }, [openAddOnMount, openScannerOnMount, onConsumeIntent]);

  const filteredItems = useMemo(
    () =>
      filterAndSortInventory(items, {
        search,
        view: viewFilter,
        sort: sortMode,
      }),
    [items, search, viewFilter, sortMode]
  );

  const batchCounts = useMemo(() => getBatchCountByNormalizedName(items), [items]);
  const emptyDatedItems = useMemo(() => getEmptyDatedInventoryItems(items), [items]);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setScannedPrefill(null);
    setFormOpen(true);
  };

  const handleOpenScanner = () => {
    setEditingItem(null);
    setScannedPrefill(null);
    setFormOpen(false);
    setScannerOpen(true);
  };

  const handleConfirmScannedDraft = (draft: BarcodePrefillDraft) => {
    setScannerOpen(false);
    setEditingItem(null);
    setScannedPrefill(draft);
    setFormOpen(true);
  };

  const handleOpenEdit = (item: InventoryItem) => {
    setScannedPrefill(null);
    setEditingItem(item);
    setFormOpen(true);
  };

  const handleFormSubmit = async (input: InventoryFormInput, editingId?: string) => {
    setFeedback(null);
    if (editingId) {
      await updateBatch(editingId, input);
      setFeedback({ type: 'success', message: `Updated ${input.productName.trim()}.` });
    } else {
      await addBatch(input);
      setFeedback({ type: 'success', message: `Added ${input.productName.trim()} to inventory.` });
    }
  };

  const handleStepQuantity = async (item: InventoryItem, direction: 1 | -1) => {
    const step = getQuantityStep(item.unit);
    const delta = direction * step;
    const projected = Math.round((item.quantity + delta) * 1000) / 1000;

    if (direction === -1 && projected <= 0) {
      setZeroPromptTarget(item);
      return;
    }

    setBusyItemId(item.id);
    setFeedback(null);
    try {
      await adjustBatch(item.id, { delta });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not update quantity.',
      });
    } finally {
      setBusyItemId(null);
    }
  };

  const handleLocationChange = async (item: InventoryItem, nextLocation: StorageLocation) => {
    if (item.storageLocation === nextLocation) return;
    setBusyItemId(item.id);
    setFeedback(null);
    try {
      await adjustBatch(item.id, { nextStorageLocation: nextLocation });
      setFeedback({
        type: 'success',
        message: `Moved ${item.productName} to ${nextLocation}.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not move ingredient.',
      });
    } finally {
      setBusyItemId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteBatch(deleteTarget.id);
      setFeedback({ type: 'success', message: `Removed ${deleteTarget.productName}.` });
      setDeleteTarget(null);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not delete batch.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleZeroSetToZero = async () => {
    if (!zeroPromptTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await adjustBatch(zeroPromptTarget.id, { delta: -zeroPromptTarget.quantity });
      setFeedback({
        type: 'success',
        message: `Set ${zeroPromptTarget.productName} quantity to 0 ${zeroPromptTarget.unit}.`,
      });
      setZeroPromptTarget(null);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not update quantity.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleZeroDeleteBatch = async () => {
    if (!zeroPromptTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteBatch(zeroPromptTarget.id);
      setFeedback({
        type: 'success',
        message: `Removed finished batch of ${zeroPromptTarget.productName}.`,
      });
      setZeroPromptTarget(null);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not remove batch.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteEmptyDated = async () => {
    const targets = getEmptyDatedInventoryItems(items);
    if (targets.length === 0) {
      setCleanupEmptyDatedOpen(false);
      return;
    }

    setCleaningEmptyDated(true);
    setFeedback(null);
    try {
      const removedCount = await deleteBatches(targets.map((item) => item.id));
      setFeedback({
        type: 'success',
        message: `Deleted ${removedCount} 0-quantity ${
          removedCount === 1 ? 'item' : 'items'
        } with an expiry date.`,
      });
      setCleanupEmptyDatedOpen(false);
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Could not delete 0-quantity items with an expiry date.',
      });
    } finally {
      setCleaningEmptyDated(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setViewFilter('all');
  };

  const hasActiveFilters = Boolean(search.trim()) || viewFilter !== 'all';

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#102B23]">
            Kitchen Inventory
          </h1>
          <p className="mt-0.5 text-sm text-[#102B23]/70 tabular-nums">
            {summary.totalItems} {summary.totalItems === 1 ? 'batch' : 'batches'}
            <span aria-hidden="true"> · </span>
            <span>Fridge {summary.fridgeCount}</span>
            <span aria-hidden="true"> · </span>
            <span>Freezer {summary.freezerCount}</span>
            <span aria-hidden="true"> · </span>
            <span>Pantry {summary.pantryCount}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenScanner}
            disabled={!isOnline}
            className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2.5 text-sm font-semibold text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <ScanBarcode className="w-4 h-4" />
            Scan Barcode
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            disabled={!isOnline}
            className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Ingredient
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
        aria-label="Inventory search and filters"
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
              aria-label="Search inventory"
              placeholder="Search ingredients, brands, barcodes, or notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] pl-10 pr-9 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/45 focus:border-[#173D30] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="min-h-[36px] min-w-[36px] absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#102B23]/55 hover:bg-[#173D30]/8"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setSortMode((prev) => (prev === 'expiration_asc' ? 'name_asc' : 'expiration_asc'))
            }
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-4 h-4" />
            <span>{sortMode === 'expiration_asc' ? 'Sort: Expiry' : 'Sort: A–Z'}</span>
          </button>
        </div>

        {/* Expiration & Stock View Filters */}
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

        {items.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-t border-[#173D30]/10 pt-3">
            <p className="text-xs text-[#102B23]/70 tabular-nums">
              {emptyDatedItems.length > 0 ? (
                <>
                  <span className="font-semibold text-[#C47C62]">
                    {emptyDatedItems.length}{' '}
                    {emptyDatedItems.length === 1 ? 'item' : 'items'}
                  </span>{' '}
                  with an expiry date at 0 quantity
                  <span aria-hidden="true"> · </span>
                  <span>No-expiry 0-qty items are kept</span>
                </>
              ) : (
                'No 0-quantity items with an expiry date to clean up.'
              )}
            </p>
            <button
              type="button"
              onClick={() => setCleanupEmptyDatedOpen(true)}
              disabled={emptyDatedItems.length === 0 || !isOnline || cleaningEmptyDated}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                emptyDatedItems.length > 0
                  ? 'border border-[#C47C62]/40 bg-[#C47C62]/10 text-[#A5583F] hover:bg-[#C47C62]/20 disabled:opacity-50'
                  : 'border border-[#173D30]/15 bg-[#F5F0E6]/70 text-[#102B23]/45 disabled:cursor-not-allowed'
              }`}
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Delete Empty With Expiry ({emptyDatedItems.length})
              </span>
            </button>
          </div>
        )}
      </section>

      {/* Inventory List */}
      {loading ? (
        <div className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center">
          <p className="text-sm text-[#102B23]/70">Loading kitchen inventory...</p>
        </div>
      ) : items.length === 0 ? (
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center max-w-xl mx-auto">
          <div className="mx-auto w-24 h-24">
            <MouseMascot variant="empty" className="w-full h-full" />
          </div>
          <h2 className="mt-3 font-serif text-xl font-semibold text-[#102B23]">
            Your pantry is ready for its first items
          </h2>
          <p className="mt-1.5 text-sm text-[#102B23]/70 leading-relaxed">
            Add groceries from your fridge, freezer, or cupboard. Expiration dates are always
            optional, and you can track multiple batches of the same ingredient.
          </p>
          <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleOpenScanner}
              disabled={!isOnline}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-5 py-2.5 text-sm font-semibold text-[#173D30] hover:bg-[#F5F0E6] disabled:opacity-50 transition-colors"
            >
              <ScanBarcode className="w-4 h-4" />
              Scan Barcode
            </button>
            <button
              type="button"
              onClick={handleOpenAdd}
              disabled={!isOnline}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add First Ingredient
            </button>
          </div>
        </section>
      ) : filteredItems.length === 0 ? (
        <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-8 text-center">
          <h2 className="font-serif text-lg font-semibold text-[#102B23]">
            No matching inventory batches
          </h2>
          <p className="mt-1 text-sm text-[#102B23]/70">
            Try adjusting your search query or clearing active filters.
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
          {filteredItems.map((item) => {
            const { status } = getExpirationStatus(item.expirationDate);
            const expiryText = formatExpirationLabel(item.expirationDate);
            const lowStock = isLowStock(item);
            const batchTotal = batchCounts[item.normalizedProductName] ?? 1;
            const isBusy = busyItemId === item.id;

            return (
              <li
                key={item.id}
                className="rounded-2xl bg-[#FFFDF7] border border-[#173D30]/12 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-serif text-lg font-semibold text-[#102B23] truncate">
                        {item.productName}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#102B23]/65">
                        <span>{item.category}</span>
                        {item.brand && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{item.brand}</span>
                          </>
                        )}
                        {batchTotal > 1 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{batchTotal} batches tracked</span>
                          </>
                        )}
                        {item.isMultiUse && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-medium text-[#173D30]">Multi-use</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-serif text-xl font-semibold text-[#173D30] tabular-nums">
                        {formatQuantity(item.quantity, item.unit)}
                      </p>
                      {lowStock && (
                        <p className="text-[11px] font-semibold text-[#C47C62]">
                          Low stock (min {item.minimumStock} {item.unit})
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Explicit expiration status with text + icon */}
                  <div
                    className={`flex items-center gap-1.5 text-xs font-medium ${
                      status === 'expired' || status === 'today'
                        ? 'text-[#C47C62]'
                        : status === 'soon_3'
                        ? 'text-[#9E7835]'
                        : 'text-[#102B23]/70'
                    }`}
                  >
                    {status === 'expired' || status === 'today' ? (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{expiryText}</span>
                  </div>

                  {item.notes && (
                    <p className="text-xs text-[#102B23]/65 line-clamp-2">{item.notes}</p>
                  )}
                </div>

                {/* Controls row */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#173D30]/10 pt-3">
                  {/* Quick Quantity Stepper */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleStepQuantity(item, -1)}
                      disabled={isBusy || !isOnline || item.quantity <= 0}
                      aria-label={`Decrease ${item.productName} quantity`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-45 transition-colors"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStepQuantity(item, 1)}
                      disabled={isBusy || !isOnline}
                      aria-label={`Increase ${item.productName} quantity`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-45 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                    </button>

                    <select
                      aria-label={`Storage location for ${item.productName}`}
                      value={item.storageLocation}
                      disabled={isBusy || !isOnline}
                      onChange={(e) =>
                        void handleLocationChange(item, e.target.value as StorageLocation)
                      }
                      className="min-h-[40px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-2.5 py-1 text-xs font-medium text-[#102B23] focus:border-[#173D30] focus:outline-none"
                    >
                      {STORAGE_LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc === 'Pantry / Cupboard' ? 'Pantry' : loc}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Edit & Delete */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(item)}
                      disabled={isBusy || !isOnline}
                      aria-label={`Edit ${item.productName}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#173D30] hover:bg-[#173D30]/8 disabled:opacity-45 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      disabled={isBusy || !isOnline}
                      aria-label={`Delete ${item.productName}`}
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

      <BarcodeScannerModal
        open={scannerOpen}
        inventoryItems={items}
        onClose={() => setScannerOpen(false)}
        onConfirmDraft={handleConfirmScannedDraft}
      />

      <InventoryFormModal
        open={formOpen}
        editingItem={editingItem}
        prefillData={scannedPrefill}
        onRequestScan={handleOpenScanner}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
          setScannedPrefill(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete inventory batch?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.productName}" (${formatQuantity(
                deleteTarget.quantity,
                deleteTarget.unit
              )}) from ${deleteTarget.storageLocation}? This affects both paired phones.`
            : ''
        }
        confirmLabel="Delete Batch"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(zeroPromptTarget)}
        title="Batch finished?"
        description={
          zeroPromptTarget
            ? `Reducing "${zeroPromptTarget.productName}" will bring this batch to 0 ${zeroPromptTarget.unit}. Would you like to remove this batch or keep it at 0?`
            : ''
        }
        confirmLabel="Remove Batch"
        secondaryLabel="Keep at 0"
        destructive
        busy={deleting}
        onConfirm={() => void handleZeroDeleteBatch()}
        onSecondary={() => void handleZeroSetToZero()}
        onCancel={() => setZeroPromptTarget(null)}
      />

      <ConfirmDialog
        open={cleanupEmptyDatedOpen}
        title="Delete 0-quantity items with expiry?"
        description={(() => {
          if (emptyDatedItems.length === 0) return '';
          const preview = emptyDatedItems
            .slice(0, 4)
            .map(
              (item) =>
                `${item.productName} (${formatQuantity(item.quantity, item.unit)}, exp ${
                  item.expirationDate
                })`
            )
            .join(', ');
          const extra = emptyDatedItems.length - 4;
          return `Remove ${emptyDatedItems.length} ${
            emptyDatedItems.length === 1 ? 'item' : 'items'
          } with an expiry date and 0 remaining quantity (${preview}${
            extra > 0 ? `, and ${extra} more` : ''
          })? Items with quantity above 0 or without an expiry date will not be deleted.`;
        })()}
        confirmLabel={`Delete ${emptyDatedItems.length} ${
          emptyDatedItems.length === 1 ? 'Item' : 'Items'
        }`}
        destructive
        busy={cleaningEmptyDated}
        onConfirm={() => void handleConfirmDeleteEmptyDated()}
        onCancel={() => setCleanupEmptyDatedOpen(false)}
      />
    </div>
  );
};
