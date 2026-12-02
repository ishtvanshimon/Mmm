import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { computeInventorySummary } from '../lib/inventoryLogic';
import {
  addInventoryBatch as addInventoryBatchService,
  adjustInventoryBatchQuantity as adjustInventoryBatchQuantityService,
  deleteInventoryBatch as deleteInventoryBatchService,
  deleteInventoryBatches as deleteInventoryBatchesService,
  subscribeToInventory,
  updateInventoryBatch as updateInventoryBatchService,
} from '../services/inventoryService';
import type {
  InventoryFormInput,
  InventoryItem,
  InventorySummary,
  StorageLocation,
} from '../types/inventory';
import { useHousehold } from './HouseholdContext';

interface InventoryContextValue {
  items: InventoryItem[];
  loading: boolean;
  summary: InventorySummary;
  addBatch: (input: InventoryFormInput) => Promise<string>;
  updateBatch: (itemId: string, input: InventoryFormInput) => Promise<void>;
  adjustBatch: (
    itemId: string,
    changes: { delta?: number; nextStorageLocation?: StorageLocation }
  ) => Promise<number>;
  deleteBatch: (itemId: string) => Promise<void>;
  deleteBatches: (itemIds: string[]) => Promise<number>;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

export const InventoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, household, isTransitioningHousehold } = useHousehold();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user || !household?.id) {
      setItems([]);
      setLoading(false);
      return;
    }

    if (isTransitioningHousehold) {
      return;
    }

    setLoading(true);
    const unsub = subscribeToInventory(household.id, (nextItems) => {
      setItems(nextItems);
      setLoading(false);
    });

    return () => unsub();
  }, [user, household?.id, isTransitioningHousehold]);

  const summary = useMemo(() => computeInventorySummary(items), [items]);

  const addBatch = useCallback(
    async (input: InventoryFormInput) => {
      if (!user || !household) {
        throw new Error('Join or create a household before adding inventory.');
      }
      return addInventoryBatchService({
        householdId: household.id,
        uid: user.uid,
        input,
      });
    },
    [user, household]
  );

  const updateBatch = useCallback(
    async (itemId: string, input: InventoryFormInput) => {
      if (!user || !household) {
        throw new Error('Join or create a household before editing inventory.');
      }
      await updateInventoryBatchService({
        householdId: household.id,
        itemId,
        uid: user.uid,
        input,
      });
    },
    [user, household]
  );

  const adjustBatch = useCallback(
    async (
      itemId: string,
      changes: { delta?: number; nextStorageLocation?: StorageLocation }
    ) => {
      if (!user || !household) {
        throw new Error('Join or create a household before updating inventory.');
      }
      return adjustInventoryBatchQuantityService({
        householdId: household.id,
        itemId,
        uid: user.uid,
        delta: changes.delta,
        nextStorageLocation: changes.nextStorageLocation,
      });
    },
    [user, household]
  );

  const deleteBatch = useCallback(
    async (itemId: string) => {
      if (!household) {
        throw new Error('No active household.');
      }
      await deleteInventoryBatchService({
        householdId: household.id,
        itemId,
      });
    },
    [household]
  );

  const deleteBatches = useCallback(
    async (itemIds: string[]) => {
      if (!household) {
        throw new Error('No active household.');
      }
      return deleteInventoryBatchesService({
        householdId: household.id,
        itemIds,
      });
    },
    [household]
  );

  const value: InventoryContextValue = {
    items,
    loading,
    summary,
    addBatch,
    updateBatch,
    adjustBatch,
    deleteBatch,
    deleteBatches,
  };

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
};

export function useInventory(): InventoryContextValue {
  const ctx = useContext(InventoryContext);
  if (!ctx) {
    throw new Error('useInventory must be used within InventoryProvider.');
  }
  return ctx;
}
