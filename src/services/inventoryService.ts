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
  roundQuantity,
  validateInventoryInput,
} from '../lib/inventoryLogic';
import type {
  InventoryFormInput,
  InventoryItem,
  StorageLocation,
} from '../types/inventory';

export class InventoryServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryServiceError';
  }
}

function toMillis(value: unknown, fallback: number = Date.now()): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function mapInventoryItem(data: DocumentData): InventoryItem {
  return {
    id: String(data.id),
    householdId: String(data.householdId),
    productName: String(data.productName),
    normalizedProductName: String(data.normalizedProductName),
    category: String(data.category),
    quantity: Number(data.quantity ?? 0),
    unit: String(data.unit),
    storageLocation: data.storageLocation as StorageLocation,
    expirationDate: data.expirationDate ? String(data.expirationDate) : undefined,
    purchaseDate: data.purchaseDate ? String(data.purchaseDate) : undefined,
    minimumStock: data.minimumStock !== undefined ? Number(data.minimumStock) : undefined,
    barcode: data.barcode ? String(data.barcode) : undefined,
    brand: data.brand ? String(data.brand) : undefined,
    imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
    notes: data.notes ? String(data.notes) : undefined,
    isMultiUse: data.isMultiUse === true ? true : undefined,
    createdByUid: String(data.createdByUid),
    updatedByUid: String(data.updatedByUid),
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

export function subscribeToInventory(
  householdId: string,
  onData: (items: InventoryItem[]) => void
): Unsubscribe {
  const path = `households/${householdId}/inventoryItems`;
  const q = query(
    collection(db, 'households', householdId, 'inventoryItems'),
    where('householdId', '==', householdId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapInventoryItem(d.data())));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addInventoryBatch(params: {
  householdId: string;
  uid: string;
  input: InventoryFormInput;
}): Promise<string> {
  const validation = validateInventoryInput(params.input, { allowZeroQuantity: false });
  if (!validation.valid || !validation.data) {
    throw new InventoryServiceError(validation.errors[0] ?? 'Invalid ingredient details.');
  }

  const itemId = generateInventoryItemId();
  const path = `households/${params.householdId}/inventoryItems/${itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'inventoryItems', itemId);

  try {
    await setDoc(itemRef, {
      id: itemId,
      householdId: params.householdId,
      ...validation.data,
      createdByUid: params.uid,
      updatedByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateInventoryBatch(params: {
  householdId: string;
  itemId: string;
  uid: string;
  input: InventoryFormInput;
}): Promise<void> {
  const validation = validateInventoryInput(params.input, { allowZeroQuantity: true });
  if (!validation.valid || !validation.data) {
    throw new InventoryServiceError(validation.errors[0] ?? 'Invalid ingredient details.');
  }

  const path = `households/${params.householdId}/inventoryItems/${params.itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'inventoryItems', params.itemId);
  const d = validation.data;

  const payload: Record<string, string | number | boolean | FieldValue> = {
    productName: d.productName,
    normalizedProductName: d.normalizedProductName,
    category: d.category,
    quantity: d.quantity,
    unit: d.unit,
    storageLocation: d.storageLocation,
    expirationDate: d.expirationDate ?? deleteField(),
    purchaseDate: d.purchaseDate ?? deleteField(),
    minimumStock: d.minimumStock !== undefined ? d.minimumStock : deleteField(),
    barcode: d.barcode ?? deleteField(),
    brand: d.brand ?? deleteField(),
    imageUrl: d.imageUrl ?? deleteField(),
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

export async function adjustInventoryBatchQuantity(params: {
  householdId: string;
  itemId: string;
  uid: string;
  delta?: number;
  nextStorageLocation?: StorageLocation;
}): Promise<number> {
  const path = `households/${params.householdId}/inventoryItems/${params.itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'inventoryItems', params.itemId);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      if (!snap.exists()) {
        throw new InventoryServiceError('This inventory batch no longer exists.');
      }

      const currentQty = Number(snap.data().quantity ?? 0);
      const nextQty =
        params.delta !== undefined ? roundQuantity(currentQty + params.delta) : currentQty;

      if (!Number.isFinite(nextQty) || nextQty < 0) {
        throw new InventoryServiceError('Quantity cannot be negative.');
      }

      const updates: Record<string, string | number | FieldValue> = {
        quantity: nextQty,
        updatedByUid: params.uid,
        updatedAt: serverTimestamp(),
      };
      if (params.nextStorageLocation) {
        updates.storageLocation = params.nextStorageLocation;
      }

      tx.update(itemRef, updates);
      return nextQty;
    });
  } catch (error) {
    if (error instanceof InventoryServiceError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInventoryBatch(params: {
  householdId: string;
  itemId: string;
}): Promise<void> {
  const path = `households/${params.householdId}/inventoryItems/${params.itemId}`;
  const itemRef = doc(db, 'households', params.householdId, 'inventoryItems', params.itemId);

  try {
    await deleteDoc(itemRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteInventoryBatches(params: {
  householdId: string;
  itemIds: string[];
}): Promise<number> {
  const uniqueIds = Array.from(new Set(params.itemIds)).filter((id) => id.trim().length > 0);
  if (uniqueIds.length === 0) return 0;

  const path = `households/${params.householdId}/inventoryItems`;

  try {
    const chunkSize = 400;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = uniqueIds.slice(i, i + chunkSize);
      for (const id of chunk) {
        const ref = doc(db, 'households', params.householdId, 'inventoryItems', id);
        batch.delete(ref);
      }
      await batch.commit();
    }
    return uniqueIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
