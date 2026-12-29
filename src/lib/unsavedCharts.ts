import type { NewChart } from '@/lib/savedChartsClient';

// Signing in with Google leaves the page, which would lose charts made before it.
// They wait in this tab's storage, which the browser clears when the tab closes.

const KEY = 'flowalgo-unsaved-charts';

export function keepUnsavedCharts(charts: NewChart[]): void {
  try {
    if (charts.length > 0) sessionStorage.setItem(KEY, JSON.stringify(charts));
  } catch {
    // Storage is off or full. Signing in still works.
  }
}

/** Returns the kept charts once, then forgets them. */
export function takeUnsavedCharts(): NewChart[] {
  try {
    const kept = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return kept ? JSON.parse(kept) : [];
  } catch {
    return [];
  }
}
