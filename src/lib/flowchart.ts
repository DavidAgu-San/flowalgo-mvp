export type InferredStep = { nodeId: string; page: number; quote: string; reason: string };

export type NodeExplanation = {
  nodeId: string;
  /** "definition" for a term or concept, "context" for an action or decision. */
  kind: 'definition' | 'context';
  /** The definition or context itself. */
  detail: string;
  /** How this component fits the main concept. */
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
