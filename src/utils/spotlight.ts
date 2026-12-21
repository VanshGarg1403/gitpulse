import type { PointerEvent } from 'react';

/**
 * Updates CSS custom properties (--mx, --my) on a `.spotlight-card` element
 * so its radial color glow and border highlight track the cursor without
 * triggering React re-renders.
 */
export function handleSpotlightMove(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  el.style.setProperty('--my', `${e.clientY - rect.top}px`);
}
