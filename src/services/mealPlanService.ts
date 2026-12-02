import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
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
  buildMealPlanSlotId,
  sortMealPlanSlotsChronologically,
  validateMealPlanSlotInput,
} from '../lib/mealPlanLogic';
import {
  DAYS_OF_WEEK,
  MEAL_TYPES,
  type DayOfWeek,
  type MealPlanSlot,
  type MealPlanSlotFormInput,
  type MealType,
} from '../types/mealPlan';

export class MealPlanServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MealPlanServiceError';
  }
}

function toMillis(value: unknown, fallback: number = Date.now()): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function toOptionalMillis(value: unknown): number | undefined {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return undefined;
}

function mapMealPlanSlot(data: DocumentData): MealPlanSlot {
  const rawDay = String(data.dayOfWeek ?? 'mon');
  const dayOfWeek: DayOfWeek = DAYS_OF_WEEK.includes(rawDay as DayOfWeek)
    ? (rawDay as DayOfWeek)
    : 'mon';

  const rawMealType = String(data.mealType ?? 'dinner');
  const mealType: MealType = MEAL_TYPES.includes(rawMealType as MealType)
    ? (rawMealType as MealType)
    : 'dinner';

  return {
    id: String(data.id),
    householdId: String(data.householdId),
    weekStartDate: String(data.weekStartDate),
    dayOfWeek,
    mealType,
    mealTitle: String(data.mealTitle ?? ''),
    recipeId: data.recipeId ? String(data.recipeId) : undefined,
    servings: Number(data.servings ?? 1),
    notes: data.notes ? String(data.notes) : undefined,
    cookedAtMillis: toOptionalMillis(data.cookedAt),
    cookingTransactionId: data.cookingTransactionId
      ? String(data.cookingTransactionId)
      : undefined,
    createdByUid: String(data.createdByUid),
    updatedByUid: String(data.updatedByUid),
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

export function subscribeToMealPlans(
  householdId: string,
  onData: (slots: MealPlanSlot[]) => void
): Unsubscribe {
  const path = `households/${householdId}/mealPlans`;
  const q = query(
    collection(db, 'households', householdId, 'mealPlans'),
    where('householdId', '==', householdId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const mapped = snapshot.docs.map((d) => mapMealPlanSlot(d.data()));
      onData(sortMealPlanSlotsChronologically(mapped));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveMealPlanSlot(params: {
  householdId: string;
  uid: string;
  input: MealPlanSlotFormInput;
}): Promise<string> {
  const validation = validateMealPlanSlotInput(params.input);
  if (!validation.valid || !validation.data) {
    throw new MealPlanServiceError(validation.errors[0] ?? 'Invalid meal plan details.');
  }

  const d = validation.data;
  const slotId = buildMealPlanSlotId(d.weekStartDate, d.dayOfWeek, d.mealType);
  const path = `households/${params.householdId}/mealPlans/${slotId}`;
  const slotRef = doc(db, 'households', params.householdId, 'mealPlans', slotId);

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(slotRef);
      if (existingSnap.exists()) {
        const updatePayload: Record<string, unknown | FieldValue> = {
          mealTitle: d.mealTitle,
          recipeId: d.recipeId ?? deleteField(),
          servings: d.servings,
          notes: d.notes ?? deleteField(),
          updatedByUid: params.uid,
          updatedAt: serverTimestamp(),
        };
        tx.update(slotRef, updatePayload);
      } else {
        tx.set(slotRef, {
          id: slotId,
          householdId: params.householdId,
          weekStartDate: d.weekStartDate,
          dayOfWeek: d.dayOfWeek,
          mealType: d.mealType,
          mealTitle: d.mealTitle,
          ...(d.recipeId ? { recipeId: d.recipeId } : {}),
          servings: d.servings,
          ...(d.notes ? { notes: d.notes } : {}),
          createdByUid: params.uid,
          updatedByUid: params.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    return slotId;
  } catch (error) {
    if (error instanceof MealPlanServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMealPlanServings(params: {
  householdId: string;
  slotId: string;
  uid: string;
  servings: number;
}): Promise<void> {
  const safeServings = Math.round(params.servings);
  if (!Number.isInteger(safeServings) || safeServings < 1 || safeServings > 100) {
    throw new MealPlanServiceError('Servings must be a whole number between 1 and 100.');
  }

  const path = `households/${params.householdId}/mealPlans/${params.slotId}`;
  const slotRef = doc(db, 'households', params.householdId, 'mealPlans', params.slotId);

  try {
    await updateDoc(slotRef, {
      servings: safeServings,
      updatedByUid: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markMealPlanSlotCooked(params: {
  householdId: string;
  slotId: string;
  uid: string;
  cookingTransactionId: string;
}): Promise<void> {
  const path = `households/${params.householdId}/mealPlans/${params.slotId}`;
  const slotRef = doc(db, 'households', params.householdId, 'mealPlans', params.slotId);

  try {
    await updateDoc(slotRef, {
      cookedAt: serverTimestamp(),
      cookingTransactionId: params.cookingTransactionId,
      updatedByUid: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearMealPlanSlotCooked(params: {
  householdId: string;
  slotId: string;
  uid: string;
}): Promise<void> {
  const path = `households/${params.householdId}/mealPlans/${params.slotId}`;
  const slotRef = doc(db, 'households', params.householdId, 'mealPlans', params.slotId);

  try {
    await updateDoc(slotRef, {
      cookedAt: deleteField(),
      cookingTransactionId: deleteField(),
      updatedByUid: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMealPlanSlot(params: {
  householdId: string;
  slotId: string;
}): Promise<void> {
  const path = `households/${params.householdId}/mealPlans/${params.slotId}`;
  const slotRef = doc(db, 'households', params.householdId, 'mealPlans', params.slotId);

  try {
    await deleteDoc(slotRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearMealPlanWeek(params: {
  householdId: string;
  slotIds: string[];
}): Promise<number> {
  if (params.slotIds.length === 0) return 0;
  const path = `households/${params.householdId}/mealPlans`;

  try {
    const batch = writeBatch(db);
    for (const slotId of params.slotIds) {
      batch.delete(doc(db, 'households', params.householdId, 'mealPlans', slotId));
    }
    await batch.commit();
    return params.slotIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function copyMealPlanWeek(params: {
  householdId: string;
  uid: string;
  sourceSlots: MealPlanSlot[];
  targetWeekStartDate: string;
}): Promise<{ copiedCount: number; skippedCookedCount: number }> {
  if (params.sourceSlots.length === 0) {
    return { copiedCount: 0, skippedCookedCount: 0 };
  }

  const validatedPayloads = params.sourceSlots.map((slot) => {
    const res = validateMealPlanSlotInput({
      weekStartDate: params.targetWeekStartDate,
      dayOfWeek: slot.dayOfWeek,
      mealType: slot.mealType,
      mealTitle: slot.mealTitle,
      recipeId: slot.recipeId,
      servings: slot.servings,
      notes: slot.notes,
    });
    if (!res.valid || !res.data) {
      throw new MealPlanServiceError(res.errors[0] ?? 'Cannot copy invalid meal plan slot.');
    }
    return res.data;
  });

  const path = `households/${params.householdId}/mealPlans`;

  try {
    return await runTransaction(db, async (tx) => {
      const targetSnaps = await Promise.all(
        validatedPayloads.map(async (d) => {
          const slotId = buildMealPlanSlotId(d.weekStartDate, d.dayOfWeek, d.mealType);
          const ref = doc(db, 'households', params.householdId, 'mealPlans', slotId);
          const snap = await tx.get(ref);
          return { d, slotId, ref, snap };
        })
      );

      let copiedCount = 0;
      let skippedCookedCount = 0;

      for (const { d, slotId, ref, snap } of targetSnaps) {
        if (snap.exists()) {
          const existingData = snap.data();
          if (existingData.cookedAt) {
            skippedCookedCount += 1;
            continue;
          }
          tx.update(ref, {
            mealTitle: d.mealTitle,
            recipeId: d.recipeId ?? deleteField(),
            servings: d.servings,
            notes: d.notes ?? deleteField(),
            updatedByUid: params.uid,
            updatedAt: serverTimestamp(),
          });
          copiedCount += 1;
        } else {
          tx.set(ref, {
            id: slotId,
            householdId: params.householdId,
            weekStartDate: d.weekStartDate,
            dayOfWeek: d.dayOfWeek,
            mealType: d.mealType,
            mealTitle: d.mealTitle,
            ...(d.recipeId ? { recipeId: d.recipeId } : {}),
            servings: d.servings,
            ...(d.notes ? { notes: d.notes } : {}),
            createdByUid: params.uid,
            updatedByUid: params.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          copiedCount += 1;
        }
      }

      return { copiedCount, skippedCookedCount };
    });
  } catch (error) {
    if (error instanceof MealPlanServiceError) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
