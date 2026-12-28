'use client';

import { useLayoutEffect, useRef } from 'react';
import type { NodeExplanation } from '@/lib/flowchart';

export function meaningHeading(explanation: NodeExplanation): string {
  return explanation.kind === 'definition' ? 'Definition' : 'Context';
}

const GAP = 12;
const MARGIN = 8;

/** Beside the component if there's room, so the arrows above and below it stay visible. */
function place(anchor: DOMRect, card: DOMRect): { left: number; top: number } {
  const maxLeft = document.documentElement.clientWidth - card.width - MARGIN;
  const maxTop = window.innerHeight - card.height - MARGIN;
  const clamp = (value: number, max: number) => Math.max(MARGIN, Math.min(value, max));

  const middle = clamp(anchor.top + anchor.height / 2 - card.height / 2, maxTop);
  if (anchor.right + GAP <= maxLeft) return { left: anchor.right + GAP, top: middle };
  if (anchor.left - GAP - card.width >= MARGIN) return { left: anchor.left - GAP - card.width, top: middle };

  const left = clamp(anchor.left + anchor.width / 2 - card.width / 2, maxLeft);
  const below = anchor.bottom + GAP;
  return { left, top: below <= maxTop ? below : clamp(anchor.top - GAP - card.height, maxTop) };
}

export default function NodeCard({
  anchor,
  label,
  explanation,
  conceptName,
  onOpen,
  onPointerEnter,
  onPointerLeave,
}: {
  anchor: Element;
  label: string;
  explanation: NodeExplanation;
  conceptName: string;
  onOpen: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);

  // Follow the component while the page or the chart scrolls.
  useLayoutEffect(() => {
    const update = () => {
      if (!card.current) return;
      const { left, top } = place(anchor.getBoundingClientRect(), card.current.getBoundingClientRect());
      card.current.style.left = `${left}px`;
      card.current.style.top = `${top}px`;
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchor, explanation]);

  return (
    <div
      ref={card}
      data-node-card
      role="status"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className="fixed z-10 max-h-[calc(100vh-1rem)] w-80 max-w-[calc(100vw-1rem)] overflow-auto rounded-md border border-gray-200 bg-white p-4 text-sm leading-6 text-gray-700 shadow-xl"
    >
      <p className="font-bold text-navy-900">{label}</p>
      <p className="mt-2 font-medium text-gray-900">
        {explanation.lead === 'meaning' ? meaningHeading(explanation) : `How it fits into ${conceptName}`}
      </p>
      <p>{explanation.brief}</p>
      <button type="button" onClick={onOpen} className="mt-2 text-brand underline underline-offset-2">
        Full explanation
      </button>
    </div>
  );
}
