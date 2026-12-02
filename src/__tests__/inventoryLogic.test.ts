import { describe, expect, it } from 'vitest';
import {
  computeInventorySummary,
  filterAndSortInventory,
  formatExpirationLabel,
  formatQuantity,
  generateInventoryItemId,
  getBatchCountByNormalizedName,
  getEmptyDatedInventoryItems,
  getExpirationStatus,
  hasExpirationDate,
  isEmptyDatedInventoryItem,
  isLowStock,
  isValidIsoCalendarDate,
  roundQuantity,
  validateInventoryInput,
} from '../lib/inventoryLogic';
import type { InventoryItem } from '../types/inventory';

function makeBatch(overrides: Partial<InventoryItem>): InventoryItem {
  return {
    id: generateInventoryItemId(),
    householdId: 'hh_test123',
    productName: 'Whole Milk',
    normalizedProductName: 'whole milk',
    category: 'Dairy',
    quantity: 1,
    unit: 'L',
    storageLocation: 'Fridge',
    createdByUid: 'user_a',
    updatedByUid: 'user_a',
    createdAtMillis: 1_700_000_000_000,
    updatedAtMillis: 1_700_000_000_000,
    ...overrides,
  };
}

describe('Phase 2 — Inventory Validation & Batch Rules', () => {
  it('validates a product creation payload and produces normalized fields', () => {
    const res = validateInventoryInput({
      productName: '  Whole   Milk ',
      category: 'Dairy',
      quantity: '1.5',
      unit: 'L',
      storageLocation: 'Fridge',
      expirationDate: '2026-12-05',
    });

    expect(res.valid).toBe(true);
    expect(res.data).toMatchObject({
      productName: 'Whole Milk',
      normalizedProductName: 'whole milk',
      category: 'Dairy',
      quantity: 1.5,
      unit: 'L',
      storageLocation: 'Fridge',
      expirationDate: '2026-12-05',
    });
  });

  it('accepts products without expiration dates and never invents a date', () => {
    const res = validateInventoryInput({
      productName: 'Olive Oil',
      category: 'Oils and Sauces',
      quantity: 750,
      unit: 'ml',
      storageLocation: 'Pantry / Cupboard',
    });

    expect(res.valid).toBe(true);
    expect(res.data?.expirationDate).toBeUndefined();
    expect(getExpirationStatus(undefined, '2026-12-01')).toEqual({
      status: 'none',
      daysUntilExpiration: null,
    });
    expect(formatExpirationLabel(undefined, '2026-12-01')).toBe('No expiration date');
  });

  it('rejects empty product names, negative quantities, zero on create, and invalid calendar dates', () => {
    expect(
      validateInventoryInput({
        productName: '   ',
        category: 'Dairy',
        quantity: 1,
        unit: 'L',
        storageLocation: 'Fridge',
      }).valid
    ).toBe(false);

    expect(
      validateInventoryInput({
        productName: 'Milk',
        category: 'Dairy',
        quantity: -2,
        unit: 'L',
        storageLocation: 'Fridge',
      }).valid
    ).toBe(false);

    expect(
      validateInventoryInput({
        productName: 'Milk',
        category: 'Dairy',
        quantity: 0,
        unit: 'L',
        storageLocation: 'Fridge',
      }).valid
    ).toBe(false);

    expect(
      validateInventoryInput(
        {
          productName: 'Milk',
          category: 'Dairy',
          quantity: 0,
          unit: 'L',
          storageLocation: 'Fridge',
        },
        { allowZeroQuantity: true }
      ).valid
    ).toBe(true);

    expect(isValidIsoCalendarDate('2026-02-30')).toBe(false);
    expect(
      validateInventoryInput({
        productName: 'Milk',
        category: 'Dairy',
        quantity: 1,
        unit: 'L',
        storageLocation: 'Fridge',
        expirationDate: '2026-02-30',
      }).valid
    ).toBe(false);
  });

  it('keeps multiple expiration batches of the same product separate', () => {
    const milkA = makeBatch({ id: 'inv_a', quantity: 1, expirationDate: '2026-12-05' });
    const milkB = makeBatch({ id: 'inv_b', quantity: 2, expirationDate: '2026-12-12' });

    const counts = getBatchCountByNormalizedName([milkA, milkB]);
    expect(counts['whole milk']).toBe(2);

    const sorted = filterAndSortInventory([milkB, milkA], { sort: 'expiration_asc' });
    expect(sorted.map((i) => i.id)).toEqual(['inv_a', 'inv_b']);
  });
});

describe('Phase 2 — Expiration Status, Summary, Filtering & Sorting', () => {
  const refDate = '2026-12-01';
  const items: InventoryItem[] = [
    makeBatch({
      id: 'inv_expired',
      productName: 'Yogurt',
      normalizedProductName: 'yogurt',
      storageLocation: 'Fridge',
      expirationDate: '2026-11-29',
      quantity: 2,
      unit: 'pcs',
    }),
    makeBatch({
      id: 'inv_today',
      productName: 'Fresh Spinach',
      normalizedProductName: 'fresh spinach',
      category: 'Vegetables',
      storageLocation: 'Fridge',
      expirationDate: '2026-12-01',
      quantity: 200,
      unit: 'g',
    }),
    makeBatch({
      id: 'inv_3d',
      productName: 'Milk',
      normalizedProductName: 'milk',
      storageLocation: 'Fridge',
      expirationDate: '2026-12-04',
      quantity: 1,
      unit: 'L',
      minimumStock: 1,
    }),
    makeBatch({
      id: 'inv_7d',
      productName: 'Frozen Peas',
      normalizedProductName: 'frozen peas',
      category: 'Frozen Food',
      storageLocation: 'Freezer',
      expirationDate: '2026-12-07',
      quantity: 500,
      unit: 'g',
    }),
    makeBatch({
      id: 'inv_nodate',
      productName: 'Basmati Rice',
      normalizedProductName: 'basmati rice',
      category: 'Grains and Pasta',
      storageLocation: 'Pantry / Cupboard',
      expirationDate: undefined,
      quantity: 1,
      unit: 'kg',
      minimumStock: 2,
    }),
  ];

  it('computes accurate location, expiration, undated, and low-stock summary counts', () => {
    const summary = computeInventorySummary(items, refDate);
    expect(summary).toEqual({
      totalItems: 5,
      fridgeCount: 3,
      freezerCount: 1,
      pantryCount: 1,
      expiringTodayCount: 1,
      expiringWithin3DaysCount: 2, // today + 3 days
      expiringWithin7DaysCount: 3, // today + 3 days + 7 days
      expiredCount: 1,
      noExpirationCount: 1,
      lowStockCount: 2,
    });
  });

  it('filters by view mode, location, category, and search query', () => {
    expect(
      filterAndSortInventory(items, { view: 'expired', referenceIsoDate: refDate }).map((i) => i.id)
    ).toEqual(['inv_expired']);

    expect(
      filterAndSortInventory(items, { view: 'expiring_today', referenceIsoDate: refDate }).map(
        (i) => i.id
      )
    ).toEqual(['inv_today']);

    expect(
      filterAndSortInventory(items, { view: 'no_expiration', referenceIsoDate: refDate }).map(
        (i) => i.id
      )
    ).toEqual(['inv_nodate']);

    expect(
      filterAndSortInventory(items, { view: 'low_stock', referenceIsoDate: refDate }).map(
        (i) => i.id
      )
    ).toEqual(['inv_3d', 'inv_nodate']);

    expect(
      filterAndSortInventory(items, {
        location: 'Freezer',
        search: 'peas',
        referenceIsoDate: refDate,
      }).map((i) => i.id)
    ).toEqual(['inv_7d']);
  });

  it('sorts alphabetically and by expiration date with undated batches last', () => {
    const byExpiry = filterAndSortInventory(items, {
      sort: 'expiration_asc',
      referenceIsoDate: refDate,
    });
    expect(byExpiry[byExpiry.length - 1].id).toBe('inv_nodate');
    expect(byExpiry[0].id).toBe('inv_expired');

    const byName = filterAndSortInventory(items, {
      sort: 'name_asc',
      referenceIsoDate: refDate,
    });
    expect(byName.map((i) => i.productName)).toEqual([
      'Basmati Rice',
      'Fresh Spinach',
      'Frozen Peas',
      'Milk',
      'Yogurt',
    ]);
  });

  it('avoids floating-point drift when rounding and formatting quantities', () => {
    expect(roundQuantity(0.1 + 0.2)).toBe(0.3);
    expect(formatQuantity(1.5, 'L')).toBe('1.5 L');
    expect(isLowStock({ quantity: 1, minimumStock: 1 })).toBe(true);
    expect(isLowStock({ quantity: 2, minimumStock: 1 })).toBe(false);
    expect(isLowStock({ quantity: 1 })).toBe(false);
  });

  it('filters items that have an expiry date and selects only 0-quantity dated items for deletion', () => {
    const datedZeroGrams = makeBatch({
      id: 'inv_dated_0g',
      productName: 'Spinach',
      expirationDate: '2026-12-03',
      quantity: 0,
      unit: 'g',
    });
    const datedZeroPieces = makeBatch({
      id: 'inv_dated_0pcs',
      productName: 'Yogurt',
      expirationDate: '2026-11-28',
      quantity: 0,
      unit: 'pcs',
    });
    const datedPositive = makeBatch({
      id: 'inv_dated_pos',
      productName: 'Cheese',
      expirationDate: '2026-12-10',
      quantity: 150,
      unit: 'g',
    });
    const undatedZero = makeBatch({
      id: 'inv_nodate_0',
      productName: 'Sea Salt',
      expirationDate: undefined,
      quantity: 0,
      unit: 'g',
    });
    const undatedPositive = makeBatch({
      id: 'inv_nodate_pos',
      productName: 'Olive Oil',
      expirationDate: undefined,
      quantity: 500,
      unit: 'ml',
    });

    const pool = [
      datedZeroGrams,
      datedZeroPieces,
      datedPositive,
      undatedZero,
      undatedPositive,
    ];

    expect(
      filterAndSortInventory(pool, { view: 'has_expiration', referenceIsoDate: refDate }).map(
        (i) => i.id
      )
    ).toEqual(['inv_dated_0pcs', 'inv_dated_0g', 'inv_dated_pos']);

    expect(hasExpirationDate(datedPositive)).toBe(true);
    expect(hasExpirationDate(undatedZero)).toBe(false);

    expect(isEmptyDatedInventoryItem(datedZeroGrams)).toBe(true);
    expect(isEmptyDatedInventoryItem(datedZeroPieces)).toBe(true);
    expect(isEmptyDatedInventoryItem(datedPositive)).toBe(false);
    expect(isEmptyDatedInventoryItem(undatedZero)).toBe(false);
    expect(isEmptyDatedInventoryItem(undatedPositive)).toBe(false);

    expect(getEmptyDatedInventoryItems(pool).map((i) => i.id)).toEqual([
      'inv_dated_0g',
      'inv_dated_0pcs',
    ]);
  });

  it('preserves isMultiUse only when explicitly marked as long-term / multiple-use', () => {
    const multiUseRes = validateInventoryInput({
      productName: 'Dried Oregano',
      category: 'Spices and Herbs',
      quantity: 1,
      unit: 'package',
      storageLocation: 'Pantry / Cupboard',
      isMultiUse: true,
    });
    expect(multiUseRes.valid).toBe(true);
    expect(multiUseRes.data?.isMultiUse).toBe(true);

    const singleUseRes = validateInventoryInput({
      productName: 'Fresh Basil',
      category: 'Vegetables',
      quantity: 1,
      unit: 'bunch',
      storageLocation: 'Fridge',
      isMultiUse: false,
    });
    expect(singleUseRes.valid).toBe(true);
    expect(singleUseRes.data?.isMultiUse).toBeUndefined();
  });
});
