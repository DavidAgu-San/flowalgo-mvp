/** Longest notes accepted, about 10 pages of text. Checked in the browser and on the server. */
export const MAX_NOTES_CHARS = 20_000;

/** Longest chart and syllabus quotes accepted back from the browser, well above what /api/generate returns. */
export const MAX_CHART_CHARS = 40_000;
export const MAX_QUOTES_CHARS = 40_000;

// These keep the database inside Neon's free plan: 1 GB, after which Neon refuses every write.
export const MAX_SAVED_CHARTS = 100;
export const MAX_DATABASE_BYTES = 900 * 1024 * 1024;
export const MAX_SAVED_PLANS = 20;
