import type { InventoryItem, StorageLocation } from './inventory';

export type BarcodeLookupSource = 'open_food_facts' | 'household_inventory' | 'not_found';

export interface OpenFoodFactsProductRaw {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  quantity?: string;
  product_quantity?: string | number;
  product_quantity_unit?: string;
  categories_tags?: string[];
  image_front_small_url?: string;
  image_front_url?: string;
}

export interface OpenFoodFactsApiResponse {
  code?: string;
  status?: number;
  status_verbose?: string;
  product?: OpenFoodFactsProductRaw;
}

export interface BarcodePrefillDraft {
  barcode: string;
  productName: string;
  quantity: number;
  unit: string;
  category: string;
  storageLocation: StorageLocation;
  brand?: string;
  imageUrl?: string;
  isMultiUse?: boolean;
  source: BarcodeLookupSource;
  rawQuantityLabel?: string;
}

export interface BarcodeLookupResult {
  barcode: string;
  source: BarcodeLookupSource;
  draft: BarcodePrefillDraft;
  existingMatches: InventoryItem[];
  warning?: string;
}
