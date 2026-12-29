'use client';

import { BookOpen, Code2, Copy, Download, FileText, List, Paperclip, RotateCcw, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import DegreeTab from '@/components/DegreeTab';
import HistoryTab, { type HistoryEntry } from '@/components/HistoryTab';
import MermaidDiagram from '@/components/MermaidDiagram';
import SaveStatus, { type SaveState } from '@/components/SaveStatus';
import PortalCard, { ActionTile } from '@/components/portal/PortalCard';
import PortalHeader from '@/components/portal/PortalHeader';
import TabNav, { TABS, type Tab } from '@/components/portal/TabNav';
import type { Explanations, InferredStep, SavedChartSummary } from '@/lib/flowchart';
import { MAX_NOTES_CHARS } from '@/lib/limits';
import type { SavedPlan } from '@/lib/degree';
import { savedCharts } from '@/lib/savedWorkClient';
import { TEMPLATES } from '@/lib/templates';
import { keepUnsavedWork, takeUnsavedWork } from '@/lib/unsavedWork';
import { SAVING_ENABLED, signInWithGoogle, signOut, useAccount } from '@/lib/useAccount';

// Keep in sync with MAX_PDF_BYTES in api/generate/route.ts.
const MAX_PDF_BYTES = 3 * 1024 * 1024;

type Result = {
  id: string;
  title: string;
  notes: string;
  mermaid: string;
  summary: string;
  inferred: InferredStep[];
  pdfName?: string;
  createdAt: string;
};
type ExplanationState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: Explanations };
type Attachment = { name: string; data: string };

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    // Result is "data:application/pdf;base64,<data>"; keep only <data>.
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function Home() {
  const [tab, setTab] = useState<Tab>('Home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [plannerOpened, setPlannerOpened] = useState(false);

  const [notes, setNotes] = useState(TEMPLATES[0].notes);
  const [result, setResult] = useState<Result | null>(null);
  // Keyed by result ID, so reopening a chart from History doesn't ask Claude again.
  const [explanations, setExplanations] = useState<Record<string, ExplanationState>>({});
  const [svg, setSvg] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  // Charts made on this page, saved or not.
  const [history, setHistory] = useState<Result[]>([]);
  const { account, pending: accountPending } = useAccount();
  const [saves, setSaves] = useState<Record<string, SaveState>>({});
  // The student's saved charts. Null until History is opened.
  const [savedList, setSavedList] = useState<SavedChartSummary[] | null>(null);
  // The degree plan on screen while it isn't saved, and one brought back after signing in.
  const unsavedPlanRef = useRef<SavedPlan | null>(null);
  const [restoredPlan, setRestoredPlan] = useState<SavedPlan | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [pdf, setPdf] = useState<Attachment | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function attachPdf(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setError('Please choose a PDF file.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setError('That PDF is larger than 3 MB. Try a shorter excerpt of the syllabus.');
      return;
    }
    try {
      setPdf({ name: file.name, data: await readAsBase64(file) });
      setError('');
    } catch {
      setError('Could not read that file.');
    }
  }

  const handleRender = useCallback((renderedSvg: string) => setSvg(renderedSvg), []);

  function goTo(next: Tab) {
    setTab(next);
    if (next === 'Degree Routes') setPlannerOpened(true);
    setMenuOpen(false);
    // Only asked for when History is opened, to let the database sleep.
    if (next === 'History' && account) void loadSavedList();
  }

  const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

  async function loadSavedList() {
    setHistoryError('');
    try {
      setSavedList(await savedCharts.list());
    } catch (err) {
      setHistoryError(messageOf(err));
      setSavedList((list) => list ?? []);
    }
  }

  /** Saves the chart to the student's account. Returns whether it worked. */
  const save = useCallback(async (chart: Result, data?: Explanations): Promise<boolean> => {
    const update = (state: SaveState) => setSaves((all) => ({ ...all, [chart.id]: state }));
    update({ status: 'saving' });
    try {
      await savedCharts.save({ ...chart, explanations: data });
      update({ status: 'saved' });
      return true;
    } catch (err) {
      update({ status: 'error', message: err instanceof Error ? err.message : String(err) });
      return false;
    }
  }, []);

  const readyExplanations = (id: string): Explanations | undefined => {
    const state = explanations[id];
    return state?.status === 'ready' ? state.data : undefined;
  };

  async function signIn() {
    keepUnsavedWork({
      charts: history.map((chart) => ({ ...chart, explanations: readyExplanations(chart.id) })),
      plan: unsavedPlanRef.current,
    });
    try {
      await signInWithGoogle();
    } catch (err) {
      takeUnsavedWork();
      setError(messageOf(err));
      setHistoryError(messageOf(err));
    }
  }

  // Back from Google: show the work done before signing in, and save it.
  const signedIn = Boolean(account);
  useEffect(() => {
    if (accountPending) return;
    async function restore() {
      const { charts: kept, plan } = takeUnsavedWork();
      if (plan) {
        setRestoredPlan(plan);
        setPlannerOpened(true);
        if (kept.length === 0) setTab('Degree Routes');
      }
      if (kept.length === 0) return;
      const charts = kept.map((chart) => ({ ...chart, createdAt: new Date().toISOString() }));
      setHistory((h) => [...h, ...charts]);
      setExplanations((all) => ({
        ...all,
        ...Object.fromEntries(
          // Explanations that weren't finished are offered again, not requested again: each request costs credit.
          kept.map((chart) => [chart.id, chart.explanations ? { status: 'ready', data: chart.explanations } : { status: 'error' }]),
        ),
      }));
      setResult((current) => current ?? charts[0]);
      setNotes(charts[0].notes);
      if (!signedIn) return;
      // Oldest first, so History keeps their order.
      for (const chart of [...charts].reverse()) await save(chart, kept.find((k) => k.id === chart.id)?.explanations);
    }
    void restore();
  }, [accountPending, signedIn, save]);

  function startOver() {
    setNotes('');
    setPdf(null);
    setResult(null);
    setSvg('');
    setError('');
    setShowCode(false);
    goTo('Home');
  }

  /** Writes the explanations and, if the chart gets saved, adds them to it. */
  async function explain({ id, notes, mermaid, inferred }: Result, saved: Promise<boolean>) {
    const show = (state: ExplanationState) => setExplanations((all) => ({ ...all, [id]: state }));
    show({ status: 'loading' });
    let data: Explanations;
    try {
      const response = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes, mermaid, inferred }),
      });
      if (!response.ok) throw new Error(`Explain request failed: ${response.status}`);
      data = await response.json();
      show({ status: 'ready', data });
    } catch (err) {
      console.error(err);
      show({ status: 'error' });
      return;
    }
    if (!(await saved)) return;
    try {
      await savedCharts.saveExplanations(id, data);
    } catch (err) {
      setSaves((all) => ({ ...all, [id]: { status: 'error', message: messageOf(err) } }));
    }
  }

  /** Saves again after a failure. The chart may already be there without its explanations. */
  async function retrySave(chart: Result) {
    const data = readyExplanations(chart.id);
    if (!(await save(chart, data)) || !data) return;
    try {
      await savedCharts.saveExplanations(chart.id, data);
    } catch (err) {
      setSaves((all) => ({ ...all, [chart.id]: { status: 'error', message: messageOf(err) } }));
    }
  }

  async function generateFlowchart() {
    // Not a maxLength on the text box: that would cut off pasted notes without saying so.
    if (notes.trim().length > MAX_NOTES_CHARS) {
      setError(`Notes are limited to ${MAX_NOTES_CHARS.toLocaleString()} characters. Try one topic at a time.`);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes, pdf: pdf?.data }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Something went wrong.');
      const next: Result = {
        id: crypto.randomUUID(),
        title: notes.trim().split('\n')[0].replace(/^[-\d.\s]+/, '').slice(0, 60),
        notes,
        mermaid: data.mermaid,
        summary: data.summary,
        inferred: data.inferred,
        pdfName: pdf?.name,
        createdAt: new Date().toISOString(),
      };
      setSvg('');
      setResult(next);
      setHistory((h) => [next, ...h]);
      void explain(next, account ? save(next) : Promise.resolve(false));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  function downloadSvg() {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'flowchart.svg';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyCode() {
    if (!result) return;
    await navigator.clipboard.writeText(result.mermaid);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function show(chart: Result) {
    setNotes(chart.notes);
    setSvg('');
    setResult(chart);
    goTo('Home');
  }

  async function openHistory(entry: HistoryEntry) {
    const here = history.find((chart) => chart.id === entry.id);
    if (here) return show(here);
    setHistoryError('');
    try {
      const { explanations: data, pdfName, ...chart } = await savedCharts.open(entry.id);
      const opened = { ...chart, pdfName: pdfName ?? undefined };
      setHistory((h) => [opened, ...h]);
      setSaves((all) => ({ ...all, [chart.id]: { status: 'saved' } }));
      setExplanations((all) => ({ ...all, [chart.id]: data ? { status: 'ready', data } : { status: 'error' } }));
      show(opened);
    } catch (err) {
      setHistoryError(messageOf(err));
    }
  }

  /** Forgets charts on this page, after they were deleted from the account. */
  function forget(isGone: (id: string) => boolean) {
    setHistory((h) => h.filter((chart) => !isGone(chart.id)));
    setSavedList((list) => list?.filter((chart) => !isGone(chart.id)) ?? null);
    if (result && isGone(result.id)) {
      setResult(null);
      setSvg('');
    }
  }

  async function deleteHistory(entry: HistoryEntry) {
    setHistoryError('');
    try {
      if (account) await savedCharts.remove(entry.id);
      forget((id) => id === entry.id);
    } catch (err) {
      setHistoryError(messageOf(err));
    }
  }

  async function deleteAllSaved() {
    setHistoryError('');
    try {
      await savedCharts.removeAll();
      const saved = new Set(savedList?.map((chart) => chart.id));
      forget((id) => saved.has(id) || saves[id]?.status === 'saved');
    } catch (err) {
      setHistoryError(messageOf(err));
    }
  }

  const savedIds = new Set(savedList?.map((chart) => chart.id));
  const historyEntries: HistoryEntry[] = [
    ...history
      .filter((chart) => !savedIds.has(chart.id))
      .map((chart) => ({
        ...chart,
        pdfName: chart.pdfName ?? null,
        inferredCount: chart.inferred.length,
        saved: saves[chart.id]?.status === 'saved',
      })),
    ...(savedList ?? []).map((chart) => ({ ...chart, saved: true })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const canSignIn = SAVING_ENABLED && !account && !accountPending;

  const explanation = result ? explanations[result.id] : undefined;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <PortalHeader
        account={account}
        onSignIn={canSignIn ? signIn : undefined}
        onSignOut={signOut}
        onMenu={() => setMenuOpen(true)}
        onHistory={() => goTo('History')}
        onHelp={() => goTo('Help')}
      />
      <TabNav active={tab} onChange={goTo} onNew={startOver} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
        {tab === 'Home' && (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            <PortalCard title="Process Notes" className="md:col-span-2" bodyClassName="flex flex-col">
              <textarea
                className="min-h-56 w-full flex-1 resize-y rounded border border-gray-300 p-4 font-mono text-sm leading-6 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Paste process notes..."
              />
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={generateFlowchart}
                  disabled={loading || !notes.trim()}
                  className="inline-flex items-center gap-2 rounded bg-navy-800 px-5 py-3 font-medium text-white transition hover:bg-navy-700 disabled:opacity-50"
                >
                  <Sparkles className="size-4 text-gold-400" />
                  {loading ? 'Generating…' : 'Generate Flowchart'}
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => attachPdf(e.target.files?.[0])}
                />
                {pdf ? (
                  <span className="inline-flex items-center gap-2 rounded border border-gold-400 bg-gold-50 px-3 py-2 text-sm text-gray-800">
                    <FileText className="size-4 shrink-0 text-gold-500" />
                    <span className="max-w-48 truncate" title={pdf.name}>{pdf.name}</span>
                    <button type="button" onClick={() => setPdf(null)} aria-label="Remove syllabus" className="rounded p-0.5 hover:bg-gold-400/30">
                      <X className="size-4" />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className="inline-flex items-center gap-2 rounded border border-gray-300 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Paperclip className="size-4" />
                    Attach syllabus (PDF)
                  </button>
                )}
                <button type="button" onClick={() => goTo('Templates')} className="text-sm text-brand underline underline-offset-2">
                  Browse templates
                </button>
              </div>
              <p className="mt-2 text-xs text-gray-500">
                Optional. Up to 3 MB / 20 pages. Gaps in your notes are filled from the syllabus and highlighted with a dashed outline.
              </p>
              {error && (
                <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>
              )}
            </PortalCard>

            <PortalCard title="Quick Actions">
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
                <ActionTile label="Download SVG" icon={<Download className="size-5" />} onClick={downloadSvg} disabled={!svg} />
                <ActionTile label={copied ? 'Copied!' : 'Copy Mermaid'} icon={<Copy className="size-5" />} onClick={copyCode} disabled={!result} />
                <ActionTile label={showCode ? 'Hide Code' : 'View Code'} icon={<Code2 className="size-5" />} onClick={() => setShowCode((s) => !s)} disabled={!result} />
                <ActionTile label="Start Over" icon={<RotateCcw className="size-5" />} onClick={startOver} />
              </div>
            </PortalCard>

            <PortalCard title="Process Overview">
              {result ? (
                <p className="leading-7 text-gray-700">{result.summary}</p>
              ) : (
                <EmptyState text="A plain-English summary of your process appears here." />
              )}
            </PortalCard>

            <PortalCard title="Flowchart" className="md:col-span-2 xl:col-span-4">
              {loading ? (
                <div className="flex h-64 items-center justify-center text-gray-500">Drawing your flowchart…</div>
              ) : result ? (
                <>
                  {SAVING_ENABLED && !accountPending && (
                    <SaveStatus
                      what="flowchart"
                      state={saves[result.id]}
                      signedIn={signedIn}
                      onSignIn={signIn}
                      onSave={() => retrySave(result)}
                    />
                  )}
                  <ConceptBar state={explanation} onRetry={() => explain(result, Promise.resolve(saves[result.id]?.status === 'saved'))} />
                  <MermaidDiagram
                    key={result.id}
                    chart={result.mermaid}
                    explanations={explanation?.status === 'ready' ? explanation.data : undefined}
                    inferred={result.inferred}
                    onRender={handleRender}
                  />
                  {result.inferred.length > 0 && <InferredPanel steps={result.inferred} />}
                  {showCode && (
                    <pre className="mt-4 overflow-auto rounded bg-gray-100 p-4 font-mono text-sm">{result.mermaid}</pre>
                  )}
                </>
              ) : (
                <EmptyState text="Paste notes above and click Generate Flowchart." tall />
              )}
            </PortalCard>
          </div>
        )}

        {/* Stays mounted once opened, so switching tabs doesn't lose the plan. */}
        {plannerOpened && (
          <div hidden={tab !== 'Degree Routes'}>
            <DegreeTab
              key={restoredPlan?.id}
              accountId={account?.id}
              restoredPlan={restoredPlan}
              unsavedPlanRef={unsavedPlanRef}
              onSignIn={canSignIn ? signIn : undefined}
            />
          </div>
        )}

        {tab === 'Templates' && (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {TEMPLATES.map((t) => (
              <PortalCard key={t.title} title={t.title} bodyClassName="flex flex-col">
                <p className="text-gray-600">{t.description}</p>
                <pre className="mt-4 max-h-48 flex-1 overflow-auto whitespace-pre-wrap rounded bg-gray-50 p-3 font-mono text-xs leading-5 text-gray-700">
                  {t.notes}
                </pre>
                <button
                  type="button"
                  onClick={() => {
                    setNotes(t.notes);
                    goTo('Home');
                  }}
                  className="mt-4 self-start rounded bg-navy-800 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
                >
                  Use this template
                </button>
              </PortalCard>
            ))}
          </div>
        )}

        {tab === 'History' && (
          <HistoryTab
            entries={historyEntries}
            status={!account ? 'session' : savedList ? 'ready' : 'loading'}
            error={historyError}
            onOpen={openHistory}
            onDelete={deleteHistory}
            onDeleteAll={deleteAllSaved}
            onSignIn={canSignIn ? signIn : undefined}
          />
        )}

        {tab === 'Help' && (
          <div className="grid gap-6 md:grid-cols-2">
            <PortalCard title="What to include" pinned={false}>
              <ul className="space-y-3 text-gray-700">
                <HelpItem label="Steps as actions" example="Manager reviews request" />
                <HelpItem label="Decisions as questions or ifs" example="Approved? / if the order is older than 30 days" />
                <HelpItem label="What happens on each branch" example="If yes: create account. If no: reject." />
                <HelpItem label="Loops" example="wait until returned, then…" />
                <HelpItem label="Who does it (optional)" example="finance issues the refund" />
              </ul>
            </PortalCard>
            <PortalCard title="What to avoid" pinned={false}>
              <ul className="space-y-3 text-gray-700">
                <HelpItem label="Decisions with no outcome" example={'"Check credit score?" with no next step'} />
                <HelpItem label="Several processes at once" example="Generate one process per flowchart" />
                <HelpItem label="Very long documents" example="Split into sub-processes for readable charts" />
                <HelpItem label="Non-process content" example="Agendas or fact lists make meaningless charts" />
              </ul>
            </PortalCard>
          </div>
        )}
      </main>

      {/* Google's sign-in settings need this link on the home page. A new tab keeps unsaved work open. */}
      <footer className="px-4 pb-8 text-center text-sm text-gray-500">
        FlowAlgo turns notes into flowcharts with Claude.{' '}
        <a href="/privacy" target="_blank" className="text-brand underline underline-offset-2">
          Privacy
        </a>
      </footer>

      {menuOpen && (
        <div className="fixed inset-0 z-20 flex" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="w-72 max-w-[85vw] bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-lg font-bold text-navy-900">Menu</span>
              <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="rounded p-1 hover:bg-gray-100">
                <X className="size-6" />
              </button>
            </div>
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => goTo(t)}
                className={`block w-full rounded px-3 py-3 text-left ${t === tab ? 'bg-gold-50 font-bold text-brand' : 'text-gray-700 hover:bg-gray-50'}`}
              >
                {t}
              </button>
            ))}
          </div>
          <button type="button" className="flex-1 bg-black/40" onClick={() => setMenuOpen(false)} aria-label="Close menu" />
        </div>
      )}
    </div>
  );
}

function EmptyState({ text, tall }: { text: string; tall?: boolean }) {
  return (
    <div className={`flex items-center justify-center rounded border border-dashed border-gray-300 p-6 text-center text-gray-500 ${tall ? 'h-64' : 'h-full min-h-40'}`}>
      {text}
    </div>
  );
}

function ConceptBar({ state, onRetry }: { state?: ExplanationState; onRetry: () => void }) {
  return (
    <div className="mb-5 rounded bg-gray-50 p-4 text-sm text-gray-600" aria-live="polite">
      {state?.status === 'ready' ? (
        <>
          <p className="text-gray-700">
            <span className="font-bold text-navy-900">{state.data.concept.name}.</span> {state.data.concept.description}
          </p>
          <p className="mt-1">Hover over or tap any component for the key point. Click it for the full explanation.</p>
        </>
      ) : state?.status === 'error' ? (
        <p>
          The explanations couldn&apos;t be loaded.{' '}
          <button type="button" onClick={onRetry} className="text-brand underline underline-offset-2">
            Try again
          </button>
        </p>
      ) : (
        <p>Writing an explanation for each component…</p>
      )}
    </div>
  );
}

function InferredPanel({ steps }: { steps: InferredStep[] }) {
  return (
    <section className="mt-6 rounded border border-gold-400 bg-gold-50/60 p-4">
      <h3 className="flex items-center gap-2 font-semibold text-navy-900">
        <BookOpen className="size-5 text-gold-500" />
        Filled from syllabus
      </h3>
      <p className="mt-1 text-sm text-gray-600">
        Your notes didn&apos;t cover these steps, so they were taken from the attached syllabus. They have a dashed outline
        on the chart. Check each quote against the document.
      </p>
      <ul className="mt-4 space-y-4">
        {steps.map((step) => (
          <li key={step.nodeId} className="rounded bg-white p-3 shadow-sm">
            <p className="text-sm font-medium text-gray-900">
              Node <span className="font-mono">{step.nodeId}</span>
              <span className="ml-2 text-xs font-normal text-gray-500">Syllabus p. {step.page}</span>
            </p>
            <blockquote className="mt-2 border-l-4 border-gold-400 pl-3 text-sm italic text-gray-700">
              &ldquo;{step.quote}&rdquo;
            </blockquote>
            <p className="mt-2 text-sm text-gray-600">
              <span className="font-medium">Why:</span> {step.reason}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HelpItem({ label, example }: { label: string; example: string }) {
  return (
    <li className="flex gap-3">
      <List className="mt-0.5 size-5 shrink-0 text-gold-500" />
      <span>
        <span className="font-medium text-gray-900">{label}</span>
        <span className="block text-sm text-gray-500">{example}</span>
      </span>
    </li>
  );
}
