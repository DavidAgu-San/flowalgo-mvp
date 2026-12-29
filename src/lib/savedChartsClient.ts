import type { Explanations, SavedChart, SavedChartSummary } from '@/lib/flowchart';

/** Browser calls to /api/flowcharts. Each throws an Error with a message that can be shown. */
async function call(path: string, method = 'GET', body?: unknown): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/flowcharts${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Could not reach FlowAlgo. Check your connection.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? 'Something went wrong with your saved flowcharts.');
  }
  return response;
}

export type NewChart = Omit<SavedChart, 'createdAt' | 'pdfName' | 'explanations'> & {
  pdfName?: string;
  explanations?: Explanations;
};

export const savedCharts = {
  list: async (): Promise<SavedChartSummary[]> => (await call('')).json(),
  open: async (id: string): Promise<SavedChart> => (await call(`/${id}`)).json(),
  save: async (chart: NewChart) => void (await call('', 'POST', chart)),
  saveExplanations: async (id: string, explanations: Explanations) => void (await call(`/${id}`, 'PATCH', { explanations })),
  remove: async (id: string) => void (await call(`/${id}`, 'DELETE')),
  removeAll: async () => void (await call('', 'DELETE')),
};
