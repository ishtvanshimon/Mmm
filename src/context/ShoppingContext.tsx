import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  addManualShoppingItem as addManualShoppingItemService,
  addOrMergeShoppingBatch as addOrMergeShoppingBatchService,
  clearPurchasedShoppingItems as clearPurchasedShoppingItemsService,
  confirmShoppingPurchase as confirmShoppingPurchaseService,
  deleteShoppingItem as deleteShoppingItemService,
  deleteShoppingItemsBatch as deleteShoppingItemsBatchService,
  restoreShoppingItemToPending as restoreShoppingItemToPendingService,
  subscribeToPurchaseTransactions,
  subscribeToShoppingItems,
  updateShoppingItem as updateShoppingItemService,
  type IncomingShoppingEntry,
} from '../services/shoppingService';
import type {
  PurchaseConfirmInput,
  PurchaseTransaction,
  ShoppingItem,
  ShoppingItemFormInput,
} from '../types/shopping';
import { useHousehold } from './HouseholdContext';

interface ShoppingContextValue {
  items: ShoppingItem[];
  pendingItems: ShoppingItem[];
  purchasedItems: ShoppingItem[];
  purchaseTransactions: PurchaseTransaction[];
  loading: boolean;
  addManualItem: (
    input: ShoppingItemFormInput,
    options?: { mergeCompatible?: boolean }
  ) => Promise<{ id: string; merged: boolean }>;
  addGeneratedItems: (
    entries: IncomingShoppingEntry[],
    options?: { skipIfSameRecipeAlreadyIncluded?: boolean }
  ) => Promise<{ createdCount: number; updatedCount: number; affectedIds: string[] }>;
  editItem: (itemId: string, input: ShoppingItemFormInput) => Promise<void>;
  confirmPurchase: (
    shoppingItem: ShoppingItem,
    purchaseInput: PurchaseConfirmInput
  ) => Promise<{ alreadyExecuted: boolean; transaction: PurchaseTransaction }>;
  restoreToPending: (itemId: string) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  removeItems: (itemIds: string[]) => Promise<number>;
  clearPurchased: () => Promise<number>;
}

const ShoppingContext = createContext<ShoppingContextValue | null>(null);

export const ShoppingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, household, isTransitioningHousehold } = useHousehold();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [purchaseTransactions, setPurchaseTransactions] = useState<PurchaseTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user || !household?.id) {
      setItems([]);
      setPurchaseTransactions([]);
      setLoading(false);
      return;
    }

    if (isTransitioningHousehold) {
      return;
    }

    setLoading(true);
    const unsubItems = subscribeToShoppingItems(household.id, (nextItems) => {
      setItems(nextItems);
      setLoading(false);
    });
    const unsubTx = subscribeToPurchaseTransactions(household.id, (nextTx) => {
      setPurchaseTransactions(nextTx);
    });

    return () => {
      unsubItems();
      unsubTx();
    };
  }, [user, household?.id, isTransitioningHousehold]);

  const pendingItems = useMemo(
    () => items.filter((item) => item.status === 'pending'),
    [items]
  );

  const purchasedItems = useMemo(
    () => items.filter((item) => item.status === 'purchased'),
    [items]
  );

  const addManualItem = useCallback(
    async (input: ShoppingItemFormInput, options?: { mergeCompatible?: boolean }) => {
      if (!user || !household) {
        throw new Error('Join or create a household before adding shopping items.');
      }
      return addManualShoppingItemService({
        householdId: household.id,
        uid: user.uid,
        input,
        existingPendingIds: pendingItems.map((p) => p.id),
        mergeCompatible: options?.mergeCompatible ?? true,
      });
    },
    [user, household, pendingItems]
  );

  const addGeneratedItems = useCallback(
    async (
      entries: IncomingShoppingEntry[],
      options?: { skipIfSameRecipeAlreadyIncluded?: boolean }
    ) => {
      if (!user || !household) {
        throw new Error('Join or create a household before generating shopping items.');
      }
      return addOrMergeShoppingBatchService({
        householdId: household.id,
        uid: user.uid,
        entries,
        existingPendingIds: pendingItems.map((p) => p.id),
        skipIfSameRecipeAlreadyIncluded: options?.skipIfSameRecipeAlreadyIncluded ?? true,
      });
    },
    [user, household, pendingItems]
  );

  const editItem = useCallback(
    async (itemId: string, input: ShoppingItemFormInput) => {
      if (!user || !household) {
        throw new Error('Join or create a household before editing shopping items.');
      }
      await updateShoppingItemService({
        householdId: household.id,
        itemId,
        uid: user.uid,
        input,
      });
    },
    [user, household]
  );

  const confirmPurchase = useCallback(
    async (shoppingItem: ShoppingItem, purchaseInput: PurchaseConfirmInput) => {
      if (!user || !household) {
        throw new Error('Join or create a household before confirming purchases.');
      }
      return confirmShoppingPurchaseService({
        householdId: household.id,
        uid: user.uid,
        shoppingItem,
        purchaseInput,
      });
    },
    [user, household]
  );

  const restoreToPending = useCallback(
    async (itemId: string) => {
      if (!user || !household) {
        throw new Error('Join or create a household before updating shopping items.');
      }
      await restoreShoppingItemToPendingService({
        householdId: household.id,
        itemId,
        uid: user.uid,
      });
    },
    [user, household]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!household) {
        throw new Error('No active household.');
      }
      await deleteShoppingItemService({
        householdId: household.id,
        itemId,
      });
    },
    [household]
  );

  const removeItems = useCallback(
    async (itemIds: string[]) => {
      if (!household) {
        throw new Error('No active household.');
      }
      return deleteShoppingItemsBatchService({
        householdId: household.id,
        itemIds,
      });
    },
    [household]
  );

  const clearPurchased = useCallback(async () => {
    if (!household) {
      throw new Error('No active household.');
    }
    const ids = purchasedItems.map((item) => item.id);
    if (ids.length === 0) return 0;
    await clearPurchasedShoppingItemsService({
      householdId: household.id,
      itemIds: ids,
    });
    return ids.length;
  }, [household, purchasedItems]);

  const value: ShoppingContextValue = {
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
    removeItems,
    clearPurchased,
  };

  return <ShoppingContext.Provider value={value}>{children}</ShoppingContext.Provider>;
};

export function useShopping(): ShoppingContextValue {
  const ctx = useContext(ShoppingContext);
  if (!ctx) {
    throw new Error('useShopping must be used within ShoppingProvider.');
  }
  return ctx;
}
