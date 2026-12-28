'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import mermaid from 'mermaid';
import NodeCard from '@/components/NodeCard';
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
  /** Makes each explained component show a card on hover, focus, or tap. */
  explanations?: Explanations;
  inferred?: InferredStep[];
  onRender?: (svg: string) => void;
}) {
  const id = useId().replace(/:/g, '');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [active, setActive] = useState<{ nodeId: string; element: Element } | null>(null);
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
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActive(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest('[data-node-card]') && !active.element.contains(target)) setActive(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [active]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  function keepOpen() {
    clearTimeout(closeTimer.current);
  }

  function closeSoon() {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setActive(null), CLOSE_DELAY_MS);
  }

  function openFrom(target: EventTarget) {
    const element = (target as Element).closest('g.node[tabindex]');
    const nodeId = element && nodeIdOf(element);
    if (!nodeId) return;
    keepOpen();
    setActive((current) => (current?.element === element ? current : { nodeId, element }));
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
  const explanation = active?.element.isConnected
    ? explanations?.nodes.find((node) => node.nodeId === active.nodeId)
    : undefined;

  return (
    <>
      <div
        ref={container}
        className="flowchart overflow-auto [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
        onPointerOver={(e) => e.pointerType === 'mouse' && openFrom(e.target)}
        onPointerOut={(e) => e.pointerType === 'mouse' && closeSoon()}
        onClick={(e) => openFrom(e.target)}
        onFocus={(e) => openFrom(e.target)}
        onBlur={closeSoon}
        dangerouslySetInnerHTML={html}
      />
      {active && explanation && explanations && (
        <NodeCard
          key={active.nodeId}
          anchor={active.element}
          label={active.element.textContent?.trim() ?? ''}
          explanation={explanation}
          conceptName={explanations.concept.name}
          source={inferred?.find((step) => step.nodeId === active.nodeId)}
          onPointerEnter={keepOpen}
          onPointerLeave={closeSoon}
        />
      )}
    </>
  );
}
