import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { MouseMascot } from '../components/MouseMascot';
import type { AppTab } from '../types/household';

interface ModulePlaceholderViewProps {
  tab: Exclude<AppTab, 'home' | 'settings'>;
  onBackHome: () => void;
}

const MODULE_META: Record<
  Exclude<AppTab, 'home' | 'settings'>,
  {
    phase: string;
    title: string;
    description: string;
    capabilities: string[];
  }
> = {
  inventory: {
    phase: 'Phase 2 & Phase 6',
    title: 'Kitchen Inventory',
    description:
      'Track fridge, freezer, and pantry batches with optional expiration dates, search, filtering, and FEFO deduction.',
    capabilities: [
      'Separate expiration batches per ingredient',
      'Optional expiration dates with upcoming & expired alerts',
      'Barcode scanning via smartphone camera and Open Food Facts (Phase 6)',
    ],
  },
  recipes: {
    phase: 'Phase 3 & Phase 7',
    title: 'Household Recipes',
    description:
      'Store shared recipes, scale servings proportionally, inspect ingredient availability, and deduct stock only upon confirmed cooking.',
    capabilities: [
      'Real-time ingredient availability against household inventory',
      'Confirmed cooking transactions with FEFO deduction',
      'Deterministic smart recipe suggestions (Phase 7)',
    ],
  },
  shopping: {
    phase: 'Phase 4',
    title: 'Shared Shopping List',
    description:
      'Collaborate in real time across both phones and automatically calculate missing quantities from recipes or weekly meal plans.',
    capabilities: [
      'Automatic subtraction of available inventory from required amounts',
      'Safe unit handling without silent inaccurate conversions',
      'Confirmed purchase flow that adds bought items straight to inventory',
    ],
  },
  'meal-plan': {
    phase: 'Phase 5',
    title: 'Weekly Meal Planner',
    description:
      'Organize Monday through Sunday Lunch and Dinner slots, adjust servings, and generate a combined weekly shopping list.',
    capabilities: [
      'Lunch and Dinner planning across every day of the week',
      'Serving adjustments that recalculate ingredient totals automatically',
      'One-tap weekly shopping list generation without altering stock',
    ],
  },
};

export const ModulePlaceholderView: React.FC<ModulePlaceholderViewProps> = ({
  tab,
  onBackHome,
}) => {
  const meta = MODULE_META[tab];

  return (
    <section className="rounded-3xl bg-[#FFFDF7] border border-[#173D30]/12 p-6 sm:p-8 shadow-xs max-w-2xl mx-auto">
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
        <div className="w-24 h-24 shrink-0">
          <MouseMascot variant="empty" className="w-full h-full" />
        </div>
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs font-semibold text-[#C6A46A]">{meta.phase}</p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-[#102B23]">
            {meta.title}
          </h1>
          <p className="mt-2 text-sm text-[#102B23]/75 leading-relaxed">
            {meta.description}
          </p>

          <ul className="mt-4 space-y-2 text-sm text-[#102B23]/80 text-left border-t border-[#173D30]/10 pt-4">
            {meta.capabilities.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="text-[#173D30] font-semibold" aria-hidden="true">
                  ·
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={onBackHome}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </button>
        </div>
      </div>
    </section>
  );
};
