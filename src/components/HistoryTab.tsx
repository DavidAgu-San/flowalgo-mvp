'use client';

import { FileText } from 'lucide-react';
import { useState } from 'react';
import PortalCard from '@/components/portal/PortalCard';
import type { SavedChartSummary } from '@/lib/flowchart';

export type HistoryEntry = SavedChartSummary & { saved: boolean };

export default function HistoryTab({
  entries,
  status,
  error,
  onOpen,
  onDelete,
  onDeleteAll,
  onSignIn,
}: {
  entries: HistoryEntry[];
  /** "session" when nothing is saved to an account, because the student isn't signed in or saving is off. */
  status: 'session' | 'loading' | 'ready';
  error: string;
  onOpen: (entry: HistoryEntry) => void;
  onDelete: (entry: HistoryEntry) => void;
  onDeleteAll: () => void;
  /** Left out when signing in isn't possible or already done. */
  onSignIn?: () => void;
}) {
  return (
    <>
      {error && <p className="mb-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {onSignIn && (
        <p className="mb-6 rounded border border-gold-400 bg-gold-50 p-4 text-sm text-gray-700">
          These flowcharts disappear when you close or reload the page.{' '}
          <button type="button" onClick={onSignIn} className="text-brand underline underline-offset-2">
            Sign in with Google
          </button>{' '}
          to keep them.
        </p>
      )}
      {entries.length === 0 ? (
        <PortalCard title="History" pinned={false}>
          <div className="flex h-full min-h-40 items-center justify-center rounded border border-dashed border-gray-300 p-6 text-center text-gray-500">
            {status === 'loading'
              ? 'Loading your flowcharts…'
              : status === 'ready'
                ? 'Flowcharts you generate are saved here.'
                : 'Flowcharts you generate in this session show up here.'}
          </div>
        </PortalCard>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {entries.map((entry) => (
            <PortalCard key={entry.id} title={entry.title || 'Untitled'} pinned={false} bodyClassName="flex flex-col">
              <p className="text-xs uppercase tracking-wider text-gray-500">
                {new Date(entry.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                {status !== 'session' && !entry.saved && ' · Not saved'}
              </p>
              <p className="mt-2 line-clamp-4 flex-1 text-sm leading-6 text-gray-700">{entry.summary}</p>
              {entry.pdfName && (
                <p className="mt-2 flex items-center gap-1 truncate text-xs text-gray-500" title={entry.pdfName}>
                  <FileText className="size-3.5 shrink-0" />
                  {entry.pdfName}
                  {entry.inferredCount > 0 && ` · ${entry.inferredCount} step${entry.inferredCount === 1 ? '' : 's'} from syllabus`}
                </p>
              )}
              <div className="mt-4 flex items-center justify-between gap-3">
                <button type="button" onClick={() => onOpen(entry)} className="text-brand underline underline-offset-2">
                  Open flowchart
                </button>
                <ConfirmButton label="Delete" confirm="Delete for good" onConfirm={() => onDelete(entry)} />
              </div>
            </PortalCard>
          ))}
        </div>
      )}
      {status === 'ready' && entries.some((entry) => entry.saved) && (
        <div className="mt-6 text-right">
          <ConfirmButton label="Delete all saved flowcharts" confirm="Delete all of them for good" onConfirm={onDeleteAll} />
        </div>
      )}
    </>
  );
}

/** Asks once more before it acts. Moving away from it cancels. */
function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
      onBlur={() => setAsking(false)}
      className={`text-sm underline underline-offset-2 ${asking ? 'font-medium text-red-700' : 'text-gray-500'}`}
    >
      {asking ? confirm : label}
    </button>
  );
}
