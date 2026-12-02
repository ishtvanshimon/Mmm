import React from 'react';
import { BookOpen, CalendarDays, Home, Package, ShoppingBag } from 'lucide-react';
import type { AppTab } from '../types/household';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const NAV_ITEMS: {
  id: Exclude<AppTab, 'settings'>;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'recipes', label: 'Recipes', icon: BookOpen },
  { id: 'shopping', label: 'Shopping', icon: ShoppingBag },
  { id: 'meal-plan', label: 'Meal Plan', icon: CalendarDays },
];

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FFFDF7]/95 backdrop-blur-md border-t border-[#173D30]/12 pb-safe"
    >
      <div className="grid grid-cols-5 h-16 items-center px-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[44px] min-w-[44px] flex flex-col items-center justify-center rounded-xl transition-colors ${
                active
                  ? 'text-[#173D30]'
                  : 'text-[#102B23]/55 hover:text-[#173D30]'
              }`}
            >
              <Icon
                className="w-[21px] h-[21px]"
                strokeWidth={active ? 2.25 : 1.75}
              />
              <span
                className={`mt-1 text-[10px] tracking-tight whitespace-nowrap ${
                  active ? 'font-semibold text-[#173D30]' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
