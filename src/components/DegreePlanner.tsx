'use client';

import { Route as RouteIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import MermaidDiagram from '@/components/MermaidDiagram';
import PortalCard from '@/components/portal/PortalCard';
import SaveStatus, { type SaveState } from '@/components/SaveStatus';
import {
  PlanError,
  SEASONS,
  YEARS,
  finishText,
  isBefore,
  overviewChart,
  planRoutes,
  routeChart,
  seasonsOf,
  termAt,
  termName,
  usualGraduation,
  verdict,
  type Calendar,
  type Plan,
  type PlanSettings,
  type SavedPlan,
  type Season,
  type Term,
} from '@/lib/degree';
import { DEGREE_EXAMPLE } from '@/lib/degreeExample';
import { CATALOG, PROGRAMS, SCHOOL, checklist, findProgram, toggleFinished, type Program } from '@/lib/programs';
import { savedPlans } from '@/lib/savedWorkClient';
import { SAVING_ENABLED } from '@/lib/useAccount';

const OVERVIEW = 'overview';
/** The choice for a school or major that isn't built in. */
const PASTE = 'paste';
// Long enough that a run of quick changes is saved once.
const SAVE_DELAY_MS = 800;

const FIELD =
  'w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20';

/** The next term to register for, given the one under way this month. */
function nextTerm(today: Date, calendar: Calendar, seasons: Season[]): Term {
  const month = today.getMonth();
  const winterEnds = calendar === 'quarters' ? 3 : 1;
  const season = month < winterEnds ? 'Winter' : month < 5 ? 'Spring' : month < 8 ? 'Summer' : 'Fall';
  return termAt({ season, year: today.getFullYear() }, 1, seasons);
}

/** `initial` is a plan to reopen. Give each plan its own key: it is only read once. */
export default function DegreePlanner({
  initial,
  initialSaved,
  accountId,
  onSignIn,
  onPlan,
  onSaved,
}: {
  initial: SavedPlan | null;
  initialSaved: boolean;
  /** Undefined when nobody is signed in. */
  accountId?: string;
  onSignIn?: () => void;
  /** Called with the plan on screen, each time it changes. */
  onPlan: (plan: SavedPlan) => void;
  onSaved: (plan: SavedPlan) => void;
}) {
  const [major, setMajor] = useState(initial?.major ?? '');
  const [minor, setMinor] = useState(initial?.minor ?? '');
  const [completed, setCompleted] = useState(initial?.completedText ?? '');
  const [text, setText] = useState(initial?.requirementsText ?? '');

  // A built-in program's id, PASTE, or empty until the student picks one.
  const [source, setSource] = useState(() => (initial ? (findProgram(initial.requirementsText)?.id ?? PASTE) : ''));
  const program = findProgram(source);
  const [finished, setFinished] = useState<string[]>(program && initial ? initial.requirements.completed : []);

  const [today] = useState(() => new Date());
  const [year, setYear] = useState(initial?.settings.year ?? 3);
  const [calendar, setCalendar] = useState<Calendar>(initial?.settings.calendar ?? 'semesters');
  const [summer, setSummer] = useState(initial?.settings.summer ?? false);
  // Null means the default: the next term, and graduating at the end of the fourth year.
  const [chosenStart, setStart] = useState<Term | null>(initial?.settings.start ?? null);
  const [chosenTarget, setTarget] = useState<Term | null>(initial?.settings.target ?? null);
  const [maxCredits, setMaxCredits] = useState(initial?.settings.maxCredits ?? 15);

  // What the student entered is kept with the result, so editing the form doesn't change an old plan.
  const [read, setRead] = useState<Omit<SavedPlan, 'settings'> | null>(initial);
  const [saveState, setSaveState] = useState<SaveState | undefined>(initialSaved ? { status: 'saved' } : undefined);
  const [view, setView] = useState(OVERVIEW);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const seasons = seasonsOf(calendar, summer);
  // Turning off summer or quarters can remove the chosen season, so move to the next one that exists.
  const next = nextTerm(today, calendar, seasons);
  const start = !chosenStart ? next : seasons.includes(chosenStart.season) ? chosenStart : termAt(chosenStart, 1, seasons);
  const usual = usualGraduation(start, year);
  const wanted = chosenTarget && seasons.includes(chosenTarget.season) ? chosenTarget : usual;
  const target = isBefore(wanted, start) ? start : wanted;
  const startOptions = Array.from({ length: seasons.length * 2 + 1 }, (_, i) => termAt(next, i, seasons));
  const targetOptions = Array.from({ length: seasons.length * 6 }, (_, i) => termAt(start, i, seasons));

  const settingsKey = JSON.stringify({ calendar, summer, start, target, year, maxCredits });
  const planned = useMemo(() => {
    if (!read) return null;
    const settings: PlanSettings = { ...JSON.parse(settingsKey), major: read.major, minor: read.minor };
    try {
      return { settings, plan: planRoutes(read.requirements, settings) };
    } catch (err) {
      if (err instanceof PlanError) return { settings, message: err.message };
      throw err;
    }
  }, [read, settingsKey]);

  const plan = useMemo<SavedPlan | null>(
    () => (read ? { ...read, settings: JSON.parse(settingsKey) } : null),
    [read, settingsKey],
  );
  // The last version that reached the account, to skip saves that would change nothing.
  const lastSaved = useRef(initialSaved && initial ? versionKey(initial) : '');

  async function save(version: SavedPlan) {
    setSaveState({ status: 'saving' });
    try {
      await savedPlans.save(version);
      lastSaved.current = versionKey(version);
      setSaveState({ status: 'saved' });
      onSaved(version);
    } catch (err) {
      setSaveState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }

  const events = useRef({ save, onPlan });
  useEffect(() => {
    events.current = { save, onPlan };
  });
  useEffect(() => {
    if (!plan) return;
    events.current.onPlan(plan);
    if (!accountId || versionKey(plan) === lastSaved.current) return;
    const timer = setTimeout(() => void events.current.save(plan), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [plan, accountId]);

  function show(result: Omit<SavedPlan, 'id' | 'settings'>) {
    setRead({ id: crypto.randomUUID(), ...result });
    setSaveState(undefined);
    setView(OVERVIEW);
  }

  const nextFall: Term = { season: 'Fall', year: today.getMonth() < 8 ? today.getFullYear() : today.getFullYear() + 1 };

  function pick(id: string) {
    const picked = findProgram(id);
    setSource(id);
    setError('');
    if (!picked) {
      setYear(3);
      setMaxCredits(15);
      return;
    }
    // Shared courses stay ticked when switching between majors.
    setFinished((codes) => codes.filter((code) => picked.requirements.courses.some((c) => c.code === code)));
    if (program) return;
    // A new student with a full load. General education is on these routes too, so 15 credits wouldn't be enough.
    setYear(1);
    setCalendar('semesters');
    setStart(nextFall);
    setTarget(null);
    setMaxCredits(18);
  }

  function findProgramRoutes({ id, major, requirements }: Program) {
    show({
      requirements: { ...requirements, completed: finished },
      major,
      minor: '',
      completedText: finished.join(', '),
      requirementsText: id,
    });
  }

  async function findRoutes() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/requirements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ major, minor, completed, requirements: text }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Something went wrong.');
      show({
        requirements: data,
        major: major.trim(),
        minor: minor.trim(),
        completedText: completed.trim(),
        requirementsText: text.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  function tryExample() {
    setMajor(DEGREE_EXAMPLE.major);
    setMinor(DEGREE_EXAMPLE.minor);
    setCompleted(DEGREE_EXAMPLE.completed);
    setText(DEGREE_EXAMPLE.requirements);
    // A junior starting in the fall has two full years, enough to compare routes.
    setYear(3);
    setCalendar('semesters');
    setStart(nextFall);
    setTarget(null);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <PortalCard title="Degree Requirements" pinned={false} className="lg:col-span-2" bodyClassName="flex flex-col">
        <Field label="Your major">
          <select className={FIELD} value={source} onChange={(e) => pick(e.target.value)}>
            <option value="" disabled>Choose your major</option>
            <optgroup label={`${SCHOOL}, ${CATALOG}`}>
              {PROGRAMS.map(({ id, major }) => <option key={id} value={id}>{major}</option>)}
            </optgroup>
            <option value={PASTE}>Another school or major (paste requirements)</option>
          </select>
        </Field>
        {program && (
          <>
            <FinishedCourses key={program.id} program={program} finished={finished} onChange={setFinished} />
            <div className="mt-4">
              <FindButton onClick={() => findProgramRoutes(program)}>
                {read?.requirementsText === program.id ? 'Update Routes' : 'Find Routes'}
              </FindButton>
            </div>
          </>
        )}
        {source === PASTE && (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Major">
                <input className={FIELD} value={major} onChange={(e) => setMajor(e.target.value)} placeholder="Computer Science" />
              </Field>
              <Field label="Minor (optional)">
                <input className={FIELD} value={minor} onChange={(e) => setMinor(e.target.value)} placeholder="Informatics" />
              </Field>
            </div>
            <Field label="Requirements for both, from the catalogue or your degree audit" className="mt-4 flex flex-1 flex-col">
              <textarea
                className="min-h-56 w-full flex-1 resize-y rounded border border-gray-300 p-4 font-mono text-sm leading-6 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste course lists with prerequisites, credits, and the terms they run in..."
              />
            </Field>
            <Field label="Courses you've finished or are taking now (optional)" className="mt-4">
              <input className={FIELD} value={completed} onChange={(e) => setCompleted(e.target.value)} placeholder="CS 101, ENGL 101" />
            </Field>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <FindButton onClick={findRoutes} disabled={loading || !major.trim() || !text.trim()}>
                {loading ? 'Reading requirements…' : 'Find Routes'}
              </FindButton>
              <button type="button" onClick={tryExample} className="text-sm text-brand underline underline-offset-2">
                Try an example
              </button>
              <span className="text-xs text-gray-500">The example is made up, not a real university&apos;s.</span>
            </div>
          </>
        )}
        {error && <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </PortalCard>

      <PortalCard title="Your Timeline" pinned={false} bodyClassName="space-y-4">
        <Field label="First term to plan">
          <TermSelect value={start} options={startOptions} onChange={setStart} />
        </Field>
        <Field label="Your year in that term">
          <select className={FIELD} value={year} onChange={(e) => { setYear(Number(e.target.value)); setTarget(null); }}>
            {YEARS.map((name, i) => (
              <option key={name} value={i + 1}>{name}</option>
            ))}
          </select>
        </Field>
        <Field label="Graduate by">
          <TermSelect value={target} options={targetOptions} onChange={setTarget} />
        </Field>
        <Field label="Calendar">
          <select className={FIELD} value={calendar} onChange={(e) => setCalendar(e.target.value as Calendar)}>
            <option value="semesters">Semesters</option>
            <option value="quarters">Quarters</option>
          </select>
        </Field>
        <Field label="Most credits per term for these courses">
          <input
            type="number"
            min={1}
            max={30}
            className={FIELD}
            value={maxCredits}
            onChange={(e) => setMaxCredits(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={summer} onChange={(e) => setSummer(e.target.checked)} />
          I can take summer courses
        </label>
        <p className="text-xs text-gray-500">Routes update as you change these.</p>
      </PortalCard>

      <PortalCard title="Your Routes" pinned={false} className="lg:col-span-3">
        {loading ? (
          <div className="flex h-64 items-center justify-center text-gray-500">Reading the requirements…</div>
        ) : !planned || !read ? (
          <div className="flex h-64 items-center justify-center rounded border border-dashed border-gray-300 p-6 text-center text-gray-500">
            {program ? 'Tick what you have finished, then click Find Routes.' : source === PASTE ? 'Paste your requirements above and click Find Routes.' : 'Pick your major above to see your routes.'}
          </div>
        ) : (
          <>
            {SAVING_ENABLED && plan && (accountId || onSignIn) && (
              <SaveStatus
                what="plan"
                state={saveState}
                signedIn={Boolean(accountId)}
                onSignIn={() => onSignIn?.()}
                onSave={() => save(plan)}
              />
            )}
            {planned.plan ? (
              <Routes
                plan={planned.plan}
                settings={planned.settings}
                other={read.requirements.other}
                builtIn={findProgram(read.requirementsText) !== undefined}
                view={view}
                onView={setView}
              />
            ) : (
              <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{planned.message}</p>
            )}
          </>
        )}
      </PortalCard>
    </div>
  );
}

const versionKey = ({ id, settings }: SavedPlan) => JSON.stringify([id, settings]);

function Routes({
  plan,
  settings,
  other,
  builtIn,
  view,
  onView,
}: {
  plan: Plan;
  settings: PlanSettings;
  other: string[];
  /** Whether the requirements came with the app instead of being pasted. */
  builtIn: boolean;
  view: string;
  onView: (view: string) => void;
}) {
  // A changed setting can remove the open route.
  const route = plan.routes.find((r) => r.id === view);
  const chart = useMemo(
    () => (route ? routeChart(plan, route, settings) : overviewChart(plan, settings)),
    [plan, route, settings],
  );
  const noneOnTime = plan.routes.every((r) => r.late > 0);
  const { concept } = chart.explanations;

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <RouteButton active={!route} title="Compare all" detail={`${plan.routes.length} route${plan.routes.length === 1 ? '' : 's'}`} onClick={() => onView(OVERVIEW)} />
        {plan.routes.map((r) => (
          <RouteButton
            key={r.id}
            active={r === route}
            title={r.name}
            detail={`${finishText(r, settings)} · ${verdict(r)}`}
            late={r.late > 0}
            onClick={() => onView(r.id)}
          />
        ))}
      </div>

      {noneOnTime && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          None of these routes finish by {termName(settings.target)}. Allowing more credits per term or summer courses may help. Talk to an adviser before changing your plans.
        </p>
      )}

      <div className="my-5 rounded bg-gray-50 p-4 text-sm text-gray-600" aria-live="polite">
        <p className="text-gray-700">{concept.description}</p>
        <p className="mt-1">Hover over or tap any box for the key point. Click it for the full explanation.</p>
        {route && (
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <Key color="#eef3fb" border="#1d4f9e" text="Major" />
            {settings.minor && <Key color="#e8f6ee" border="#2e7d4f" text="Minor" />}
            {settings.minor && <Key color="#f3ecfb" border="#6b3fa0" text="Both" />}
            <span>Arrows are prerequisites. A dotted line means the courses are taken together.</span>
          </p>
        )}
      </div>

      <MermaidDiagram key={chart.mermaid} chart={chart.mermaid} explanations={chart.explanations} />

      <section className="mt-6 rounded border border-gold-400 bg-gold-50/60 p-4 text-sm text-gray-700">
        <h3 className="font-semibold text-navy-900">Check before you register</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            {builtIn
              ? `These routes follow the ${SCHOOL} ${CATALOG}, which may not be the one you started under. Confirm them with your adviser.`
              : 'These routes only cover the requirements you pasted. Confirm them with your adviser.'}
          </li>
          {plan.warnings.map((text) => <li key={text}>{text}</li>)}
          {other.map((text) => <li key={text}>Not on the routes: {text}</li>)}
          {plan.completed.length > 0 && <li>Counted as finished: {plan.completed.join(', ')}.</li>}
        </ul>
      </section>
    </>
  );
}

/** The program's courses to tick, so nothing has to be typed. */
function FinishedCourses({ program, finished, onChange }: { program: Program; finished: string[]; onChange: (codes: string[]) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-medium text-gray-700">Courses you&apos;ve finished or are taking now</legend>
      <p className="mt-1 text-xs text-gray-500">
        New students can skip this. Ticking a course also ticks the ones that come before it. Tick courses you placed out of too.
      </p>
      <div className="mt-2 divide-y divide-gray-200 rounded border border-gray-300">
        {checklist(program).map(({ name, courses }) => {
          const ticked = courses.filter((c) => finished.includes(c.code)).length;
          return (
            <details key={name}>
              <summary className="cursor-pointer px-3 py-2 text-sm text-navy-900 hover:bg-gray-50">
                {name}{' '}
                <span className="text-gray-500">
                  ({ticked > 0 ? `${ticked} of ${courses.length} ticked` : courses.length})
                </span>
              </summary>
              <div className="grid gap-x-4 gap-y-2 px-3 pb-3 pt-1 sm:grid-cols-2">
                {courses.map(({ code, title }) => (
                  <label key={code} className="flex items-start gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={finished.includes(code)}
                      onChange={() => onChange(toggleFinished(program, finished, code))}
                    />
                    <span>
                      {!code.startsWith('GE-') && <span className="font-medium text-navy-900">{code} </span>}
                      {title}
                    </span>
                  </label>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </fieldset>
  );
}

function FindButton({ disabled, onClick, children }: { disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-2 rounded bg-navy-800 px-5 py-3 font-medium text-white transition hover:bg-navy-700 disabled:opacity-50"
    >
      <RouteIcon className="size-4 text-gold-400" />
      {children}
    </button>
  );
}

function RouteButton({ active, title, detail, late, onClick }: { active: boolean; title: string; detail: string; late?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded border px-4 py-2 text-left text-sm transition ${active ? 'border-brand bg-gold-50' : 'border-gray-300 hover:bg-gray-50'}`}
    >
      <span className="block font-medium text-navy-900">{title}</span>
      <span className={`block text-xs ${late === undefined ? 'text-gray-500' : late ? 'text-red-700' : 'text-green-800'}`}>{detail}</span>
    </button>
  );
}

function Key({ color, border, text }: { color: string; border: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-3 rounded-sm border" style={{ background: color, borderColor: border }} />
      {text}
    </span>
  );
}

function Field({ label, className = '', children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-gray-700">{label}</span>
      {children}
    </label>
  );
}

function TermSelect({ value, options, onChange }: { value: Term; options: Term[]; onChange: (term: Term) => void }) {
  const all = options.some((t) => termName(t) === termName(value)) ? options : [value, ...options];
  return (
    <select
      className={FIELD}
      value={termName(value)}
      onChange={(e) => {
        const [season, year] = e.target.value.split(' ');
        onChange({ season: SEASONS.find((s) => s === season)!, year: Number(year) });
      }}
    >
      {all.map((t) => <option key={termName(t)}>{termName(t)}</option>)}
    </select>
  );
}
