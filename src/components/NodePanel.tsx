'use client';

import { X } from 'lucide-react';
import { meaningHeading } from '@/components/NodeCard';
import type { InferredStep, NodeExplanation } from '@/lib/flowchart';

/** The full explanation: beside the chart on wide screens, a sheet at the bottom on small ones. */
export default function NodePanel({
  label,
  explanation,
  conceptName,
  source,
  onClose,
}: {
  label: string;
  explanation: NodeExplanation;
  conceptName: string;
  source?: InferredStep;
  onClose: () => void;
}) {
  const meaning = <Section key="meaning" title={meaningHeading(explanation)} text={explanation.detail} />;
  const role = <Section key="role" title={`How it fits into ${conceptName}`} text={explanation.role} />;

  return (
    <aside
      aria-label={`Explanation of ${label}`}
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-10 max-h-[60vh] overflow-auto rounded-t-md border border-gray-200 bg-white p-5 leading-7 text-gray-700 shadow-xl lg:sticky lg:inset-x-auto lg:bottom-auto lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:rounded-md lg:shadow-none"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-bold leading-snug text-navy-900">{label}</h3>
        <button type="button" onClick={onClose} aria-label="Close explanation" className="rounded p-1 hover:bg-gray-100">
          <X className="size-5" />
        </button>
      </div>
      {explanation.lead === 'meaning' ? [meaning, role] : [role, meaning]}
      {source && (
        <p className="mt-4 border-t border-gray-200 pt-4 text-sm leading-6 text-gray-500">
          From your syllabus, p. {source.page}: &ldquo;{source.quote}&rdquo;
        </p>
      )}
    </aside>
  );
}

function Section({ title, text }: { title: string; text: string }) {
  return (
    <section className="mt-4">
      <h4 className="font-medium text-gray-900">{title}</h4>
      <p className="whitespace-pre-line">{text}</p>
    </section>
  );
}
