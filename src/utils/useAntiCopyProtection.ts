import { useEffect } from 'react';

/**
 * Global anti-copy & inspect deterrence hook:
 * - Preserves normal right-click context menu across the entire app
 * - Blocks common DevTools & view-source keyboard shortcuts
 *   (F12, Ctrl+Shift+I/J/C, Ctrl+U, Cmd+Option+I/J/C/U)
 * - Prevents image dragging (dragstart on <img>)
 * Keeps normal typing, editing, right-click, and form interaction working smoothly.
 */
export function useAntiCopyProtection(): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      // F12
      if (e.key === 'F12' || e.keyCode === 123) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Ctrl+Shift+I / J / C (Windows/Linux) or Cmd+Option+I / J / C (macOS)
      if (
        (e.ctrlKey && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Ctrl+U / Cmd+Option+U (View Source)
      if (
        (e.ctrlKey && !e.shiftKey && !e.altKey && key === 'u') ||
        (e.metaKey && e.altKey && key === 'u')
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Ctrl+S / Cmd+S (Save webpage HTML)
      if (isCtrlOrMeta && !e.shiftKey && !e.altKey && key === 's') {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'IMG' || target.closest('img'))) {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('dragstart', handleDragStart, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('dragstart', handleDragStart, true);
    };
  }, []);
}
