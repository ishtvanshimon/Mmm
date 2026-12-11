import { roundQuantity } from './inventoryLogic';
import type {
  BarcodePrefillDraft,
  OpenFoodFactsProductRaw,
} from '../types/barcode';
import type { InventoryItem, StorageLocation } from '../types/inventory';

const RETAIL_NUMERIC_REGEX = /^\d{8,14}$/;
const GENERAL_BARCODE_REGEX = /^[A-Za-z0-9_./]{4,64}$/;

function truncateText(value: string, maxLength: number): string {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength).trim();
}

export function normalizeBarcode(raw: string): string {
  return raw.trim().replace(/[\s-]+/g, '');
}

export function validateBarcode(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeBarcode(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'Enter or scan a barcode number first.',
    };
  }
  if (normalized.length > 64) {
    return {
      valid: false,
      normalized,
      error: 'Barcode must be 64 characters or fewer.',
    };
  }
  if (!RETAIL_NUMERIC_REGEX.test(normalized) && !GENERAL_BARCODE_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Enter a valid barcode (at least 4 letters or digits, e.g. EAN-13 or UPC).',
    };
  }
  return { valid: true, normalized };
}

export function sanitizeHttpsImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

interface NormalizedQuantityUnit {
  unit: string;
  factor: number;
}

function resolveUnitAndScale(rawUnit: string): NormalizedQuantityUnit | null {
  const token = rawUnit.trim().toLowerCase().replace(/\.$/, '').replace(/\s+/g, ' ');
  if (!token) return null;

  switch (token) {
    case 'g':
    case 'gr':
    case 'gram':
    case 'grams':
    case 'gramme':
    case 'grammes':
      return { unit: 'g', factor: 1 };
    case 'kg':
    case 'kilo':
    case 'kilos':
    case 'kilogram':
    case 'kilograms':
      return { unit: 'kg', factor: 1 };
    case 'mg':
      return { unit: 'g', factor: 0.001 };
    case 'ml':
    case 'milliliter':
    case 'milliliters':
    case 'millilitre':
    case 'millilitres':
      return { unit: 'ml', factor: 1 };
    case 'cl':
    case 'centiliter':
    case 'centiliters':
    case 'centilitre':
    case 'centilitres':
      return { unit: 'ml', factor: 10 };
    case 'dl':
    case 'deciliter':
    case 'deciliters':
    case 'decilitre':
    case 'decilitres':
      return { unit: 'ml', factor: 100 };
    case 'l':
    case 'lt':
    case 'ltr':
    case 'liter':
    case 'liters':
    case 'litre':
    case 'litres':
      return { unit: 'L', factor: 1 };
    case 'fl oz':
    case 'fl. oz':
    case 'floz':
      return { unit: 'ml', factor: 29.5735 };
    case 'oz':
    case 'ounce':
    case 'ounces':
      return { unit: 'g', factor: 28.3495 };
    case 'lb':
    case 'lbs':
    case 'pound':
    case 'pounds':
      return { unit: 'g', factor: 453.592 };
    case 'pc':
    case 'pcs':
    case 'piece':
    case 'pieces':
    case 'unit':
    case 'units':
    case 'ct':
    case 'count':
    case 'st':
    case 'db':
    case 'ks':
      return { unit: 'pcs', factor: 1 };
    case 'pack':
    case 'packs':
    case 'pkt':
    case 'packet':
    case 'packets':
    case 'package':
    case 'packages':
      return { unit: 'package', factor: 1 };
    case 'bottle':
    case 'bottles':
      return { unit: 'bottle', factor: 1 };
    case 'can':
    case 'cans':
    case 'tin':
    case 'tins':
      return { unit: 'can', factor: 1 };
    case 'slice':
    case 'slices':
      return { unit: 'slice', factor: 1 };
    default:
      return null;
  }
}

function finalizeScaledQuantity(
  amount: number,
  resolved: NormalizedQuantityUnit
): { quantity: number; unit: string } | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;

  let value = amount * resolved.factor;
  let unit = resolved.unit;

  // Keep imperial conversions clean (whole g/ml)
  if (resolved.factor !== 1 && resolved.factor !== 10 && resolved.factor !== 100 && resolved.factor !== 0.001) {
    value = Math.round(value);
  }

  // Upgrade clean multiples of 1000 ml from cl/dl conversions to L
  if (unit === 'ml' && resolved.factor > 1 && value >= 1000 && value % 250 === 0) {
    value = value / 1000;
    unit = 'L';
  }

  const rounded = roundQuantity(value);
  if (rounded <= 0) return null;
  return { quantity: rounded, unit };
}

function parseNumberToken(raw: string): number {
  return Number(raw.replace(',', '.'));
}

export function parseProductQuantity(input: {
  productQuantity?: string | number;
  productQuantityUnit?: string;
  quantityText?: string;
}): { quantity: number; unit: string; rawLabel?: string } {
  const rawLabel = input.quantityText?.trim() || undefined;

  // 1. Check multipack patterns in quantityText first (e.g. "6 x 125 g", "4x100ml")
  if (rawLabel) {
    const multipackMatch = rawLabel.match(
      /(\d+)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(fl\.?\s*oz|kg|mg|ml|cl|dl|gr|oz|lbs?|pcs?|pieces?|packs?|bottles?|cans?|slices?|g|l|litres?|liters?|grammes?|grams?|millilitres?|milliliters?)\b/i
    );
    if (multipackMatch) {
      const count = Number(multipackMatch[1]);
      const perPack = parseNumberToken(multipackMatch[2]);
      const resolved = resolveUnitAndScale(multipackMatch[3]);
      if (resolved && count > 0 && perPack > 0) {
        const finalized = finalizeScaledQuantity(count * perPack, resolved);
        if (finalized) {
          return { ...finalized, rawLabel };
        }
      }
    }
  }

  // 2. Structured Open Food Facts numeric quantity + unit
  if (input.productQuantity !== undefined && input.productQuantity !== '') {
    const parsedNum =
      typeof input.productQuantity === 'number'
        ? input.productQuantity
        : parseNumberToken(String(input.productQuantity).trim());
    if (Number.isFinite(parsedNum) && parsedNum > 0 && input.productQuantityUnit) {
      const resolved = resolveUnitAndScale(input.productQuantityUnit);
      if (resolved) {
        const finalized = finalizeScaledQuantity(parsedNum, resolved);
        if (finalized) {
          return { ...finalized, rawLabel };
        }
      }
    }
  }

  // 3. Free-text single quantity parsing (e.g. "500 g", "1.5 L", "33 cl", "12 pcs")
  if (rawLabel) {
    const singleMatch = rawLabel.match(
      /(\d+(?:[.,]\d+)?)\s*(fl\.?\s*oz|kg|mg|ml|cl|dl|gr|oz|lbs?|pcs?|pieces?|units?|count|ct|packs?|packets?|bottles?|cans?|tins?|slices?|g|l|litres?|liters?|grammes?|grams?|millilitres?|milliliters?)\b/i
    );
    if (singleMatch) {
      const amount = parseNumberToken(singleMatch[1]);
      const resolved = resolveUnitAndScale(singleMatch[2]);
      if (resolved) {
        const finalized = finalizeScaledQuantity(amount, resolved);
        if (finalized) {
          return { ...finalized, rawLabel };
        }
      }
    }
  }

  // 4. Default safe fallback
  return { quantity: 1, unit: 'pcs', rawLabel };
}

function hasAnyTagKeyword(tags: string[], keywords: string[]): boolean {
  return tags.some((tag) => keywords.some((kw) => tag.includes(kw)));
}

export function mapOpenFoodFactsCategory(categoriesTags?: string[]): {
  category: string;
  storageLocation: StorageLocation;
  isMultiUse: boolean;
} {
  if (!Array.isArray(categoriesTags) || categoriesTags.length === 0) {
    return { category: 'Other', storageLocation: 'Pantry / Cupboard', isMultiUse: false };
  }

  const normalizedTags = categoriesTags
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.toLowerCase().replace(/^[a-z]{2}:/, '').trim())
    .filter(
      (t) =>
        t !== 'plant-based-foods-and-beverages' &&
        t !== 'plant-based-foods' &&
        t !== 'fruits-and-vegetables-based-foods'
    );

  if (hasAnyTagKeyword(normalizedTags, ['frozen', 'ice-cream', 'sorbet', 'deep-frozen'])) {
    return { category: 'Frozen Food', storageLocation: 'Freezer', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'spices',
      'herbs',
      'seasoning',
      'paprika',
      'cinnamon',
      'oregano',
      'basil',
      'thyme',
      'cumin',
      'curry-powder',
      'salts',
      'sea-salt',
      'baking-powder',
      'yeast',
      'vanilla-extract',
    ])
  ) {
    return { category: 'Spices and Herbs', storageLocation: 'Pantry / Cupboard', isMultiUse: true };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'oils',
      'olive-oil',
      'sunflower-oil',
      'vinegar',
      'sauces',
      'ketchup',
      'mustard',
      'mayonnaise',
      'soy-sauce',
      'pesto',
      'tomato-paste',
      'dressings',
      'condiments',
      'honey',
      'jams',
      'spreads',
      'peanut-butter',
      'syrups',
    ])
  ) {
    return { category: 'Oils and Sauces', storageLocation: 'Pantry / Cupboard', isMultiUse: true };
  }

  if (hasAnyTagKeyword(normalizedTags, ['eggs', 'hen-eggs'])) {
    return { category: 'Eggs', storageLocation: 'Fridge', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'dairies',
      'dairy',
      'milks',
      'milk',
      'cheeses',
      'cheese',
      'yogurt',
      'yoghurt',
      'butter',
      'creams',
      'sour-cream',
      'kefir',
      'cottage-cheese',
      'quark',
    ]) &&
    !hasAnyTagKeyword(normalizedTags, ['plant-based-beverages', 'plant-milks'])
  ) {
    return { category: 'Dairy', storageLocation: 'Fridge', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'seafood',
      'fishes',
      'fish',
      'salmon',
      'tuna',
      'shrimp',
      'prawns',
      'sardines',
      'mackerel',
      'anchovies',
    ])
  ) {
    const isCanned = hasAnyTagKeyword(normalizedTags, ['canned', 'tinned', 'preserved']);
    return {
      category: 'Fish and Seafood',
      storageLocation: isCanned ? 'Pantry / Cupboard' : 'Fridge',
      isMultiUse: false,
    };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'meats',
      'meat',
      'poultry',
      'chicken',
      'beef',
      'pork',
      'turkey',
      'sausage',
      'ham',
      'bacon',
      'salami',
      'cold-cuts',
    ])
  ) {
    const isCanned = hasAnyTagKeyword(normalizedTags, ['canned', 'tinned']);
    return {
      category: 'Meat',
      storageLocation: isCanned ? 'Pantry / Cupboard' : 'Fridge',
      isMultiUse: false,
    };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'pastas',
      'pasta',
      'spaghetti',
      'noodles',
      'rices',
      'rice',
      'grains',
      'cereals',
      'oats',
      'flours',
      'flour',
      'quinoa',
      'couscous',
      'bulgur',
      'semolina',
    ])
  ) {
    return { category: 'Grains and Pasta', storageLocation: 'Pantry / Cupboard', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'breads',
      'bread',
      'bakery',
      'pastries',
      'croissants',
      'buns',
      'tortillas',
      'wraps',
      'bagels',
      'baguettes',
    ])
  ) {
    return { category: 'Bakery', storageLocation: 'Pantry / Cupboard', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'beverages',
      'drinks',
      'waters',
      'juices',
      'sodas',
      'coffees',
      'teas',
      'plant-based-beverages',
      'plant-milks',
      'beers',
      'wines',
    ])
  ) {
    return { category: 'Beverages', storageLocation: 'Pantry / Cupboard', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'snacks',
      'chips',
      'crisps',
      'crackers',
      'nuts',
      'seeds',
      'chocolates',
      'chocolate',
      'candies',
      'sweets',
      'biscuits',
      'cookies',
      'bars',
    ])
  ) {
    return { category: 'Snacks', storageLocation: 'Pantry / Cupboard', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, ['canned', 'tinned', 'preserved-vegetables', 'pickles', 'olives'])
  ) {
    return { category: 'Canned Goods', storageLocation: 'Pantry / Cupboard', isMultiUse: false };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'vegetables',
      'tomatoes',
      'potatoes',
      'onions',
      'carrots',
      'peppers',
      'lettuce',
      'spinach',
      'mushrooms',
      'broccoli',
      'garlic',
      'legumes',
      'beans',
      'lentils',
      'chickpeas',
    ])
  ) {
    const isDry = hasAnyTagKeyword(normalizedTags, ['dried', 'dry', 'pulses', 'legumes', 'lentils']);
    return {
      category: 'Vegetables',
      storageLocation: isDry ? 'Pantry / Cupboard' : 'Fridge',
      isMultiUse: false,
    };
  }

  if (
    hasAnyTagKeyword(normalizedTags, [
      'fruits',
      'apples',
      'bananas',
      'berries',
      'oranges',
      'lemons',
      'citrus',
      'grapes',
      'pears',
    ])
  ) {
    const isDry = hasAnyTagKeyword(normalizedTags, ['dried']);
    return {
      category: 'Fruits',
      storageLocation: isDry ? 'Pantry / Cupboard' : 'Fridge',
      isMultiUse: false,
    };
  }

  return { category: 'Other', storageLocation: 'Pantry / Cupboard', isMultiUse: false };
}

export function findHouseholdBarcodeMatches(
  barcode: string,
  items: InventoryItem[]
): InventoryItem[] {
  const normalized = normalizeBarcode(barcode);
  if (!normalized) return [];

  return items
    .filter((item) => item.barcode && normalizeBarcode(item.barcode) === normalized)
    .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
}

export function mapOpenFoodFactsProduct(
  barcode: string,
  rawProduct: OpenFoodFactsProductRaw
): BarcodePrefillDraft | null {
  const normalizedCode = normalizeBarcode(rawProduct.code || barcode);
  const rawName =
    rawProduct.product_name_en?.trim() ||
    rawProduct.product_name?.trim() ||
    rawProduct.generic_name?.trim() ||
    '';

  const productName = truncateText(rawName, 120);
  if (!productName) {
    return null;
  }

  const rawBrand = rawProduct.brands
    ?.split(',')
    .map((part) => part.trim())
    .find(Boolean);
  const brand = rawBrand ? truncateText(rawBrand, 80) : undefined;

  const parsedQty = parseProductQuantity({
    productQuantity: rawProduct.product_quantity,
    productQuantityUnit: rawProduct.product_quantity_unit,
    quantityText: rawProduct.quantity,
  });

  const mappedCategory = mapOpenFoodFactsCategory(rawProduct.categories_tags);
  const imageUrl =
    sanitizeHttpsImageUrl(rawProduct.image_front_small_url) ??
    sanitizeHttpsImageUrl(rawProduct.image_front_url);

  return {
    barcode: truncateText(normalizedCode, 64),
    productName,
    quantity: parsedQty.quantity,
    unit: parsedQty.unit,
    category: mappedCategory.category,
    storageLocation: mappedCategory.storageLocation,
    ...(brand ? { brand } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(mappedCategory.isMultiUse ? { isMultiUse: true } : {}),
    source: 'open_food_facts',
    ...(parsedQty.rawLabel ? { rawQuantityLabel: parsedQty.rawLabel } : {}),
  };
}

export function buildDraftFromHouseholdMatch(
  barcode: string,
  match: InventoryItem
): BarcodePrefillDraft {
  return {
    barcode: truncateText(normalizeBarcode(barcode), 64),
    productName: truncateText(match.productName, 120),
    quantity: match.quantity > 0 ? match.quantity : 1,
    unit: match.unit,
    category: match.category,
    storageLocation: match.storageLocation,
    ...(match.brand ? { brand: truncateText(match.brand, 80) } : {}),
    ...(match.imageUrl ? { imageUrl: sanitizeHttpsImageUrl(match.imageUrl) } : {}),
    ...(match.isMultiUse ? { isMultiUse: true } : {}),
    source: 'household_inventory',
  };
}

export function buildEmptyBarcodeDraft(barcode: string): BarcodePrefillDraft {
  return {
    barcode: truncateText(normalizeBarcode(barcode), 64),
    productName: '',
    quantity: 1,
    unit: 'pcs',
    category: 'Other',
    storageLocation: 'Pantry / Cupboard',
    source: 'not_found',
  };
}
