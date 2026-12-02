import React from 'react';
import { Cloud, CloudOff, RefreshCw, Settings } from 'lucide-react';
import type { AppTab, SyncStatus } from '../types/household';

interface TopBarProps {
  householdName?: string;
  syncStatus: SyncStatus;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const SYNC_LABELS: Record<SyncStatus, string> = {
  connecting: 'Connecting',
  synced: 'Synced',
  syncing: 'Syncing',
  offline: 'Offline',
  error: 'Sync issue',
};

export const TopBar: React.FC<TopBarProps> = ({
  householdName,
  syncStatus,
  activeTab,
  onSelectTab,
}) => {
  const isSettings = activeTab === 'settings';

  return (
    <header className="sticky top-0 z-30 bg-[#F5F0E6]/92 backdrop-blur-md border-b border-[#173D30]/10 pt-safe">
      <div className="mx-auto flex h-[52px] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-baseline gap-2 min-h-[44px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173D30] whitespace-nowrap shrink-0"
        >
          <span className="font-serif text-xl font-bold tracking-tight text-[#173D30]">
            MMM
          </span>
          {householdName && (
            <span className="hidden sm:inline text-xs font-medium text-[#102B23]/65 truncate max-w-[180px]">
              · {householdName}
            </span>
          )}
        </button>

        {/* Desktop inline navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {(
            [
              ['home', 'Home'],
              ['inventory', 'Inventory'],
              ['recipes', 'Recipes'],
              ['shopping', 'Shopping'],
              ['meal-plan', 'Meal Plan'],
            ] as const
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#173D30] text-[#173D30] font-semibold'
                    : 'border-transparent text-[#102B23]/70 hover:text-[#173D30]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
              syncStatus === 'offline' || syncStatus === 'error'
                ? 'text-[#C47C62]'
                : 'text-[#173D30]/75'
            }`}
          >
            {syncStatus === 'offline' || syncStatus === 'error' ? (
              <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : syncStatus === 'syncing' || syncStatus === 'connecting' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{SYNC_LABELS[syncStatus]}</span>
          </span>

          <button
            type="button"
            onClick={() => onSelectTab(isSettings ? 'home' : 'settings')}
            aria-label={isSettings ? 'Close Settings' : 'Open Settings'}
            aria-current={isSettings ? 'page' : undefined}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
              isSettings
                ? 'bg-[#173D30] text-[#FFFDF7]'
                : 'text-[#173D30] hover:bg-[#173D30]/8'
            }`}
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  );
};
