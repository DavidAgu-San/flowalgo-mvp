import type { SavedPlan, SavedPlanSummary } from '@/lib/degree';
import type { Explanations, SavedChart, SavedChartSummary } from '@/lib/flowchart';

// Each call throws an Error with a message that can be shown.

async function call(path: string, method = 'GET', body?: unknown): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Could not reach FlowAlgo. Check your connection.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? 'Something went wrong with your saved work.');
  }
  return response;
}

export type NewChart = Omit<SavedChart, 'createdAt' | 'pdfName' | 'explanations'> & {
  pdfName?: string;
  explanations?: Explanations;
};

export const savedCharts = {
  list: async (): Promise<SavedChartSummary[]> => (await call('flowcharts')).json(),
  open: async (id: string): Promise<SavedChart> => (await call(`flowcharts/${id}`)).json(),
  save: async (chart: NewChart) => void (await call('flowcharts', 'POST', chart)),
  saveExplanations: async (id: string, explanations: Explanations) => void (await call(`flowcharts/${id}`, 'PATCH', { explanations })),
  remove: async (id: string) => void (await call(`flowcharts/${id}`, 'DELETE')),
  removeAll: async () => void (await call('flowcharts', 'DELETE')),
};

export const savedPlans = {
  list: async (): Promise<SavedPlanSummary[]> => (await call('degree-plans')).json(),
  open: async (id: string): Promise<SavedPlan> => (await call(`degree-plans/${id}`)).json(),
  /** Creates the plan, or updates its settings. */
  save: async ({ id, ...plan }: SavedPlan) => void (await call(`degree-plans/${id}`, 'PUT', plan)),
  remove: async (id: string) => void (await call(`degree-plans/${id}`, 'DELETE')),
};
