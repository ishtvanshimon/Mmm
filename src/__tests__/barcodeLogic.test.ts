import { describe, expect, it } from 'vitest';
import {
  buildDraftFromHouseholdMatch,
  buildEmptyBarcodeDraft,
  findHouseholdBarcodeMatches,
  mapOpenFoodFactsCategory,
  mapOpenFoodFactsProduct,
  normalizeBarcode,
  parseProductQuantity,
  sanitizeHttpsImageUrl,
  validateBarcode,
} from '../lib/barcodeLogic';
import { filterAndSortInventory, validateInventoryInput } from '../lib/inventoryLogic';
import type { InventoryItem } from '../types/inventory';

function makeInventoryItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'inv_1',
    householdId: 'hh_test',
    productName: 'Barilla Spaghetti n.5',
    normalizedProductName: 'barilla spaghetti n.5',
    category: 'Grains and Pasta',
    quantity: 500,
    unit: 'g',
    storageLocation: 'Pantry / Cupboard',
    barcode: '8076800195057',
    brand: 'Barilla',
    createdByUid: 'uid_1',
    updatedByUid: 'uid_1',
    createdAtMillis: 1777629600000,
    updatedAtMillis: 1777629600000,
    ...overrides,
  };
}

describe('barcodeLogic', () => {
  it('normalizes and validates retail EAN/UPC and Code 128 barcodes', () => {
    expect(normalizeBarcode(' 8076-8001 95057 ')).toBe('8076800195057');
    expect(validateBarcode('8076800195057')).toEqual({
      valid: true,
      normalized: '8076800195057',
    });
    expect(validateBarcode('54490000')).toEqual({
      valid: true,
      normalized: '54490000',
    });
    expect(validateBarcode('ABC12345')).toEqual({
      valid: true,
      normalized: 'ABC12345',
    });

    expect(validateBarcode('').valid).toBe(false);
    expect(validateBarcode('12').valid).toBe(false);
    expect(validateBarcode('a'.repeat(65)).valid).toBe(false);
    expect(validateBarcode('8076<script>').valid).toBe(false);
  });

  it('sanitizes external image URLs to https only and enforces max length', () => {
    expect(sanitizeHttpsImageUrl('https://images.openfoodfacts.org/images/test.jpg')).toBe(
      'https://images.openfoodfacts.org/images/test.jpg'
    );
    expect(sanitizeHttpsImageUrl('http://images.openfoodfacts.org/insecure.jpg')).toBeUndefined();
    expect(sanitizeHttpsImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHttpsImageUrl('data:image/png;base64,AAAA')).toBeUndefined();
    expect(
      sanitizeHttpsImageUrl(`https://images.openfoodfacts.org/${'a'.repeat(500)}.jpg`)
    ).toBeUndefined();
  });

  it('parses structured Open Food Facts quantities, free-text formats, and multipacks', () => {
    expect(
      parseProductQuantity({ productQuantity: 500, productQuantityUnit: 'g', quantityText: '500 g' })
    ).toEqual({ quantity: 500, unit: 'g', rawLabel: '500 g' });

    expect(parseProductQuantity({ quantityText: '1,5 l' })).toEqual({
      quantity: 1.5,
      unit: 'L',
      rawLabel: '1,5 l',
    });

    expect(parseProductQuantity({ quantityText: '6 x 125 g' })).toEqual({
      quantity: 750,
      unit: 'g',
      rawLabel: '6 x 125 g',
    });

    expect(parseProductQuantity({ quantityText: '33 cl' })).toEqual({
      quantity: 330,
      unit: 'ml',
      rawLabel: '33 cl',
    });

    expect(parseProductQuantity({ quantityText: '100 cl' })).toEqual({
      quantity: 1,
      unit: 'L',
      rawLabel: '100 cl',
    });

    expect(parseProductQuantity({ quantityText: '16 oz' })).toEqual({
      quantity: 454,
      unit: 'g',
      rawLabel: '16 oz',
    });

    expect(parseProductQuantity({ quantityText: 'unknown packaging' })).toEqual({
      quantity: 1,
      unit: 'pcs',
      rawLabel: 'unknown packaging',
    });
  });

  it('maps Open Food Facts categories to MMM categories, storage locations, and multi-use flags', () => {
    expect(mapOpenFoodFactsCategory(['en:dairies', 'en:milks'])).toEqual({
      category: 'Dairy',
      storageLocation: 'Fridge',
      isMultiUse: false,
    });

    expect(mapOpenFoodFactsCategory(['en:frozen-foods', 'en:frozen-vegetables'])).toEqual({
      category: 'Frozen Food',
      storageLocation: 'Freezer',
      isMultiUse: false,
    });

    expect(mapOpenFoodFactsCategory(['en:condiments', 'en:olive-oils', 'en:oils'])).toEqual({
      category: 'Oils and Sauces',
      storageLocation: 'Pantry / Cupboard',
      isMultiUse: true,
    });

    expect(mapOpenFoodFactsCategory(['en:spices', 'en:paprika'])).toEqual({
      category: 'Spices and Herbs',
      storageLocation: 'Pantry / Cupboard',
      isMultiUse: true,
    });

    expect(mapOpenFoodFactsCategory(['en:canned-foods', 'en:tuna'])).toEqual({
      category: 'Fish and Seafood',
      storageLocation: 'Pantry / Cupboard',
      isMultiUse: false,
    });

    expect(mapOpenFoodFactsCategory(['en:plant-based-beverages', 'en:oat-milks'])).toEqual({
      category: 'Beverages',
      storageLocation: 'Pantry / Cupboard',
      isMultiUse: false,
    });

    expect(
      mapOpenFoodFactsCategory([
        'en:plant-based-foods-and-beverages',
        'en:fruits-and-vegetables-based-foods',
        'en:cereals-and-potatoes',
        'en:pastas',
      ])
    ).toEqual({
      category: 'Grains and Pasta',
      storageLocation: 'Pantry / Cupboard',
      isMultiUse: false,
    });

    expect(mapOpenFoodFactsCategory([])).toEqual({
      category: 'Other',
      storageLocation: 'Pantry / Cupboard',
      isMultiUse: false,
    });
  });

  it('maps Open Food Facts raw products into Firestore-safe prefill drafts', () => {
    const draft = mapOpenFoodFactsProduct('8076800195057', {
      code: '8076800195057',
      product_name_en: '  Spaghetti   No. 5  ',
      brands: 'Barilla, Barilla Group',
      product_quantity: '500',
      product_quantity_unit: 'g',
      quantity: '500 g',
      categories_tags: ['en:plant-based-foods', 'en:pastas'],
      image_front_small_url: 'https://images.openfoodfacts.org/spaghetti.jpg',
    });

    expect(draft).toEqual({
      barcode: '8076800195057',
      productName: 'Spaghetti No. 5',
      quantity: 500,
      unit: 'g',
      category: 'Grains and Pasta',
      storageLocation: 'Pantry / Cupboard',
      brand: 'Barilla',
      imageUrl: 'https://images.openfoodfacts.org/spaghetti.jpg',
      source: 'open_food_facts',
      rawQuantityLabel: '500 g',
    });

    // Rejects products without any usable name
    expect(mapOpenFoodFactsProduct('12345678', { code: '12345678', brands: 'NoName' })).toBeNull();
  });

  it('truncates oversized Open Food Facts fields to strictly satisfy Firestore rules', () => {
    const draft = mapOpenFoodFactsProduct('8076800195057', {
      product_name: 'Organic Extra Virgin Olive Oil '.repeat(10),
      brands: 'Super Long Artisan Mediterranean Producer Name '.repeat(5),
      categories_tags: ['en:oils'],
      image_front_url: 'http://insecure.example.com/oil.jpg',
    });

    expect(draft).not.toBeNull();
    expect(draft!.productName.length).toBeLessThanOrEqual(120);
    expect(draft!.brand!.length).toBeLessThanOrEqual(80);
    expect(draft!.imageUrl).toBeUndefined();
    expect(draft!.isMultiUse).toBe(true);

    // Must pass inventory validation without errors
    const validation = validateInventoryInput({
      productName: draft!.productName,
      category: draft!.category,
      quantity: draft!.quantity,
      unit: draft!.unit,
      storageLocation: draft!.storageLocation,
      brand: draft!.brand,
      barcode: draft!.barcode,
      imageUrl: draft!.imageUrl,
      isMultiUse: draft!.isMultiUse,
    });
    expect(validation.valid).toBe(true);
  });

  it('finds existing household barcode matches sorted by most recently updated and builds fallback drafts', () => {
    const older = makeInventoryItem({
      id: 'inv_old',
      quantity: 250,
      updatedAtMillis: 1777622400000,
    });
    const newer = makeInventoryItem({
      id: 'inv_new',
      quantity: 500,
      updatedAtMillis: 1777809600000,
    });
    const other = makeInventoryItem({
      id: 'inv_other',
      productName: 'Milk',
      barcode: '5998200420012',
    });

    const matches = findHouseholdBarcodeMatches('8076-8001-95057', [older, other, newer]);
    expect(matches.map((m) => m.id)).toEqual(['inv_new', 'inv_old']);

    const householdDraft = buildDraftFromHouseholdMatch('8076800195057', matches[0]);
    expect(householdDraft.source).toBe('household_inventory');
    expect(householdDraft.productName).toBe('Barilla Spaghetti n.5');
    expect(householdDraft.quantity).toBe(500);

    const emptyDraft = buildEmptyBarcodeDraft('9999999999999');
    expect(emptyDraft).toEqual({
      barcode: '9999999999999',
      productName: '',
      quantity: 1,
      unit: 'pcs',
      category: 'Other',
      storageLocation: 'Pantry / Cupboard',
      source: 'not_found',
    });
  });

  it('supports searching inventory by barcode and rejects non-https imageUrl in validateInventoryInput', () => {
    const items = [
      makeInventoryItem({ id: 'inv_1', barcode: '8076800195057' }),
      makeInventoryItem({ id: 'inv_2', productName: 'Whole Milk', barcode: '5998200420012' }),
    ];

    const results = filterAndSortInventory(items, { search: '80768001' });
    expect(results.map((i) => i.id)).toEqual(['inv_1']);

    const badImage = validateInventoryInput({
      productName: 'Olive Oil',
      category: 'Oils and Sauces',
      quantity: 500,
      unit: 'ml',
      storageLocation: 'Pantry / Cupboard',
      imageUrl: 'http://example.com/oil.jpg',
    });
    expect(badImage.valid).toBe(false);
  });
});
