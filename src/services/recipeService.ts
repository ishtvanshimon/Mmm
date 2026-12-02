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
  type DocumentData,
  type FieldValue,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import { roundQuantity } from '../lib/inventoryLogic';
import {
  generateCookingTransactionId,
  generateRecipeId,
  validateRecipeInput,
} from '../lib/recipeLogic';
import type {
  CookingBatchDeductionRecord,
  CookingTransaction,
  Recipe,
  RecipeFormInput,
  RecipeIngredient,
} from '../types/recipe';

export class RecipeServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeServiceError';
  }
}

function toMillis(value: unknown, fallback: number = Date.now()): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function mapRecipe(data: DocumentData): Recipe {
  const rawIngredients = Array.isArray(data.ingredients) ? data.ingredients : [];
  const ingredients: RecipeIngredient[] = rawIngredients.map((ing, idx) => ({
    id: ing.id ? String(ing.id) : `ing_${idx + 1}`,
    name: String(ing.name ?? ''),
    normalizedName: String(ing.normalizedName ?? ''),
    quantity: Number(ing.quantity ?? 0),
    unit: String(ing.unit ?? ''),
    ...(ing.notes ? { notes: String(ing.notes) } : {}),
    ...(ing.isMultiUse === true ? { isMultiUse: true } : {}),
  }));

  return {
    id: String(data.id),
    householdId: String(data.householdId),
    name: String(data.name),
    normalizedName: String(data.normalizedName),
    description: data.description ? String(data.description) : undefined,
    imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
    preparationTime: Number(data.preparationTime ?? 0),
    cookingTime: Number(data.cookingTime ?? 0),
    servings: Number(data.servings ?? 1),
    category: String(data.category ?? 'Other'),
    ingredients,
    instructions: Array.isArray(data.instructions) ? data.instructions.map(String) : [],
    tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
    createdByUid: String(data.createdByUid),
    updatedByUid: String(data.updatedByUid),
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

function mapCookingTransaction(data: DocumentData): CookingTransaction {
  const rawDeductions = Array.isArray(data.deductions) ? data.deductions : [];
  const deductions: CookingBatchDeductionRecord[] = rawDeductions.map((d) => ({
    itemId: String(d.itemId),
    productName: String(d.productName),
    unit: String(d.unit),
    deductedQuantity: Number(d.deductedQuantity ?? 0),
    remainingQuantity: Number(d.remainingQuantity ?? 0),
  }));

  return {
    id: String(data.id),
    householdId: String(data.householdId),
    recipeId: String(data.recipeId),
    recipeName: String(data.recipeName),
    servingsCooked: Number(data.servingsCooked ?? 1),
    deductions,
    cookedByUid: String(data.cookedByUid),
    createdAtMillis: toMillis(data.createdAt),
  };
}

export function subscribeToRecipes(
  householdId: string,
  onData: (recipes: Recipe[]) => void
): Unsubscribe {
  const path = `households/${householdId}/recipes`;
  const q = query(
    collection(db, 'households', householdId, 'recipes'),
    where('householdId', '==', householdId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapRecipe(d.data())));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToCookingTransactions(
  householdId: string,
  onData: (transactions: CookingTransaction[]) => void
): Unsubscribe {
  const path = `households/${householdId}/cookingTransactions`;
  const q = query(
    collection(db, 'households', householdId, 'cookingTransactions'),
    where('householdId', '==', householdId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapCookingTransaction(d.data()))
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addRecipe(params: {
  householdId: string;
  uid: string;
  input: RecipeFormInput;
}): Promise<string> {
  const validation = validateRecipeInput(params.input);
  if (!validation.valid || !validation.data) {
    throw new RecipeServiceError(validation.errors[0] ?? 'Invalid recipe details.');
  }

  const recipeId = generateRecipeId();
  const path = `households/${params.householdId}/recipes/${recipeId}`;
  const recipeRef = doc(db, 'households', params.householdId, 'recipes', recipeId);

  try {
    await setDoc(recipeRef, {
      id: recipeId,
      householdId: params.householdId,
      ...validation.data,
      createdByUid: params.uid,
      updatedByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return recipeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRecipe(params: {
  householdId: string;
  recipeId: string;
  uid: string;
  input: RecipeFormInput;
}): Promise<void> {
  const validation = validateRecipeInput(params.input);
  if (!validation.valid || !validation.data) {
    throw new RecipeServiceError(validation.errors[0] ?? 'Invalid recipe details.');
  }

  const path = `households/${params.householdId}/recipes/${params.recipeId}`;
  const recipeRef = doc(db, 'households', params.householdId, 'recipes', params.recipeId);
  const d = validation.data;

  const payload: Record<string, unknown | FieldValue> = {
    name: d.name,
    normalizedName: d.normalizedName,
    description: d.description ?? deleteField(),
    imageUrl: d.imageUrl ?? deleteField(),
    preparationTime: d.preparationTime,
    cookingTime: d.cookingTime,
    servings: d.servings,
    category: d.category,
    ingredients: d.ingredients,
    instructions: d.instructions,
    tags: d.tags && d.tags.length > 0 ? d.tags : deleteField(),
    updatedByUid: params.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(recipeRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicateRecipe(params: {
  householdId: string;
  uid: string;
  source: Recipe;
}): Promise<string> {
  const baseCopyName = `${params.source.name} (Copy)`;
  const copyName = baseCopyName.length <= 120 ? baseCopyName : `${params.source.name.slice(0, 113)} (Copy)`;

  return addRecipe({
    householdId: params.householdId,
    uid: params.uid,
    input: {
      name: copyName,
      description: params.source.description,
      imageUrl: params.source.imageUrl,
      preparationTime: params.source.preparationTime,
      cookingTime: params.source.cookingTime,
      servings: params.source.servings,
      category: params.source.category,
      ingredients: params.source.ingredients.map((ing) => ({
        id: ing.id,
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit,
        notes: ing.notes,
        isMultiUse: ing.isMultiUse,
      })),
      instructions: [...params.source.instructions],
      tags: params.source.tags ? [...params.source.tags] : undefined,
    },
  });
}

export async function deleteRecipe(params: {
  householdId: string;
  recipeId: string;
}): Promise<void> {
  const path = `households/${params.householdId}/recipes/${params.recipeId}`;
  const recipeRef = doc(db, 'households', params.householdId, 'recipes', params.recipeId);

  try {
    await deleteDoc(recipeRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function confirmRecipeCooking(params: {
  householdId: string;
  uid: string;
  recipe: Pick<Recipe, 'id' | 'name'>;
  servingsCooked: number;
  idempotencyKey?: string;
  plannedBatchDeductions: {
    itemId: string;
    productName: string;
    unit: string;
    totalDeducted: number;
  }[];
}): Promise<{ alreadyExecuted: boolean; transaction: CookingTransaction }> {
  const transactionId = params.idempotencyKey?.trim() || generateCookingTransactionId();
  const safeServings = Math.max(1, Math.min(100, Math.round(params.servingsCooked)));
  const txPath = `households/${params.householdId}/cookingTransactions/${transactionId}`;
  const txRef = doc(db, 'households', params.householdId, 'cookingTransactions', transactionId);

  try {
    return await runTransaction(db, async (tx) => {
      const existingTxSnap = await tx.get(txRef);
      if (existingTxSnap.exists()) {
        return {
          alreadyExecuted: true,
          transaction: mapCookingTransaction(existingTxSnap.data()),
        };
      }

      // Read all candidate inventory batches first before any writes
      const itemSnaps = await Promise.all(
        params.plannedBatchDeductions.map(async (plan) => {
          const ref = doc(db, 'households', params.householdId, 'inventoryItems', plan.itemId);
          const snap = await tx.get(ref);
          return { plan, ref, snap };
        })
      );

      const appliedDeductions: CookingBatchDeductionRecord[] = [];
      const pendingUpdates: {
        ref: ReturnType<typeof doc>;
        nextQty: number;
      }[] = [];

      for (const { plan, ref, snap } of itemSnaps) {
        if (!snap.exists()) continue;
        const data = snap.data();
        const currentQty = Number(data.quantity ?? 0);
        if (!Number.isFinite(currentQty) || currentQty <= 0) continue;

        const actualDeduct = roundQuantity(Math.min(currentQty, plan.totalDeducted));
        if (actualDeduct <= 0) continue;

        const nextQty = Math.max(0, roundQuantity(currentQty - actualDeduct));
        pendingUpdates.push({ ref, nextQty });
        appliedDeductions.push({
          itemId: plan.itemId,
          productName: String(data.productName ?? plan.productName),
          unit: String(data.unit ?? plan.unit),
          deductedQuantity: actualDeduct,
          remainingQuantity: nextQty,
        });
      }

      for (const update of pendingUpdates) {
        tx.update(update.ref, {
          quantity: update.nextQty,
          updatedByUid: params.uid,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(txRef, {
        id: transactionId,
        householdId: params.householdId,
        recipeId: params.recipe.id,
        recipeName: params.recipe.name,
        servingsCooked: safeServings,
        deductions: appliedDeductions,
        cookedByUid: params.uid,
        createdAt: serverTimestamp(),
      });

      return {
        alreadyExecuted: false,
        transaction: {
          id: transactionId,
          householdId: params.householdId,
          recipeId: params.recipe.id,
          recipeName: params.recipe.name,
          servingsCooked: safeServings,
          deductions: appliedDeductions,
          cookedByUid: params.uid,
          createdAtMillis: Date.now(),
        },
      };
    });
  } catch (error) {
    if (error instanceof RecipeServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, txPath);
  }
}
