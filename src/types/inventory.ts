export const INVENTORY_CATEGORIES = [
  'Fruits',
  'Vegetables',
  'Meat',
  'Fish and Seafood',
  'Dairy',
  'Eggs',
  'Bakery',
  'Grains and Pasta',
  'Canned Goods',
  'Frozen Food',
  'Spices and Herbs',
  'Oils and Sauces',
  'Snacks',
  'Beverages',
  'Other',
] as const;

export const STORAGE_LOCATIONS = ['Fridge', 'Freezer', 'Pantry / Cupboard'] as const;

export type StorageLocation = (typeof STORAGE_LOCATIONS)[number];

export const METRIC_UNITS = ['g', 'kg', 'ml', 'L', 'pcs'] as const;

export const COOKING_UNITS = [
  'tbsp',
  'tsp',
  'cups',
  'handfuls',
  'pinch',
  'clove',
  'slice',
  'package',
] as const;

export const ALL_DEFAULT_UNITS = [...METRIC_UNITS, ...COOKING_UNITS] as const;

export type ExpirationStatus = 'expired' | 'today' | 'soon_3' | 'soon_7' | 'fresh' | 'none';

export type InventoryFilterView =
  | 'all'
  | 'has_expiration'
  | 'expiring_today'
  | 'expiring_3'
  | 'expiring_7'
  | 'expired'
  | 'no_expiration'
  | 'low_stock';

export type InventorySortMode = 'expiration_asc' | 'name_asc';

export interface InventoryItem {
  id: string;
  householdId: string;
  productName: string;
  normalizedProductName: string;
  category: string;
  quantity: number;
  unit: string;
  storageLocation: StorageLocation;
  expirationDate?: string;
  purchaseDate?: string;
  minimumStock?: number;
  barcode?: string;
  brand?: string;
  imageUrl?: string;
  notes?: string;
  isMultiUse?: boolean;
  createdByUid: string;
  updatedByUid: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface InventoryFormInput {
  productName: string;
  category: string;
  quantity: number | string;
  unit: string;
  storageLocation: StorageLocation;
  expirationDate?: string;
  purchaseDate?: string;
  minimumStock?: number | string;
  barcode?: string;
  brand?: string;
  imageUrl?: string;
  notes?: string;
  isMultiUse?: boolean;
}

export interface NormalizedInventoryPayload {
  productName: string;
  normalizedProductName: string;
  category: string;
  quantity: number;
  unit: string;
  storageLocation: StorageLocation;
  expirationDate?: string;
  purchaseDate?: string;
  minimumStock?: number;
  barcode?: string;
  brand?: string;
  imageUrl?: string;
  notes?: string;
  isMultiUse?: boolean;
}

export interface InventoryValidationResult {
  valid: boolean;
  errors: string[];
  data?: NormalizedInventoryPayload;
}

export interface InventorySummary {
  totalItems: number;
  fridgeCount: number;
  freezerCount: number;
  pantryCount: number;
  expiringTodayCount: number;
  expiringWithin3DaysCount: number;
  expiringWithin7DaysCount: number;
  expiredCount: number;
  noExpirationCount: number;
  lowStockCount: number;
}
