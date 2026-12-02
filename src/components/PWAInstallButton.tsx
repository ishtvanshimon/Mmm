import React, { useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="flex items-center gap-2 text-sm font-medium text-[#173D30]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Installed as standalone app</span>
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] transition-colors whitespace-nowrap"
      >
        <Download className="w-4 h-4" />
        Install MMM on Phone
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#173D30]/25 bg-[#FFFDF7] px-4 py-2.5 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors whitespace-nowrap"
      >
        <Smartphone className="w-4 h-4" />
        {isIOS ? 'Install on iPhone / iPad' : 'How to Install App'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#FFFDF7] border border-[#173D30]/15 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <h3 id="pwa-guide-title" className="font-serif text-xl font-semibold text-[#102B23]">
                Install MMM on Your Phone
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close installation guide"
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-[#102B23]/80 list-decimal list-inside leading-relaxed">
                <li>Tap the <strong>Share</strong> icon in Safari’s toolbar.</li>
                <li>Scroll down and select <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch MMM in full-screen mode.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-[#102B23]/80 list-decimal list-inside leading-relaxed">
                <li>Open MMM in <strong>Google Chrome</strong> on your Xiaomi/Poco or Samsung phone.</li>
                <li>Tap the Chrome menu (<strong>⋮</strong>) in the top-right corner.</li>
                <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Confirm to add the MMM icon to your home screen.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-[#173D30] px-4 py-2.5 text-sm font-medium text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
