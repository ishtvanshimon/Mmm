import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Plus, Trash2, X } from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { normalizeProductName } from '../lib/inventoryLogic';
import { validateRecipeInput } from '../lib/recipeLogic';
import { ALL_DEFAULT_UNITS, COOKING_UNITS, METRIC_UNITS } from '../types/inventory';
import {
  RECIPE_CATEGORIES,
  type Recipe,
  type RecipeFormInput,
} from '../types/recipe';

interface RecipeFormModalProps {
  open: boolean;
  editingRecipe?: Recipe | null;
  onClose: () => void;
  onSubmit: (input: RecipeFormInput, editingId?: string) => Promise<void>;
}

interface IngredientRowDraft {
  key: string;
  id?: string;
  name: string;
  quantity: string;
  unitSelect: string;
  customUnit: string;
  notes: string;
  isMultiUse: boolean;
}

const CUSTOM_OPTION = '__custom__';

function createEmptyIngredientRow(index: number): IngredientRowDraft {
  return {
    key: `row_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    quantity: '1',
    unitSelect: 'g',
    customUnit: '',
    notes: '',
    isMultiUse: false,
  };
}

export const RecipeFormModal: React.FC<RecipeFormModalProps> = ({
  open,
  editingRecipe,
  onClose,
  onSubmit,
}) => {
  const { items: inventoryItems } = useInventory();
  const isEditing = Boolean(editingRecipe);

  const inventoryMultiUseNames = useMemo(() => {
    const set = new Set<string>();
    for (const item of inventoryItems) {
      if (item.isMultiUse) {
        set.add(item.normalizedProductName);
      }
    }
    return set;
  }, [inventoryItems]);

  const [name, setName] = useState('');
  const [categorySelect, setCategorySelect] = useState<string>('Dinner');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [preparationTime, setPreparationTime] = useState('15');
  const [cookingTime, setCookingTime] = useState('20');
  const [servings, setServings] = useState('2');
  const [imageUrl, setImageUrl] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [ingredients, setIngredients] = useState<IngredientRowDraft[]>([
    createEmptyIngredientRow(0),
  ]);
  const [instructions, setInstructions] = useState<string[]>(['']);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEscapeKey(open && !submitting, onClose);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);

    if (editingRecipe) {
      setName(editingRecipe.name);
      const isPresetCat = (RECIPE_CATEGORIES as readonly string[]).includes(editingRecipe.category);
      if (isPresetCat) {
        setCategorySelect(editingRecipe.category);
        setCustomCategory('');
      } else {
        setCategorySelect(CUSTOM_OPTION);
        setCustomCategory(editingRecipe.category);
      }

      setDescription(editingRecipe.description ?? '');
      setPreparationTime(String(editingRecipe.preparationTime));
      setCookingTime(String(editingRecipe.cookingTime));
      setServings(String(editingRecipe.servings));
      setImageUrl(editingRecipe.imageUrl ?? '');
      setTagsInput((editingRecipe.tags ?? []).join(', '));

      setIngredients(
        editingRecipe.ingredients.length > 0
          ? editingRecipe.ingredients.map((ing, idx) => {
              const isPresetUnit = (ALL_DEFAULT_UNITS as readonly string[]).includes(ing.unit);
              return {
                key: `edit_${idx}_${ing.id}`,
                id: ing.id,
                name: ing.name,
                quantity: String(ing.quantity),
                unitSelect: isPresetUnit ? ing.unit : CUSTOM_OPTION,
                customUnit: isPresetUnit ? '' : ing.unit,
                notes: ing.notes ?? '',
                isMultiUse: Boolean(ing.isMultiUse),
              };
            })
          : [createEmptyIngredientRow(0)]
      );

      setInstructions(
        editingRecipe.instructions.length > 0 ? [...editingRecipe.instructions] : ['']
      );
    } else {
      setName('');
      setCategorySelect('Dinner');
      setCustomCategory('');
      setDescription('');
      setPreparationTime('15');
      setCookingTime('20');
      setServings('2');
      setImageUrl('');
      setTagsInput('');
      setIngredients([createEmptyIngredientRow(0)]);
      setInstructions(['']);
    }
  }, [open, editingRecipe]);

  if (!open) return null;

  const resolvedCategory = categorySelect === CUSTOM_OPTION ? customCategory : categorySelect;

  const handleUpdateIngredient = (index: number, patch: Partial<IngredientRowDraft>) => {
    setIngredients((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const handleAddIngredient = () => {
    setIngredients((prev) => [...prev, createEmptyIngredientRow(prev.length)]);
  };

  const handleRemoveIngredient = (index: number) => {
    setIngredients((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleUpdateInstruction = (index: number, value: string) => {
    setInstructions((prev) => prev.map((step, idx) => (idx === index ? value : step)));
  };

  const handleAddInstruction = () => {
    setInstructions((prev) => [...prev, '']);
  };

  const handleRemoveInstruction = (index: number) => {
    setInstructions((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload: RecipeFormInput = {
      name,
      description: description || undefined,
      imageUrl: imageUrl || undefined,
      preparationTime,
      cookingTime,
      servings,
      category: resolvedCategory,
      ingredients: ingredients.map((row) => ({
        id: row.id,
        name: row.name,
        quantity: row.quantity,
        unit: row.unitSelect === CUSTOM_OPTION ? row.customUnit : row.unitSelect,
        notes: row.notes || undefined,
        isMultiUse: row.isMultiUse || undefined,
      })),
      instructions,
      tags: parsedTags.length > 0 ? parsedTags : undefined,
    };

    const validation = validateRecipeInput(payload);
    if (!validation.valid) {
      setErrorMessage(validation.errors[0] ?? 'Please check your recipe details.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(payload, editingRecipe?.id);
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to save recipe.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/45 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recipe-modal-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="recipe-modal-title" className="font-serif text-xl font-semibold text-[#102B23]">
              {isEditing ? 'Edit Recipe' : 'Add Recipe'}
            </h2>
            <p className="mt-0.5 text-xs text-[#102B23]/65">
              Saved directly to your shared household cookbook.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close recipe form"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#C47C62]/12 border border-[#C47C62]/30 px-3.5 py-3 text-sm text-[#102B23]"
          >
            <AlertCircle className="w-4 h-4 text-[#C47C62] shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Name & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-7">
              <label htmlFor="rec-name" className="block text-sm font-medium text-[#102B23]">
                Recipe name
              </label>
              <input
                id="rec-name"
                type="text"
                required
                maxLength={120}
                placeholder="e.g. Roasted Tomato Pasta"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="rec-category" className="block text-sm font-medium text-[#102B23]">
                Category
              </label>
              <select
                id="rec-category"
                value={categorySelect}
                onChange={(e) => setCategorySelect(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              >
                {RECIPE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value={CUSTOM_OPTION}>Custom category...</option>
              </select>
            </div>
          </div>

          {categorySelect === CUSTOM_OPTION && (
            <div>
              <label
                htmlFor="rec-custom-category"
                className="block text-sm font-medium text-[#102B23]"
              >
                Custom category
              </label>
              <input
                id="rec-custom-category"
                type="text"
                required
                maxLength={60}
                placeholder="e.g. Weeknight Bowls"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>
          )}

          {/* Description */}
          <div>
            <label htmlFor="rec-description" className="block text-sm font-medium text-[#102B23]">
              Description <span className="font-normal text-[#102B23]/55">(optional)</span>
            </label>
            <textarea
              id="rec-description"
              rows={2}
              maxLength={600}
              placeholder="Short note about flavor, pairing, or prep tips..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
            />
          </div>

          {/* Times & Servings */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="rec-prep" className="block text-xs sm:text-sm font-medium text-[#102B23]">
                Prep (min)
              </label>
              <input
                id="rec-prep"
                type="number"
                min="0"
                max="1440"
                step="1"
                required
                value={preparationTime}
                onChange={(e) => setPreparationTime(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="rec-cook" className="block text-xs sm:text-sm font-medium text-[#102B23]">
                Cook (min)
              </label>
              <input
                id="rec-cook"
                type="number"
                min="0"
                max="1440"
                step="1"
                required
                value={cookingTime}
                onChange={(e) => setCookingTime(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="rec-servings" className="block text-xs sm:text-sm font-medium text-[#102B23]">
                Servings
              </label>
              <input
                id="rec-servings"
                type="number"
                min="1"
                max="100"
                step="1"
                required
                value={servings}
                onChange={(e) => setServings(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
              />
            </div>
          </div>

          {/* Ingredients */}
          <div className="border-t border-[#173D30]/12 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#102B23]">Ingredients</h3>
                <p className="text-xs text-[#102B23]/60">
                  Match names and units with inventory items for automatic stock checks.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddIngredient}
                disabled={ingredients.length >= 50}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] px-3 py-1.5 text-xs font-semibold text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Ingredient
              </button>
            </div>

            <div className="space-y-3">
              {ingredients.map((row, idx) => (
                <div
                  key={row.key}
                  className="rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/45 p-3 space-y-2.5"
                >
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-12 sm:col-span-5">
                      <input
                        type="text"
                        required
                        maxLength={120}
                        aria-label={`Ingredient ${idx + 1} name`}
                        placeholder="Ingredient name (e.g. Whole Milk)"
                        value={row.name}
                        onChange={(e) => handleUpdateIngredient(idx, { name: e.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-3">
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        required
                        aria-label={`Ingredient ${idx + 1} quantity`}
                        placeholder="Qty"
                        value={row.quantity}
                        onChange={(e) => handleUpdateIngredient(idx, { quantity: e.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm tabular-nums text-[#102B23] focus:border-[#173D30] focus:outline-none"
                      />
                    </div>
                    <div className="col-span-6 sm:col-span-3">
                      <select
                        aria-label={`Ingredient ${idx + 1} unit`}
                        value={row.unitSelect}
                        onChange={(e) =>
                          handleUpdateIngredient(idx, { unitSelect: e.target.value })
                        }
                        className="w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-2.5 py-2 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
                      >
                        <optgroup label="Metric Units">
                          {METRIC_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Cooking Units">
                          {COOKING_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </optgroup>
                        <option value={CUSTOM_OPTION}>Custom...</option>
                      </select>
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveIngredient(idx)}
                        disabled={ingredients.length <= 1}
                        aria-label={`Remove ingredient ${idx + 1}`}
                        className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-[#C47C62] hover:bg-[#C47C62]/12 disabled:opacity-30 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {row.unitSelect === CUSTOM_OPTION && (
                    <input
                      type="text"
                      required
                      maxLength={32}
                      aria-label={`Ingredient ${idx + 1} custom unit`}
                      placeholder="Custom unit (e.g. bunch, jar, loaf)"
                      value={row.customUnit}
                      onChange={(e) => handleUpdateIngredient(idx, { customUnit: e.target.value })}
                      className="w-full min-h-[40px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-1.5 text-sm text-[#102B23] focus:border-[#173D30] focus:outline-none"
                    />
                  )}

                  <input
                    type="text"
                    maxLength={200}
                    aria-label={`Ingredient ${idx + 1} notes`}
                    placeholder="Optional note (e.g. finely diced, room temperature)"
                    value={row.notes}
                    onChange={(e) => handleUpdateIngredient(idx, { notes: e.target.value })}
                    className="w-full min-h-[38px] rounded-xl border border-[#173D30]/15 bg-[#FFFDF7] px-3 py-1.5 text-xs text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                  />

                  <label className="flex items-start gap-2.5 pt-0.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={row.isMultiUse}
                      onChange={(e) =>
                        handleUpdateIngredient(idx, { isMultiUse: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-[#173D30]/35 text-[#173D30] focus:ring-[#173D30]"
                    />
                    <span className="text-xs text-[#102B23]/80">
                      Long-term / multiple-use ingredient (spices, herbs, oil, tomato paste, etc.)
                      {!row.isMultiUse &&
                        inventoryMultiUseNames.has(normalizeProductName(row.name)) && (
                          <span className="text-[#173D30] font-medium">
                            {' '}
                            · Already marked multi-use in inventory
                          </span>
                        )}
                    </span>
                  </label>
                </div>
              ))}
            </div>
          </div>

          {/* Instructions */}
          <div className="border-t border-[#173D30]/12 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#102B23]">Cooking Instructions</h3>
              <button
                type="button"
                onClick={handleAddInstruction}
                disabled={instructions.length >= 40}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#173D30]/20 bg-[#F5F0E6] px-3 py-1.5 text-xs font-semibold text-[#173D30] hover:bg-[#A5B6A1]/25 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Step
              </button>
            </div>

            <div className="space-y-2.5">
              {instructions.map((step, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span className="mt-2.5 w-6 text-xs font-semibold text-[#173D30]/75 tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <textarea
                    rows={2}
                    required
                    maxLength={1000}
                    aria-label={`Step ${idx + 1}`}
                    placeholder={`Describe step ${idx + 1}...`}
                    value={step}
                    onChange={(e) => handleUpdateInstruction(idx, e.target.value)}
                    className="flex-1 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveInstruction(idx)}
                    disabled={instructions.length <= 1}
                    aria-label={`Remove step ${idx + 1}`}
                    className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-[#C47C62] hover:bg-[#C47C62]/12 disabled:opacity-30 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Optional Photo URL & Tags */}
          <div className="border-t border-[#173D30]/12 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="rec-image" className="block text-xs font-medium text-[#102B23]/80">
                Image URL <span className="font-normal text-[#102B23]/55">(optional)</span>
              </label>
              <input
                id="rec-image"
                type="url"
                maxLength={500}
                placeholder="https://..."
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="rec-tags" className="block text-xs font-medium text-[#102B23]/80">
                Tags <span className="font-normal text-[#102B23]/55">(optional, comma-separated)</span>
              </label>
              <input
                id="rec-tags"
                type="text"
                placeholder="e.g. quick, vegetarian, weeknight"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3 py-2 text-sm text-[#102B23] placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] rounded-xl border border-[#173D30]/20 px-4 py-2.5 text-sm font-medium text-[#102B23] hover:bg-[#F5F0E6] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Recipe'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
