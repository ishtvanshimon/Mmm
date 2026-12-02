import type { StorageLocation } from './inventory';
import type { IncompatibleBatchInfo, Recipe } from './recipe';

export type ShoppingItemStatus = 'pending' | 'purchased';

export type ShoppingSourceType = 'manual' | 'recipe' | 'low_stock';

export type ShoppingFilterView = 'pending' | 'purchased' | 'all';

export type ShoppingSortMode = 'category_asc' | 'name_asc';

export interface ShoppingItem {
  id: string;
  householdId: string;
  productName: string;
  normalizedProductName: string;
  quantity: number;
  unit: string;
  category: string;
  status: ShoppingItemStatus;
  sourceType: ShoppingSourceType;
  sourceRecipeIds?: string[];
  sourceRecipeNames?: string[];
  notes?: string;
  isMultiUse?: boolean;
  purchasedQuantity?: number;
  purchasedStorageLocation?: StorageLocation;
  purchasedExpirationDate?: string;
  inventoryItemId?: string;
  purchaseTransactionId?: string;
  purchasedByUid?: string;
  purchasedAtMillis?: number;
  createdByUid: string;
  updatedByUid: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface ShoppingItemFormInput {
  productName: string;
  quantity: number | string;
  unit: string;
  category: string;
  notes?: string;
  isMultiUse?: boolean;
}

export interface NormalizedShoppingItemPayload {
  productName: string;
  normalizedProductName: string;
  quantity: number;
  unit: string;
  category: string;
  notes?: string;
  isMultiUse?: boolean;
}

export interface ShoppingValidationResult {
  valid: boolean;
  errors: string[];
  data?: NormalizedShoppingItemPayload;
}

export interface RecipeShoppingSelection {
  recipe: Recipe;
  targetServings: number;
}

export interface GeneratedShoppingCandidate {
  key: string;
  normalizedName: string;
  productName: string;
  quantity: number;
  unit: string;
  category: string;
  totalRequired: number;
  availableInInventory: number;
  alreadyPendingQuantity: number;
  alreadyCoveredBySameRecipes: boolean;
  sourceType: 'recipe' | 'low_stock';
  sourceRecipeIds: string[];
  sourceRecipeNames: string[];
  hasIncompatibleInventory: boolean;
  incompatibleBatches: IncompatibleBatchInfo[];
}

export type MultiUseAvailabilityDecision = 'undecided' | 'available' | 'not_available';

export interface MultiUseShoppingCandidate {
  key: string;
  normalizedName: string;
  productName: string;
  quantity: number;
  unit: string;
  category: string;
  sourceRecipeIds: string[];
  sourceRecipeNames: string[];
  hasInventoryRecord: boolean;
  inventoryBatches: {
    itemId: string;
    productName: string;
    quantity: number;
    unit: string;
    storageLocation: StorageLocation;
  }[];
  matchingPendingItemIds: string[];
  alreadyOnShoppingList: boolean;
}

export interface PurchaseConfirmInput {
  shoppingItemId: string;
  idempotencyKey: string;
  purchasedQuantity: number | string;
  unit: string;
  storageLocation: StorageLocation;
  expirationDate?: string;
}

export interface PurchaseConfirmValidationResult {
  valid: boolean;
  errors: string[];
  data?: {
    purchasedQuantity: number;
    storageLocation: StorageLocation;
    expirationDate?: string;
  };
}

export interface PurchaseTransaction {
  id: string;
  householdId: string;
  shoppingItemId: string;
  inventoryItemId: string;
  productName: string;
  purchasedQuantity: number;
  unit: string;
  storageLocation: StorageLocation;
  expirationDate?: string;
  purchasedByUid: string;
  createdAtMillis: number;
}
