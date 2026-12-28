'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import mermaid from 'mermaid';
import NodeCard from '@/components/NodeCard';
import NodePanel from '@/components/NodePanel';
import type { Explanations, InferredStep } from '@/lib/flowchart';

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  theme: 'base',
  themeVariables: {
    primaryColor: '#eef3fb',
    primaryBorderColor: '#1d4f9e',
    primaryTextColor: '#0a1f44',
    lineColor: '#1d4f9e',
    secondaryColor: '#fff8db',
    tertiaryColor: '#ffffff',
    fontFamily: 'Roboto, system-ui, sans-serif',
  },
});

// Leaves time to move the pointer from a component onto its card.
const CLOSE_DELAY_MS = 150;

/** Mermaid gives each node element an ID like "<svg id>-flowchart-<node id>-<index>". */
function nodeIdOf(element: Element): string | undefined {
  return element.id.match(/-flowchart-(\w+)-\d+$/)?.[1];
}

export default function MermaidDiagram({
  chart,
  explanations,
  inferred,
  onRender,
}: {
  chart: string;
  /** Makes each explained component show a card on hover, focus, or tap, and a side panel on click. */
  explanations?: Explanations;
  inferred?: InferredStep[];
  onRender?: (svg: string) => void;
}) {
  const id = useId().replace(/:/g, '');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [active, setActive] = useState<{ nodeId: string; element: Element } | null>(null);
  // The component whose full explanation is open in the side panel.
  const [selected, setSelected] = useState<{ nodeId: string; element: Element } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // React rewrites the SVG whenever this object changes, which would drop the attributes set below.
  const html = useMemo(() => ({ __html: svg }), [svg]);

  useEffect(() => {
    if (!chart) return;
    let cancelled = false;

    mermaid
      .render(`mermaid-${id}`, chart)
      .then(({ svg }) => {
        if (cancelled) return;
        setSvg(svg);
        setError('');
        onRender?.(svg);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSvg('');
        setError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
    };
  }, [chart, id, onRender]);

  // Let keyboard and screen-reader users reach the explained components too.
  useEffect(() => {
    const explained = new Set(explanations?.nodes.map((node) => node.nodeId));
    container.current?.querySelectorAll('g.node').forEach((element) => {
      if (!explained.has(nodeIdOf(element) ?? '')) return;
      element.setAttribute('tabindex', '0');
      element.setAttribute('role', 'button');
      element.setAttribute('aria-label', `Explain: ${element.textContent?.trim()}`);
    });
  }, [svg, explanations]);

  useEffect(() => {
    if (!selected) return;
    selected.element.setAttribute('data-selected', '');
    return () => selected.element.removeAttribute('data-selected');
  }, [selected]);

  // Escape closes the card first, then the panel.
  useEffect(() => {
    if (!active && !selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (active) setActive(null);
      else setSelected(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [active, selected]);

  useEffect(() => {
    if (!active) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest('[data-node-card]') && !active.element.contains(target)) setActive(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [active]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  function keepOpen() {
    clearTimeout(closeTimer.current);
  }

  function closeSoon() {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setActive(null), CLOSE_DELAY_MS);
  }

  function explainedNode(target: EventTarget) {
    const element = (target as Element).closest('g.node[tabindex]');
    const nodeId = element && nodeIdOf(element);
    return nodeId ? { nodeId, element } : null;
  }

  function openCard(target: EventTarget) {
    const node = explainedNode(target);
    if (!node) return;
    keepOpen();
    setActive((current) => (current?.element === node.element ? current : node));
  }

  function openPanel(node: { nodeId: string; element: Element } | null) {
    if (!node) return;
    setSelected(node);
    setActive(null);
  }

  if (error) {
    return (
      <div className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
        <p className="font-semibold">Mermaid could not render this diagram.</p>
        <pre className="mt-2 whitespace-pre-wrap">{error}</pre>
      </div>
    );
  }

  // A new chart replaces the SVG, so ignore an element that is no longer on the page.
  const find = (node: typeof active) =>
    node?.element.isConnected ? explanations?.nodes.find((item) => item.nodeId === node.nodeId) : undefined;
  const cardExplanation = find(active);
  const panelExplanation = find(selected);

  return (
    <div className={panelExplanation ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-6' : undefined}>
      <div
        ref={container}
        className="flowchart overflow-auto [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
        onPointerOver={(e) => e.pointerType === 'mouse' && openCard(e.target)}
        onPointerOut={(e) => e.pointerType === 'mouse' && closeSoon()}
        onClick={(e) => {
          // Touch has no hover, so a tap shows the card, which has a button for the panel.
          if ((e.nativeEvent as PointerEvent).pointerType === 'touch') openCard(e.target);
          else openPanel(explainedNode(e.target));
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          openPanel(explainedNode(e.target));
        }}
        onFocus={(e) => openCard(e.target)}
        onBlur={closeSoon}
        dangerouslySetInnerHTML={html}
      />
      {active && cardExplanation && explanations && (
        <NodeCard
          key={active.nodeId}
          anchor={active.element}
          label={active.element.textContent?.trim() ?? ''}
          explanation={cardExplanation}
          conceptName={explanations.concept.name}
          onOpen={() => openPanel(active)}
          onPointerEnter={keepOpen}
          onPointerLeave={closeSoon}
        />
      )}
      {selected && panelExplanation && explanations && (
        <NodePanel
          key={selected.nodeId}
          label={selected.element.textContent?.trim() ?? ''}
          explanation={panelExplanation}
          conceptName={explanations.concept.name}
          source={inferred?.find((step) => step.nodeId === selected.nodeId)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
