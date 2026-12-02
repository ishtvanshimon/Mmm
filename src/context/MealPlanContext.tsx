import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  clearMealPlanSlotCooked as clearMealPlanSlotCookedService,
  clearMealPlanWeek as clearMealPlanWeekService,
  copyMealPlanWeek as copyMealPlanWeekService,
  deleteMealPlanSlot as deleteMealPlanSlotService,
  markMealPlanSlotCooked as markMealPlanSlotCookedService,
  saveMealPlanSlot as saveMealPlanSlotService,
  subscribeToMealPlans,
  updateMealPlanServings as updateMealPlanServingsService,
} from '../services/mealPlanService';
import type { MealPlanSlot, MealPlanSlotFormInput } from '../types/mealPlan';
import { useHousehold } from './HouseholdContext';

interface MealPlanContextValue {
  slots: MealPlanSlot[];
  loading: boolean;
  getSlotsForWeek: (weekStartDate: string) => MealPlanSlot[];
  saveSlot: (input: MealPlanSlotFormInput) => Promise<string>;
  adjustSlotServings: (slotId: string, servings: number) => Promise<void>;
  markSlotCooked: (slotId: string, cookingTransactionId: string) => Promise<void>;
  resetSlotCooked: (slotId: string) => Promise<void>;
  removeSlot: (slotId: string) => Promise<void>;
  clearWeek: (weekSlots: MealPlanSlot[]) => Promise<number>;
  copyWeek: (
    sourceSlots: MealPlanSlot[],
    targetWeekStartDate: string
  ) => Promise<{ copiedCount: number; skippedCookedCount: number }>;
}

const MealPlanContext = createContext<MealPlanContextValue | null>(null);

export const MealPlanProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, household, isTransitioningHousehold } = useHousehold();
  const [slots, setSlots] = useState<MealPlanSlot[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user || !household?.id) {
      setSlots([]);
      setLoading(false);
      return;
    }

    if (isTransitioningHousehold) {
      return;
    }

    setLoading(true);
    const unsub = subscribeToMealPlans(household.id, (nextSlots) => {
      setSlots(nextSlots);
      setLoading(false);
    });

    return () => {
      unsub();
    };
  }, [user, household?.id, isTransitioningHousehold]);

  const slotsByWeek = useMemo(() => {
    const grouped = new Map<string, MealPlanSlot[]>();
    for (const slot of slots) {
      const list = grouped.get(slot.weekStartDate) ?? [];
      list.push(slot);
      grouped.set(slot.weekStartDate, list);
    }
    return grouped;
  }, [slots]);

  const getSlotsForWeek = useCallback(
    (weekStartDate: string) => slotsByWeek.get(weekStartDate) ?? [],
    [slotsByWeek]
  );

  const saveSlot = useCallback(
    async (input: MealPlanSlotFormInput) => {
      if (!user || !household) {
        throw new Error('Join or create a household before planning meals.');
      }
      return saveMealPlanSlotService({
        householdId: household.id,
        uid: user.uid,
        input,
      });
    },
    [user, household]
  );

  const adjustSlotServings = useCallback(
    async (slotId: string, servings: number) => {
      if (!user || !household) {
        throw new Error('Join or create a household before updating servings.');
      }
      await updateMealPlanServingsService({
        householdId: household.id,
        slotId,
        uid: user.uid,
        servings,
      });
    },
    [user, household]
  );

  const markSlotCooked = useCallback(
    async (slotId: string, cookingTransactionId: string) => {
      if (!user || !household) {
        throw new Error('No active household.');
      }
      await markMealPlanSlotCookedService({
        householdId: household.id,
        slotId,
        uid: user.uid,
        cookingTransactionId,
      });
    },
    [user, household]
  );

  const resetSlotCooked = useCallback(
    async (slotId: string) => {
      if (!user || !household) {
        throw new Error('No active household.');
      }
      await clearMealPlanSlotCookedService({
        householdId: household.id,
        slotId,
        uid: user.uid,
      });
    },
    [user, household]
  );

  const removeSlot = useCallback(
    async (slotId: string) => {
      if (!household) {
        throw new Error('No active household.');
      }
      await deleteMealPlanSlotService({
        householdId: household.id,
        slotId,
      });
    },
    [household]
  );

  const clearWeek = useCallback(
    async (weekSlots: MealPlanSlot[]) => {
      if (!household) {
        throw new Error('No active household.');
      }
      return clearMealPlanWeekService({
        householdId: household.id,
        slotIds: weekSlots.map((s) => s.id),
      });
    },
    [household]
  );

  const copyWeek = useCallback(
    async (sourceSlots: MealPlanSlot[], targetWeekStartDate: string) => {
      if (!user || !household) {
        throw new Error('Join or create a household before copying a meal plan.');
      }
      return copyMealPlanWeekService({
        householdId: household.id,
        uid: user.uid,
        sourceSlots,
        targetWeekStartDate,
      });
    },
    [user, household]
  );

  const value: MealPlanContextValue = {
    slots,
    loading,
    getSlotsForWeek,
    saveSlot,
    adjustSlotServings,
    markSlotCooked,
    resetSlotCooked,
    removeSlot,
    clearWeek,
    copyWeek,
  };

  return <MealPlanContext.Provider value={value}>{children}</MealPlanContext.Provider>;
};

export function useMealPlan(): MealPlanContextValue {
  const ctx = useContext(MealPlanContext);
  if (!ctx) {
    throw new Error('useMealPlan must be used within MealPlanProvider.');
  }
  return ctx;
}
