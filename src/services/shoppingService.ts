import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type FieldValue,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import {
  generateInventoryItemId,
  getLocalIsoDate,
  normalizeProductName,
  roundQuantity,
} from '../lib/inventoryLogic';
import {
  generatePurchaseTransactionId,
  generateShoppingItemId,
  planPendingShoppingMerge,
  validatePurchaseConfirmInput,
  validateShoppingItemInput,
} from '../lib/shoppingLogic';
import type { StorageLocation } from '../types/inventory';
import type {
  PurchaseConfirmInput,
  PurchaseTransaction,
  ShoppingItem,
  ShoppingItemFormInput,
  ShoppingItemStatus,
  ShoppingSourceType,
} from '../types/shopping';

export class ShoppingServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShoppingServiceError';
  }
}

function toMillis(value: unknown, fallback: number = Date.now()): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function mapShoppingItem(data: DocumentData): ShoppingItem {
  return {
    id: String(data.id),
    householdId: String(data.householdId),
    productName: String(data.productName),
    normalizedProductName: String(data.normalizedProductName),
    quantity: Number(data.quantity ?? 0),
    unit: String(data.unit),
    category: String(data.category ?? 'Other'),
    status: (data.status as ShoppingItemStatus) ?? 'pending',
    sourceType: (data.sourceType as ShoppingSourceType) ?? 'manual',
    sourceRecipeIds: Array.isArray(data.sourceRecipeIds)
      ? data.sourceRecipeIds.map(String)
      : undefined,
    sourceRecipeNames: Array.isArray(data.sourceRecipeNames)
      ? data.sourceRecipeNames.map(String)
      : undefined,
    notes: data.notes ? String(data.notes) : undefined,
    isMultiUse: data.isMultiUse === true ? true : undefined,
    purchasedQuantity:
      data.purchasedQuantity !== undefined ? Number(data.purchasedQuantity) : undefined,
    purchasedStorageLocation: data.purchasedStorageLocation
      ? (String(data.purchasedStorageLocation) as StorageLocation)
      : undefined,
    purchasedExpirationDate: data.purchasedExpirationDate
      ? String(data.purchasedExpirationDate)
      : undefined,
    inventoryItemId: data.inventoryItemId ? String(data.inventoryItemId) : undefined,
    purchaseTransactionId: data.purchaseTransactionId
      ? String(data.purchaseTransactionId)
      : undefined,
    purchasedByUid: data.purchasedByUid ? String(data.purchasedByUid) : undefined,
    purchasedAtMillis: data.purchasedAt ? toMillis(data.purchasedAt) : undefined,
    createdByUid: String(data.createdByUid),
    updatedByUid: String(data.updatedByUid),
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

function mapPurchaseTransaction(data: DocumentData): PurchaseTransaction {
  return {
    id: String(data.id),
    householdId: String(data.householdId),
    shoppingItemId: String(data.shoppingItemId),
    inventoryItemId: String(data.inventoryItemId),
    productName: String(data.productName),
    purchasedQuantity: Number(data.purchasedQuantity ?? 0),
    unit: String(data.unit),
    storageLocation: data.storageLocation as StorageLocation,
    expirationDate: data.expirationDate ? String(data.expirationDate) : undefined,
    purchasedByUid: String(data.purchasedByUid),
    createdAtMillis: toMillis(data.createdAt),
  };
}

export function subscribeToShoppingItems(
  householdId: string,
  onData: (items: ShoppingItem[]) => void
): Unsubscribe {
  const path = `households/${householdId}/shoppingItems`;
  const q = query(
    collection(db, 'households', householdId, 'shoppingItems'),
    where('householdId', '==', householdId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapShoppingItem(d.data())));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToPurchaseTransactions(
  householdId: string,
  onData: (transactions: PurchaseTransaction[]) => void
): Unsubscribe {
  const path = `households/${householdId}/purchaseTransactions`;
  const q = query(
    collection(db, 'households', householdId, 'purchaseTransactions'),
    where('householdId', '==', householdId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapPurchaseTransaction(d.data()))
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export interface IncomingShoppingEntry {
  productName: string;
  quantity: number;
  unit: string;
  category: string;
  sourceType: ShoppingSourceType;
  sourceRecipeIds?: string[];
  sourceRecipeNames?: string[];
  notes?: string;
  isMultiUse?: boolean;
}

export async function addManualShoppingItem(params: {
  householdId: string;
  uid: string;
  input: ShoppingItemFormInput;
  existingPendingIds?: string[];
  mergeCompatible?: boolean;
}): Promise<{ id: string; merged: boolean }> {
  const validation = validateShoppingItemInput(params.input);
  if (!validation.valid || !validation.data) {
    throw new ShoppingServiceError(validation.errors[0] ?? 'Invalid shopping item details.');
  }

  const d = validation.data;
  if (params.mergeCompatible && params.existingPendingIds && params.existingPendingIds.length > 0) {
    const res = await addOrMergeShoppingBatch({
      householdId: params.householdId,
      uid: params.uid,
      entries: [
        {
          productName: d.productName,
          quantity: d.quantity,
          unit: d.unit,
          category: d.category,
          sourceType: 'manual',
          notes: d.notes,
          isMultiUse: d.isMultiUse,
        },
      ],
      existingPendingIds: params.existingPendingIds,
      skipIfSameRecipeAlreadyIncluded: false,
    });
    return {
      id: res.affectedIds[0] ?? '',
      merged: res.updatedCount > 0,
    };
  }

  const itemId = generateShoppingItemId();
  const path = `households/${params.householdId}/shoppingItems/${itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'shoppingItems', itemId);

  try {
    await setDoc(itemRef, {
      id: itemId,
      householdId: params.householdId,
      ...d,
      status: 'pending',
      sourceType: 'manual',
      createdByUid: params.uid,
      updatedByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: itemId, merged: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addOrMergeShoppingBatch(params: {
  householdId: string;
  uid: string;
  entries: IncomingShoppingEntry[];
  existingPendingIds: string[];
  skipIfSameRecipeAlreadyIncluded?: boolean;
}): Promise<{ createdCount: number; updatedCount: number; affectedIds: string[] }> {
  if (params.entries.length === 0) {
    return { createdCount: 0, updatedCount: 0, affectedIds: [] };
  }

  const path = `households/${params.householdId}/shoppingItems`;

  try {
    return await runTransaction(db, async (tx) => {
      const candidateSnaps = await Promise.all(
        params.existingPendingIds.map(async (id) => {
          const ref = doc(db, 'households', params.householdId, 'shoppingItems', id);
          const snap = await tx.get(ref);
          return { id, ref, snap };
        })
      );

      const livePending: ShoppingItem[] = [];
      for (const { snap } of candidateSnaps) {
        if (!snap.exists()) continue;
        const mapped = mapShoppingItem(snap.data());
        if (mapped.status === 'pending') {
          livePending.push(mapped);
        }
      }

      const pendingUpdates = new Map<
        string,
        {
          quantity: number;
          unit: string;
          sourceRecipeIds: string[];
          sourceRecipeNames: string[];
          sourceType: ShoppingSourceType;
          isMultiUse?: boolean;
        }
      >();
      const pendingCreates: { id: string; payload: Record<string, unknown> }[] = [];
      const affectedIds: string[] = [];

      for (const entry of params.entries) {
        const cleanName = entry.productName.trim().replace(/\s+/g, ' ').slice(0, 120);
        const normalizedName = normalizeProductName(cleanName);
        const cleanUnit = entry.unit.trim().replace(/\s+/g, ' ').slice(0, 32);
        const cleanCategory = entry.category.trim().replace(/\s+/g, ' ').slice(0, 60) || 'Other';
        const cleanQty = roundQuantity(entry.quantity);

        if (!cleanName || !cleanUnit || !Number.isFinite(cleanQty) || cleanQty <= 0) {
          continue;
        }

        const plan = planPendingShoppingMerge(livePending, {
          normalizedName,
          quantity: cleanQty,
          unit: cleanUnit,
          sourceType: entry.sourceType,
          sourceRecipeIds: entry.sourceRecipeIds,
          sourceRecipeNames: entry.sourceRecipeNames,
          skipIfSameRecipeAlreadyIncluded: params.skipIfSameRecipeAlreadyIncluded ?? true,
        });

        if (plan.action === 'update' && plan.targetItemId) {
          const idx = livePending.findIndex((item) => item.id === plan.targetItemId);
          if (idx >= 0) {
            const current = livePending[idx];
            const nextSourceType: ShoppingSourceType =
              current.sourceType === 'recipe' || entry.sourceType === 'recipe'
                ? 'recipe'
                : current.sourceType;
            const nextIsMultiUse = Boolean(current.isMultiUse || entry.isMultiUse);
            livePending[idx] = {
              ...current,
              quantity: plan.mergedQuantity,
              unit: plan.mergedUnit,
              sourceType: nextSourceType,
              sourceRecipeIds: plan.mergedSourceRecipeIds,
              sourceRecipeNames: plan.mergedSourceRecipeNames,
              ...(nextIsMultiUse ? { isMultiUse: true } : {}),
            };

            const existingCreate = pendingCreates.find((c) => c.id === plan.targetItemId);
            if (existingCreate) {
              existingCreate.payload.quantity = plan.mergedQuantity;
              existingCreate.payload.unit = plan.mergedUnit;
              existingCreate.payload.sourceType = nextSourceType;
              if (nextIsMultiUse) {
                existingCreate.payload.isMultiUse = true;
              }
              if (plan.mergedSourceRecipeIds.length > 0) {
                existingCreate.payload.sourceRecipeIds = plan.mergedSourceRecipeIds;
                existingCreate.payload.sourceRecipeNames = plan.mergedSourceRecipeNames;
              }
            } else {
              pendingUpdates.set(plan.targetItemId, {
                quantity: plan.mergedQuantity,
                unit: plan.mergedUnit,
                sourceRecipeIds: plan.mergedSourceRecipeIds,
                sourceRecipeNames: plan.mergedSourceRecipeNames,
                sourceType: nextSourceType,
                ...(nextIsMultiUse ? { isMultiUse: true } : {}),
              });
            }
            affectedIds.push(plan.targetItemId);
          }
        } else {
          const newId = generateShoppingItemId();
          const sourceRecipeIds = plan.mergedSourceRecipeIds;
          const sourceRecipeNames = plan.mergedSourceRecipeNames;
          const notes = entry.notes?.trim().replace(/\s+/g, ' ').slice(0, 300) || undefined;

          const newPayload: Record<string, unknown> = {
            id: newId,
            householdId: params.householdId,
            productName: cleanName,
            normalizedProductName: normalizedName,
            quantity: plan.mergedQuantity,
            unit: plan.mergedUnit,
            category: cleanCategory,
            status: 'pending',
            sourceType: entry.sourceType,
            ...(sourceRecipeIds.length > 0 ? { sourceRecipeIds } : {}),
            ...(sourceRecipeNames.length > 0 ? { sourceRecipeNames } : {}),
            ...(notes ? { notes } : {}),
            ...(entry.isMultiUse ? { isMultiUse: true } : {}),
            createdByUid: params.uid,
            updatedByUid: params.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          pendingCreates.push({ id: newId, payload: newPayload });
          livePending.push({
            id: newId,
            householdId: params.householdId,
            productName: cleanName,
            normalizedProductName: normalizedName,
            quantity: plan.mergedQuantity,
            unit: plan.mergedUnit,
            category: cleanCategory,
            status: 'pending',
            sourceType: entry.sourceType,
            sourceRecipeIds,
            sourceRecipeNames,
            notes,
            ...(entry.isMultiUse ? { isMultiUse: true } : {}),
            createdByUid: params.uid,
            updatedByUid: params.uid,
            createdAtMillis: Date.now(),
            updatedAtMillis: Date.now(),
          });
          affectedIds.push(newId);
        }
      }

      for (const [targetId, patch] of pendingUpdates.entries()) {
        const ref = doc(db, 'households', params.householdId, 'shoppingItems', targetId);
        tx.update(ref, {
          quantity: patch.quantity,
          unit: patch.unit,
          sourceType: patch.sourceType,
          ...(patch.sourceRecipeIds.length > 0 ? { sourceRecipeIds: patch.sourceRecipeIds } : {}),
          ...(patch.sourceRecipeNames.length > 0
            ? { sourceRecipeNames: patch.sourceRecipeNames }
            : {}),
          ...(patch.isMultiUse ? { isMultiUse: true } : {}),
          updatedByUid: params.uid,
          updatedAt: serverTimestamp(),
        });
      }

      for (const createItem of pendingCreates) {
        const ref = doc(db, 'households', params.householdId, 'shoppingItems', createItem.id);
        tx.set(ref, createItem.payload);
      }

      return {
        createdCount: pendingCreates.length,
        updatedCount: pendingUpdates.size,
        affectedIds: Array.from(new Set(affectedIds)),
      };
    });
  } catch (error) {
    if (error instanceof ShoppingServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateShoppingItem(params: {
  householdId: string;
  itemId: string;
  uid: string;
  input: ShoppingItemFormInput;
}): Promise<void> {
  const validation = validateShoppingItemInput(params.input);
  if (!validation.valid || !validation.data) {
    throw new ShoppingServiceError(validation.errors[0] ?? 'Invalid shopping item details.');
  }

  const d = validation.data;
  const path = `households/${params.householdId}/shoppingItems/${params.itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'shoppingItems', params.itemId);

  const payload: Record<string, string | number | boolean | FieldValue> = {
    productName: d.productName,
    normalizedProductName: d.normalizedProductName,
    quantity: d.quantity,
    unit: d.unit,
    category: d.category,
    notes: d.notes ?? deleteField(),
    isMultiUse: d.isMultiUse ? true : deleteField(),
    updatedByUid: params.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(itemRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function confirmShoppingPurchase(params: {
  householdId: string;
  uid: string;
  shoppingItem: ShoppingItem;
  purchaseInput: PurchaseConfirmInput;
}): Promise<{ alreadyExecuted: boolean; transaction: PurchaseTransaction }> {
  const validation = validatePurchaseConfirmInput(params.purchaseInput);
  if (!validation.valid || !validation.data) {
    throw new ShoppingServiceError(validation.errors[0] ?? 'Invalid purchase confirmation details.');
  }

  const d = validation.data;
  const transactionId =
    params.purchaseInput.idempotencyKey.trim() || generatePurchaseTransactionId();
  const txPath = `households/${params.householdId}/purchaseTransactions/${transactionId}`;
  const txRef = doc(db, 'households', params.householdId, 'purchaseTransactions', transactionId);
  const shoppingRef = doc(
    db,
    'households',
    params.householdId,
    'shoppingItems',
    params.shoppingItem.id
  );

  try {
    return await runTransaction(db, async (tx) => {
      const existingTxSnap = await tx.get(txRef);
      if (existingTxSnap.exists()) {
        return {
          alreadyExecuted: true,
          transaction: mapPurchaseTransaction(existingTxSnap.data()),
        };
      }

      const shoppingSnap = await tx.get(shoppingRef);
      if (!shoppingSnap.exists()) {
        throw new ShoppingServiceError('This shopping item no longer exists.');
      }

      const currentShopping = mapShoppingItem(shoppingSnap.data());
      if (currentShopping.status === 'purchased') {
        if (currentShopping.purchaseTransactionId) {
          const prevTxRef = doc(
            db,
            'households',
            params.householdId,
            'purchaseTransactions',
            currentShopping.purchaseTransactionId
          );
          const prevTxSnap = await tx.get(prevTxRef);
          if (prevTxSnap.exists()) {
            return {
              alreadyExecuted: true,
              transaction: mapPurchaseTransaction(prevTxSnap.data()),
            };
          }
        }
        throw new ShoppingServiceError('This item was already marked as purchased.');
      }

      const inventoryItemId = generateInventoryItemId();
      const inventoryRef = doc(
        db,
        'households',
        params.householdId,
        'inventoryItems',
        inventoryItemId
      );
      const purchaseDate = getLocalIsoDate();

      tx.set(inventoryRef, {
        id: inventoryItemId,
        householdId: params.householdId,
        productName: currentShopping.productName,
        normalizedProductName: currentShopping.normalizedProductName,
        category: currentShopping.category || 'Other',
        quantity: d.purchasedQuantity,
        unit: currentShopping.unit,
        storageLocation: d.storageLocation,
        purchaseDate,
        ...(d.expirationDate ? { expirationDate: d.expirationDate } : {}),
        ...(currentShopping.notes ? { notes: currentShopping.notes } : {}),
        ...(currentShopping.isMultiUse ? { isMultiUse: true } : {}),
        createdByUid: params.uid,
        updatedByUid: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(shoppingRef, {
        status: 'purchased',
        purchasedQuantity: d.purchasedQuantity,
        purchasedStorageLocation: d.storageLocation,
        ...(d.expirationDate ? { purchasedExpirationDate: d.expirationDate } : {}),
        inventoryItemId,
        purchaseTransactionId: transactionId,
        purchasedByUid: params.uid,
        purchasedAt: serverTimestamp(),
        updatedByUid: params.uid,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        id: transactionId,
        householdId: params.householdId,
        shoppingItemId: currentShopping.id,
        inventoryItemId,
        productName: currentShopping.productName,
        purchasedQuantity: d.purchasedQuantity,
        unit: currentShopping.unit,
        storageLocation: d.storageLocation,
        ...(d.expirationDate ? { expirationDate: d.expirationDate } : {}),
        purchasedByUid: params.uid,
        createdAt: serverTimestamp(),
      });

      return {
        alreadyExecuted: false,
        transaction: {
          id: transactionId,
          householdId: params.householdId,
          shoppingItemId: currentShopping.id,
          inventoryItemId,
          productName: currentShopping.productName,
          purchasedQuantity: d.purchasedQuantity,
          unit: currentShopping.unit,
          storageLocation: d.storageLocation,
          ...(d.expirationDate ? { expirationDate: d.expirationDate } : {}),
          purchasedByUid: params.uid,
          createdAtMillis: Date.now(),
        },
      };
    });
  } catch (error) {
    if (error instanceof ShoppingServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, txPath);
  }
}

export async function restoreShoppingItemToPending(params: {
  householdId: string;
  itemId: string;
  uid: string;
}): Promise<void> {
  const path = `households/${params.householdId}/shoppingItems/${params.itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'shoppingItems', params.itemId);

  try {
    await updateDoc(itemRef, {
      status: 'pending',
      purchasedQuantity: deleteField(),
      purchasedStorageLocation: deleteField(),
      purchasedExpirationDate: deleteField(),
      inventoryItemId: deleteField(),
      purchaseTransactionId: deleteField(),
      purchasedByUid: deleteField(),
      purchasedAt: deleteField(),
      updatedByUid: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteShoppingItem(params: {
  householdId: string;
  itemId: string;
}): Promise<void> {
  const path = `households/${params.householdId}/shoppingItems/${params.itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'shoppingItems', params.itemId);

  try {
    await deleteDoc(itemRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteShoppingItemsBatch(params: {
  householdId: string;
  itemIds: string[];
}): Promise<number> {
  const uniqueIds = Array.from(new Set(params.itemIds)).filter((id) => id.trim().length > 0);
  if (uniqueIds.length === 0) return 0;
  const path = `households/${params.householdId}/shoppingItems`;

  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = uniqueIds.slice(i, i + chunkSize);
      for (const id of chunk) {
        const ref = doc(db, 'households', params.householdId, 'shoppingItems', id);
        batch.delete(ref);
      }
      await batch.commit();
    }
    return uniqueIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearPurchasedShoppingItems(params: {
  householdId: string;
  itemIds: string[];
}): Promise<void> {
  await deleteShoppingItemsBatch(params);
}
