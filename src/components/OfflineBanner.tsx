import React, { useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useHousehold } from '../context/HouseholdContext';

export const OfflineBanner: React.FC = () => {
  const { isOnline, connectionOk, retryConnection } = useHousehold();
  const [retrying, setRetrying] = useState(false);

  if (isOnline && connectionOk) return null;

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retryConnection();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="status"
      className="bg-[#C47C62] text-[#FFFDF7] px-4 py-2 text-xs font-medium flex flex-wrap items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>
        {!isOnline
          ? 'You are offline. Changes will sync automatically once your internet connection returns.'
          : 'Reconnecting to kitchen sync server… Check mobile data or VPN/Private DNS if this persists.'}
      </span>
      {isOnline && !connectionOk && (
        <button
          type="button"
          onClick={() => void handleRetry()}
          disabled={retrying}
          className="inline-flex items-center gap-1 rounded-lg bg-[#FFFDF7]/20 px-2.5 py-1 text-xs font-semibold text-[#FFFDF7] hover:bg-[#FFFDF7]/30 disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
          {retrying ? 'Retrying…' : 'Retry'}
        </button>
      )}
    </div>
  );
};
