import {
  buildDraftFromHouseholdMatch,
  buildEmptyBarcodeDraft,
  findHouseholdBarcodeMatches,
  mapOpenFoodFactsProduct,
  validateBarcode,
} from '../lib/barcodeLogic';
import type {
  BarcodeLookupResult,
  BarcodePrefillDraft,
  OpenFoodFactsApiResponse,
} from '../types/barcode';
import type { InventoryItem } from '../types/inventory';

const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'categories_tags',
  'image_front_small_url',
  'image_front_url',
].join(',');

const LOOKUP_TIMEOUT_MS = 8000;

// In-memory session cache for Open Food Facts lookups (null = confirmed not found)
const offLookupCache = new Map<string, BarcodePrefillDraft | null>();

export function clearBarcodeLookupCache(): void {
  offLookupCache.clear();
}

export async function lookupBarcodeProduct(
  rawBarcode: string,
  householdInventory: InventoryItem[]
): Promise<BarcodeLookupResult> {
  const validation = validateBarcode(rawBarcode);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'Invalid barcode.');
  }

  const barcode = validation.normalized;
  const existingMatches = findHouseholdBarcodeMatches(barcode, householdInventory);

  // Use cached Open Food Facts result when available
  if (offLookupCache.has(barcode)) {
    const cachedDraft = offLookupCache.get(barcode) ?? null;
    if (cachedDraft) {
      return {
        barcode,
        source: 'open_food_facts',
        draft: cachedDraft,
        existingMatches,
      };
    }
    if (existingMatches.length > 0) {
      return {
        barcode,
        source: 'household_inventory',
        draft: buildDraftFromHouseholdMatch(barcode, existingMatches[0]),
        existingMatches,
      };
    }
    return {
      barcode,
      source: 'not_found',
      draft: buildEmptyBarcodeDraft(barcode),
      existingMatches,
    };
  }

  // If device is offline, skip remote fetch and use household memory when available
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (existingMatches.length > 0) {
      return {
        barcode,
        source: 'household_inventory',
        draft: buildDraftFromHouseholdMatch(barcode, existingMatches[0]),
        existingMatches,
        warning: 'Offline — prefilled from your household inventory.',
      };
    }
    return {
      barcode,
      source: 'not_found',
      draft: buildEmptyBarcodeDraft(barcode),
      existingMatches,
      warning: 'You are offline. Enter the product details manually to save this barcode.',
    };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
      barcode
    )}.json?fields=${encodeURIComponent(OFF_FIELDS)}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (response.status === 404) {
      offLookupCache.set(barcode, null);
      if (existingMatches.length > 0) {
        return {
          barcode,
          source: 'household_inventory',
          draft: buildDraftFromHouseholdMatch(barcode, existingMatches[0]),
          existingMatches,
        };
      }
      return {
        barcode,
        source: 'not_found',
        draft: buildEmptyBarcodeDraft(barcode),
        existingMatches,
      };
    }

    if (!response.ok) {
      throw new Error(`Open Food Facts returned status ${response.status}.`);
    }

    const payload = (await response.json()) as OpenFoodFactsApiResponse;

    if (payload.status === 1 && payload.product) {
      const mapped = mapOpenFoodFactsProduct(barcode, payload.product);
      if (mapped) {
        offLookupCache.set(barcode, mapped);
        return {
          barcode,
          source: 'open_food_facts',
          draft: mapped,
          existingMatches,
        };
      }
    }

    offLookupCache.set(barcode, null);
    if (existingMatches.length > 0) {
      return {
        barcode,
        source: 'household_inventory',
        draft: buildDraftFromHouseholdMatch(barcode, existingMatches[0]),
        existingMatches,
      };
    }

    return {
      barcode,
      source: 'not_found',
      draft: buildEmptyBarcodeDraft(barcode),
      existingMatches,
    };
  } catch (error) {
    const isAbort = error instanceof DOMException && error.name === 'AbortError';
    const warning = isAbort
      ? 'Open Food Facts lookup timed out. You can still enter details manually.'
      : 'Could not reach Open Food Facts right now. You can still enter details manually.';

    if (existingMatches.length > 0) {
      return {
        barcode,
        source: 'household_inventory',
        draft: buildDraftFromHouseholdMatch(barcode, existingMatches[0]),
        existingMatches,
        warning: isAbort
          ? 'Open Food Facts timed out — prefilled from your household inventory.'
          : 'Open Food Facts unreachable — prefilled from your household inventory.',
      };
    }

    return {
      barcode,
      source: 'not_found',
      draft: buildEmptyBarcodeDraft(barcode),
      existingMatches,
      warning,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
