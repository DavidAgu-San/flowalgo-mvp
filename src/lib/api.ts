/**
 * Browser client for the FlowAlgo API (API Gateway + Lambda, reached through CloudFront at /api).
 *
 * Generating a flowchart is asynchronous: the browser queues a job, then polls until the
 * worker Lambda finishes it. PDFs go straight from the browser to S3 with a presigned form.
 */

export type InferredStep = { nodeId: string; page: number; quote: string; reason: string };
export type JobStatus = 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';

export type Job = {
  id: string;
  status: JobStatus;
  source: 'web' | 's3';
  title: string;
  notes: string;
  pdfName?: string;
  summary?: string;
  mermaid?: string;
  inferred: InferredStep[];
  error?: string;
  createdAt: string;
};

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;
const OWNER_KEY = 'flowalgo-owner-id';

let memoryOwnerId: string | undefined;

/**
 * An anonymous ID for this browser, so History shows only your own flowcharts.
 * Falls back to an in-memory ID when browser storage is unavailable (e.g. private mode).
 */
export function getOwnerId(): string {
  try {
    const saved = localStorage.getItem(OWNER_KEY);
    if (saved) return saved;
    const id = crypto.randomUUID();
    localStorage.setItem(OWNER_KEY, id);
    return id;
  } catch {
    memoryOwnerId ??= crypto.randomUUID();
    return memoryOwnerId;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status}).`);
  return data as T;
}

/** Uploads a PDF directly to S3 and returns its key. */
export async function uploadPdf(file: File): Promise<string> {
  const { key, url, fields } = await request<{ key: string; url: string; fields: Record<string, string> }>('/uploads', {
    method: 'POST',
    body: JSON.stringify({ contentType: file.type, size: file.size }),
  });
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append('file', file); // must come last
  const upload = await fetch(url, { method: 'POST', body: form });
  if (!upload.ok) throw new Error('Could not upload the PDF. Try again.');
  return key;
}

export function createJob(input: { notes: string; pdfKey?: string; pdfName?: string }): Promise<Job> {
  return request<Job>('/jobs', {
    method: 'POST',
    body: JSON.stringify({ ...input, owner: getOwnerId() }),
  });
}

export function getJob(id: string): Promise<Job> {
  return request<Job>(`/jobs/${encodeURIComponent(id)}`);
}

/** Polls a job until it finishes. Calls onUpdate with each status along the way. */
export async function waitForJob(id: string, onUpdate?: (job: Job) => void): Promise<Job> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const job = await getJob(id);
    onUpdate?.(job);
    if (job.status === 'DONE') return job;
    if (job.status === 'FAILED') throw new Error(job.error ?? 'The flowchart could not be generated.');
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error('This is taking longer than expected. Check History in a minute.');
}

export async function fetchHistory(): Promise<Job[]> {
  const { items } = await request<{ items: Job[] }>(`/history?owner=${encodeURIComponent(getOwnerId())}`);
  return items;
}
