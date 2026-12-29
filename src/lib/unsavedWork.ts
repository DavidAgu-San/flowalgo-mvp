import type { SavedPlan } from '@/lib/degree';
import type { NewChart } from '@/lib/savedWorkClient';

// Signing in with Google leaves the page, which would lose work done before it.
// It waits in this tab's storage, which the browser clears when the tab closes.

export type UnsavedWork = { charts: NewChart[]; plan: SavedPlan | null };

const KEY = 'flowalgo-unsaved-work';

export function keepUnsavedWork(work: UnsavedWork): void {
  try {
    if (work.charts.length > 0 || work.plan) sessionStorage.setItem(KEY, JSON.stringify(work));
  } catch {
    // Storage is off or full. Signing in still works.
  }
}

/** Returns the kept work once, then forgets it. */
export function takeUnsavedWork(): UnsavedWork {
  try {
    const kept = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (kept) return JSON.parse(kept);
  } catch {
    // Same as nothing kept.
  }
  return { charts: [], plan: null };
}
