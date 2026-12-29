export type InferredStep = { nodeId: string; page: number; quote: string; reason: string };

export type NodeExplanation = {
  nodeId: string;
  /** "definition" for a term or concept, "context" for an action or decision. */
  kind: 'definition' | 'context';
  /** What the student most needs first: what it means, or how it fits the main concept. */
  lead: 'meaning' | 'role';
  /** Short version of the lead, shown on hover. */
  brief: string;
  /** The full definition or context. May have several paragraphs. */
  detail: string;
  /** The full account of how this component fits the main concept. */
  role: string;
};

export type Explanations = {
  concept: { name: string; description: string };
  nodes: NodeExplanation[];
};

/** True if the Mermaid source defines a node with this ID, e.g. A[...], B{...} or C(...). */
export function hasNode(mermaid: string, nodeId: string): boolean {
  return /^\w+$/.test(nodeId) && new RegExp(`(^|[^\\w])${nodeId}\\s*[\\[\\{\\(]`, 'm').test(mermaid);
}

/** A chart in the student's History list. */
export type SavedChartSummary = {
  id: string;
  title: string;
  summary: string;
  pdfName: string | null;
  inferredCount: number;
  createdAt: string;
};

/** Everything needed to reopen a chart without asking Claude again. */
export type SavedChart = {
  id: string;
  title: string;
  notes: string;
  mermaid: string;
  summary: string;
  inferred: InferredStep[];
  pdfName: string | null;
  explanations: Explanations | null;
  createdAt: string;
};
