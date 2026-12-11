import {
  STORAGE_LOCATIONS,
  type ExpirationStatus,
  type InventoryFilterView,
  type InventoryFormInput,
  type InventoryItem,
  type InventorySortMode,
  type InventorySummary,
  type InventoryValidationResult,
  type StorageLocation,
} from '../types/inventory';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function generateInventoryItemId(): string {
  const values = new Uint32Array(18);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(values);
    const suffix = Array.from(values, (v) => ID_ALPHABET[v % ID_ALPHABET.length]).join('');
    return `inv_${suffix}`;
  }
  throw new Error('Cryptographically secure random number generator is unavailable.');
}

export function normalizeProductName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatQuantity(quantity: number, unit: string): string {
  const rounded = roundQuantity(quantity);
  const formatted = Number.isInteger(rounded) ? String(rounded) : String(rounded);
  return `${formatted} ${unit}`;
}

export function getQuantityStep(unit: string): number {
  const lower = unit.trim().toLowerCase();
  if (lower === 'g' || lower === 'ml') return 50;
  if (lower === 'kg' || lower === 'l') return 0.5;
  return 1;
}

export function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffCalendarDays(targetIsoDate: string, referenceIsoDate: string): number {
  const [ty, tm, td] = targetIsoDate.split('-').map(Number);
  const [ry, rm, rd] = referenceIsoDate.split('-').map(Number);
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const refUtc = Date.UTC(ry, rm - 1, rd);
  return Math.round((targetUtc - refUtc) / 86_400_000);
}

export function getExpirationStatus(
  expirationDate: string | undefined,
  referenceIsoDate: string = getLocalIsoDate()
): { status: ExpirationStatus; daysUntilExpiration: number | null } {
  if (!expirationDate || !isValidIsoCalendarDate(expirationDate)) {
    return { status: 'none', daysUntilExpiration: null };
  }
  const days = diffCalendarDays(expirationDate, referenceIsoDate);
  if (days < 0) return { status: 'expired', daysUntilExpiration: days };
  if (days === 0) return { status: 'today', daysUntilExpiration: 0 };
  if (days <= 3) return { status: 'soon_3', daysUntilExpiration: days };
  if (days <= 7) return { status: 'soon_7', daysUntilExpiration: days };
  return { status: 'fresh', daysUntilExpiration: days };
}

export function formatExpirationLabel(
  expirationDate: string | undefined,
  referenceIsoDate: string = getLocalIsoDate()
): string {
  if (!expirationDate) return 'No expiration date';
  const { status, daysUntilExpiration } = getExpirationStatus(expirationDate, referenceIsoDate);
  if (status === 'none' || daysUntilExpiration === null) return 'No expiration date';
  if (status === 'expired') {
    const overdue = Math.abs(daysUntilExpiration);
    return overdue === 1
      ? `Expired yesterday (${expirationDate})`
      : `Expired ${overdue} days ago (${expirationDate})`;
  }
  if (status === 'today') return `Expires today (${expirationDate})`;
  if (daysUntilExpiration === 1) return `Expires tomorrow (${expirationDate})`;
  if (daysUntilExpiration <= 7) {
    return `Expires in ${daysUntilExpiration} days (${expirationDate})`;
  }
  return `Expires ${expirationDate}`;
}

export function isLowStock(item: Pick<InventoryItem, 'quantity' | 'minimumStock'>): boolean {
  return (
    typeof item.minimumStock === 'number' &&
    item.minimumStock > 0 &&
    item.quantity <= item.minimumStock
  );
}

export function hasExpirationDate(item: Pick<InventoryItem, 'expirationDate'>): boolean {
  return Boolean(item.expirationDate && isValidIsoCalendarDate(item.expirationDate));
}

export function isEmptyDatedInventoryItem(
  item: Pick<InventoryItem, 'expirationDate' | 'quantity'>
): boolean {
  return hasExpirationDate(item) && roundQuantity(item.quantity) <= 0;
}

export function getEmptyDatedInventoryItems(items: InventoryItem[]): InventoryItem[] {
  return items.filter(isEmptyDatedInventoryItem);
}

export function validateInventoryInput(
  input: InventoryFormInput,
  options: { allowZeroQuantity?: boolean } = {}
): InventoryValidationResult {
  const errors: string[] = [];

  const productName = input.productName.trim().replace(/\s+/g, ' ');
  if (!productName) {
    errors.push('Product name cannot be empty.');
  } else if (productName.length > 120) {
    errors.push('Product name must be 120 characters or fewer.');
  }

  const category = input.category.trim().replace(/\s+/g, ' ');
  if (!category) {
    errors.push('Please select or enter a category.');
  } else if (category.length > 60) {
    errors.push('Category must be 60 characters or fewer.');
  }

  const rawQuantity = typeof input.quantity === 'string' ? Number(input.quantity) : input.quantity;
  if (!Number.isFinite(rawQuantity)) {
    errors.push('Quantity must be a valid number.');
  } else if (options.allowZeroQuantity ? rawQuantity < 0 : rawQuantity <= 0) {
    errors.push(
      options.allowZeroQuantity
        ? 'Quantity cannot be negative.'
        : 'Quantity must be greater than zero.'
    );
  }

  const unit = input.unit.trim().replace(/\s+/g, ' ');
  if (!unit) {
    errors.push('Please select or enter a measurement unit.');
  } else if (unit.length > 32) {
    errors.push('Unit must be 32 characters or fewer.');
  }

  if (!STORAGE_LOCATIONS.includes(input.storageLocation)) {
    errors.push('Please choose a valid storage location.');
  }

  const expirationDate = input.expirationDate?.trim() || undefined;
  if (expirationDate && !isValidIsoCalendarDate(expirationDate)) {
    errors.push('Expiration date must be a valid calendar date.');
  }

  const purchaseDate = input.purchaseDate?.trim() || undefined;
  if (purchaseDate && !isValidIsoCalendarDate(purchaseDate)) {
    errors.push('Purchase date must be a valid calendar date.');
  }

  let minimumStock: number | undefined;
  if (
    input.minimumStock !== undefined &&
    input.minimumStock !== '' &&
    input.minimumStock !== null
  ) {
    const parsedMin =
      typeof input.minimumStock === 'string' ? Number(input.minimumStock) : input.minimumStock;
    if (!Number.isFinite(parsedMin) || parsedMin <= 0) {
      errors.push('Minimum stock threshold must be greater than zero.');
    } else {
      minimumStock = roundQuantity(parsedMin);
    }
  }

  const brand = input.brand?.trim().replace(/\s+/g, ' ') || undefined;
  if (brand && brand.length > 80) {
    errors.push('Brand must be 80 characters or fewer.');
  }

  const barcode = input.barcode?.trim() || undefined;
  if (barcode && barcode.length > 64) {
    errors.push('Barcode must be 64 characters or fewer.');
  }

  const imageUrl = input.imageUrl?.trim() || undefined;
  if (imageUrl) {
    if (imageUrl.length > 500) {
      errors.push('Image URL must be 500 characters or fewer.');
    } else {
      try {
        const parsed = new URL(imageUrl);
        if (parsed.protocol !== 'https:') {
          errors.push('Image URL must use https://.');
        }
      } catch {
        errors.push('Image URL must be a valid URL.');
      }
    }
  }

  const notes = input.notes?.trim() || undefined;
  if (notes && notes.length > 500) {
    errors.push('Notes must be 500 characters or fewer.');
  }

  const isMultiUse = Boolean(input.isMultiUse);

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      productName,
      normalizedProductName: normalizeProductName(productName),
      category,
      quantity: roundQuantity(rawQuantity),
      unit,
      storageLocation: input.storageLocation,
      ...(expirationDate ? { expirationDate } : {}),
      ...(purchaseDate ? { purchaseDate } : {}),
      ...(minimumStock !== undefined ? { minimumStock } : {}),
      ...(barcode ? { barcode } : {}),
      ...(brand ? { brand } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(notes ? { notes } : {}),
      ...(isMultiUse ? { isMultiUse: true } : {}),
    },
  };
}

export function computeInventorySummary(
  items: InventoryItem[],
  referenceIsoDate: string = getLocalIsoDate()
): InventorySummary {
  const summary: InventorySummary = {
    totalItems: items.length,
    fridgeCount: 0,
    freezerCount: 0,
    pantryCount: 0,
    expiringTodayCount: 0,
    expiringWithin3DaysCount: 0,
    expiringWithin7DaysCount: 0,
    expiredCount: 0,
    noExpirationCount: 0,
    lowStockCount: 0,
  };

  for (const item of items) {
    if (item.storageLocation === 'Fridge') summary.fridgeCount += 1;
    else if (item.storageLocation === 'Freezer') summary.freezerCount += 1;
    else if (item.storageLocation === 'Pantry / Cupboard') summary.pantryCount += 1;

    if (isLowStock(item)) {
      summary.lowStockCount += 1;
    }

    const { status, daysUntilExpiration } = getExpirationStatus(
      item.expirationDate,
      referenceIsoDate
    );
    if (status === 'none' || daysUntilExpiration === null) {
      summary.noExpirationCount += 1;
    } else if (status === 'expired') {
      summary.expiredCount += 1;
    } else {
      if (daysUntilExpiration === 0) summary.expiringTodayCount += 1;
      if (daysUntilExpiration >= 0 && daysUntilExpiration <= 3) {
        summary.expiringWithin3DaysCount += 1;
      }
      if (daysUntilExpiration >= 0 && daysUntilExpiration <= 7) {
        summary.expiringWithin7DaysCount += 1;
      }
    }
  }

  return summary;
}

export function filterAndSortInventory(
  items: InventoryItem[],
  options: {
    search?: string;
    category?: string;
    location?: StorageLocation | 'All';
    view?: InventoryFilterView;
    sort?: InventorySortMode;
    referenceIsoDate?: string;
  }
): InventoryItem[] {
  const search = (options.search ?? '').trim().toLowerCase();
  const category = options.category ?? 'All';
  const location = options.location ?? 'All';
  const view = options.view ?? 'all';
  const sort = options.sort ?? 'expiration_asc';
  const refDate = options.referenceIsoDate ?? getLocalIsoDate();

  const filtered = items.filter((item) => {
    if (location !== 'All' && item.storageLocation !== location) {
      return false;
    }
    if (category !== 'All' && item.category !== category) {
      return false;
    }
    if (search) {
      const haystack = `${item.productName} ${item.brand ?? ''} ${item.category} ${item.barcode ?? ''} ${item.notes ?? ''}`.toLowerCase();
      if (!haystack.includes(search)) {
        return false;
      }
    }

    const { status, daysUntilExpiration } = getExpirationStatus(item.expirationDate, refDate);
    switch (view) {
      case 'has_expiration':
        return status !== 'none';
      case 'expiring_today':
        return status === 'today';
      case 'expiring_3':
        return daysUntilExpiration !== null && daysUntilExpiration >= 0 && daysUntilExpiration <= 3;
      case 'expiring_7':
        return daysUntilExpiration !== null && daysUntilExpiration >= 0 && daysUntilExpiration <= 7;
      case 'expired':
        return status === 'expired';
      case 'no_expiration':
        return status === 'none';
      case 'low_stock':
        return isLowStock(item);
      case 'all':
      default:
        return true;
    }
  });

  return [...filtered].sort((a, b) => {
    if (sort === 'name_asc') {
      const byName = a.normalizedProductName.localeCompare(b.normalizedProductName);
      if (byName !== 0) return byName;
      return (a.expirationDate ?? '9999-12-31').localeCompare(b.expirationDate ?? '9999-12-31');
    }

    // expiration_asc: dated batches earliest first, undated batches after
    const aHas = Boolean(a.expirationDate);
    const bHas = Boolean(b.expirationDate);
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (aHas && bHas && a.expirationDate !== b.expirationDate) {
      return (a.expirationDate as string).localeCompare(b.expirationDate as string);
    }
    return a.normalizedProductName.localeCompare(b.normalizedProductName);
  });
}

export function getBatchCountByNormalizedName(items: InventoryItem[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    counts[item.normalizedProductName] = (counts[item.normalizedProductName] ?? 0) + 1;
  }
  return counts;
}
