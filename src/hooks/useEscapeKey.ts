import { useEffect } from 'react';

/**
 * Invokes `onEscape` when the Escape key is pressed while `active` is true.
 * Pass `open && !submitting` so dialogs cannot be dismissed mid-transaction.
 */
export function useEscapeKey(active: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!active) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onEscape();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, onEscape]);
}
