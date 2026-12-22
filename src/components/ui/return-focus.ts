import { useRef } from 'react';

// Radix returns focus to its own Trigger; these dialogs are opened by ordinary buttons, so the
// opener is noted as the dialog takes focus and focused again when it closes.
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (event: Event) => {
      const element = opener.current;
      if (!element?.isConnected) return;
      event.preventDefault();
      element.focus();
    },
  };
}
