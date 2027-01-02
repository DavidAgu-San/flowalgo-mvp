import type { Explanations, NodeExplanation } from '@/lib/flowchart';

// Requirements come from programs.ts, or from pasted text that Claude reads (api/requirements). Everything about
// timing is worked out here, so a route can never break a prerequisite and
// changing a setting doesn't need another request.

export type Course = {
  code: string;
  title: string;
  /** One or two sentences on what the course covers. */
  about: string;
  /** Null if the pasted text doesn't say. */
  credits: number | null;
  /** Seasons the course runs in. Empty if the pasted text doesn't say. */
  offered: Season[];
  /** Every group must be met, by any one course in it. */
  prerequisites: string[][];
  /** Must be taken before or together with this course. */
  corequisites: string[];
  /** Year of study needed to take it, e.g. 4 for senior standing. Missing from plans saved before this was read. */
  minimumYear?: number | null;
  /** Meant for new students, e.g. orientation, so it goes in the first term it can. */
  early?: boolean;
};

export type RequirementGroup = {
  name: string;
  program: 'major' | 'minor';
  /** How many of the courses are needed. */
  choose: number;
  courses: string[];
};

export type Requirements = {
  courses: Course[];
  groups: RequirementGroup[];
  completed: string[];
  /** Requirements that can't be placed on a route, e.g. a minimum GPA. */
  other: string[];
};

export const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall'] as const;
export type Season = (typeof SEASONS)[number];
export type Calendar = 'semesters' | 'quarters';
export type Term = { season: Season; year: number };

export type PlanSettings = {
  major: string;
  minor: string;
  calendar: Calendar;
  summer: boolean;
  start: Term;
  target: Term;
  /** The student's year (1-4) in the start term. */
  year: number;
  maxCredits: number;
};

export type Route = {
  id: string;
  name: string;
  description: string;
  /** Course codes for each term, from the start term on. */
  terms: string[][];
  /** Terms past the target. 0 or less is on time. */
  late: number;
};

export type Plan = {
  routes: Route[];
  courses: Map<string, Course>;
  /** The course's place in the requirements, e.g. "Core (Informatics minor)". */
  reasons: Map<string, string[]>;
  programs: Map<string, Set<'major' | 'minor'>>;
  completed: string[];
  warnings: string[];
};

/** Used when the pasted text doesn't give a course's credits. */
const DEFAULT_CREDITS = { semesters: 3, quarters: 5 };
const MAX_TERMS = 40;
const MAX_ROUTES = 5;
const ATTEMPTS = 150;
/** A warning about more courses than this gives their number instead. */
const MAX_NAMED = 8;

const ordinal = (term: Term) => term.year * 4 + SEASONS.indexOf(term.season);
export const termName = (term: Term) => `${term.season} ${term.year}`;
export const isBefore = (a: Term, b: Term) => ordinal(a) < ordinal(b);

export function seasonsOf(calendar: Calendar, summer: boolean): Season[] {
  return SEASONS.filter((s) => (s === 'Winter' ? calendar === 'quarters' : s === 'Summer' ? summer : true));
}

/** The nth term from the start, skipping seasons the student doesn't study in. */
export function termAt(start: Term, index: number, seasons: Season[]): Term {
  let at = ordinal(start);
  for (let left = index; left > 0; ) {
    at += 1;
    if (seasons.includes(SEASONS[at % 4])) left -= 1;
  }
  return { season: SEASONS[at % 4], year: Math.floor(at / 4) };
}

/** Spring of the fourth year, given the student's year (1-4) in the start term. */
export function usualGraduation(start: Term, year: number): Term {
  return { season: 'Spring', year: start.year + 4 - year + (start.season === 'Fall' ? 1 : 0) };
}

export const YEARS = ['First year', 'Sophomore', 'Junior', 'Senior'];

const normalize = (code: string) => code.trim().replace(/\s+/g, ' ').toUpperCase();

/** Same sequence every time, so a plan doesn't change when the page redraws. */
function seededRandom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export class PlanError extends Error {}

type Priority = (code: string) => number;

/** Works out the routes. Throws a PlanError the student can act on if there are none. */
export function planRoutes(requirements: Requirements, settings: PlanSettings): Plan {
  const warnings: string[] = [];
  const seasons = seasonsOf(settings.calendar, settings.summer);
  const targetIndex = countTerms(settings.start, settings.target, seasons) - 1;

  const courses = new Map(requirements.courses.map((c) => [normalize(c.code), { ...c, code: normalize(c.code) }]));
  const done = new Set(requirements.completed.map(normalize));
  const get = (code: string) => courses.get(code)!;
  const credits = (code: string) => get(code).credits ?? DEFAULT_CREDITS[settings.calendar];

  // Drop references to courses the text never describes, but say so.
  const unknown = new Set<string>();
  const known = (code: string) => {
    if (courses.has(code) || done.has(code)) return true;
    unknown.add(code);
    return false;
  };
  for (const course of courses.values()) {
    course.prerequisites = course.prerequisites.map((g) => g.map(normalize).filter(known)).filter((g) => g.length > 0);
    course.corequisites = course.corequisites.map(normalize).filter(known);
  }

  const { needed, reasons, programs } = chooseCourses();
  if (needed.size === 0) {
    throw new PlanError(
      done.size > 0
        ? 'Every course in these requirements is already finished, so there is nothing left to plan.'
        : 'No courses were found in these requirements.',
    );
  }

  const guessedCredits = [...needed].filter((code) => get(code).credits === null);
  if (guessedCredits.length > 0) {
    warnings.push(`No credits given for ${list(guessedCredits)}, so ${DEFAULT_CREDITS[settings.calendar]} each was assumed.`);
  }
  const guessedOffer = [...needed].filter((code) => get(code).offered.length === 0);
  if (guessedOffer.length > 0) {
    const what = guessedOffer.length > MAX_NAMED ? `${guessedOffer.length} of these courses` : list(guessedOffer);
    warnings.push(`The requirements don't say when ${what} run${guessedOffer.length === 1 ? 's' : ''}, so every term was assumed. Check the timetable.`);
  }
  if (unknown.size > 0) {
    warnings.push(`${list([...unknown])} ${unknown.size === 1 ? 'is' : 'are'} mentioned but not described in the text, so ${unknown.size === 1 ? "it isn't" : "they aren't"} on any route.`);
  }

  // Schools usually set class standing by credits earned. Here a new year starts each fall.
  const earliest = (code: string) => {
    let index = 0;
    for (let year = settings.year; year < (get(code).minimumYear ?? 1); ) {
      index += 1;
      if (termAt(settings.start, index, seasons).season === 'Fall') year += 1;
    }
    return index;
  };
  const waiting = [...needed].filter((code) => earliest(code) > 0);
  if (waiting.length > 0) {
    warnings.push(`${list(waiting)} need${waiting.length === 1 ? 's' : ''} a certain class standing. That was worked out from your year, so check it against your credits.`);
  }

  const chain = chainLengths(needed, done, get);
  const followers = new Map([...needed].map((code) => [code, [...needed].filter((c) => dependsOn(get(c), code)).length]));
  const byChain: Priority = (code) => (get(code).early ? 10000 : 0) + chain.get(code)! * 100 + followers.get(code)!;

  // --- Routes -------------------------------------------------------------

  const best = search({});
  if (!best) {
    const stuck = stuckCourses();
    throw new PlanError(
      `${list(stuck)} can't be placed in any term. Check the credit limit, the terms ${stuck.length === 1 ? 'it runs' : 'they run'} in, and whether the prerequisites form a loop.`,
    );
  }

  const routes: Route[] = [];
  const seen = new Set<string>();
  const add = (id: string, name: string, description: string, terms: string[][] | null) => {
    if (!terms || routes.length >= MAX_ROUTES) return;
    const key = terms.map((codes) => [...codes].sort().join()).join('|');
    if (seen.has(key)) return;
    seen.add(key);
    routes.push({ id, name, description, terms, late: terms.length - 1 - targetIndex });
  };

  add('fastest', 'Fastest', 'Starts the longest prerequisite chains first, so nothing later has to wait.', best);

  // "Calculus now" against "statistics now": what happens if a first-term course waits.
  const first = best[0].filter((code) => !get(code).early).sort((a, b) => byChain(b) - byChain(a));
  for (const code of first.slice(0, 2)) {
    const terms = search({ notBefore: { code, term: 1 } });
    const instead = terms?.[0].find((c) => !best[0].includes(c));
    add(
      `later-${code}`,
      instead ? `${shortName(get(instead))} first, ${shortName(get(code))} later` : `${shortName(get(code))} later`,
      `Leaves ${shortName(get(code))} out of the first term${instead ? ` and takes ${shortName(get(instead))} instead` : ''}. The rest is as fast as it can be.`,
      terms,
    );
  }

  const inMinor: Priority = (code) => Number(programs.get(code)!.has('minor'));
  const inMajor: Priority = (code) => Number(programs.get(code)!.has('major'));
  if ([...needed].some(inMinor) && [...needed].some(inMajor)) {
    add('minor', 'Minor first', 'Takes courses for the minor as early as possible, then fits the major around them.', build((c) => inMinor(c) * 10000 + byChain(c)));
    add('major', 'Major first', 'Takes courses for the major as early as possible, then fits the minor around them.', build((c) => inMajor(c) * 10000 + byChain(c)));
  }

  return { routes, courses, reasons, programs, completed: [...done], warnings };

  // --- Helpers ------------------------------------------------------------

  /** Required courses, one pick for each choice, and any prerequisites they need. */
  function chooseCourses() {
    const needed = new Set<string>();
    const reasons = new Map<string, string[]>();
    const programs = new Map<string, Set<'major' | 'minor'>>();
    // One course may count for both programs, but not for two choices in the same one.
    const counted = { major: new Set<string>(), minor: new Set<string>() };

    const missing = (code: string) => !done.has(code) && !needed.has(code);

    // Every course that will be on the route whatever is chosen, so it can already count as a prerequisite.
    const fixed = new Set<string>();

    /** Whether taking `code` could have to wait for `target`. */
    function reaches(code: string, target: string, seen: Set<string> = new Set()): boolean {
      if (code === target) return true;
      if (done.has(code) || seen.has(code)) return false;
      seen.add(code);
      const { prerequisites, corequisites } = get(code);
      return [...prerequisites.flat(), ...corequisites].some((c) => reaches(c, target, seen));
    }
    /** Whether `code` is on the route anyway and can come before `next`. */
    const isComing = (code: string, next: string) => done.has(code) || ((needed.has(code) || fixed.has(code)) && !reaches(code, next));

    /** Unfinished courses that taking this one would add, itself included. */
    function closure(code: string, path: Set<string> = new Set()): Set<string> {
      if (!missing(code) || path.has(code)) return path;
      path.add(code);
      for (const group of get(code).prerequisites) {
        if (group.some((c) => isComing(c, code) || path.has(c))) continue;
        closure(cheapest(group, path), path);
      }
      for (const co of get(code).corequisites) closure(co, path);
      return path;
    }
    function cheapest(options: string[], path: Set<string> = new Set()): string {
      const cost = (code: string) =>
        [...closure(code, new Set(path))].filter((c) => !path.has(c)).reduce((sum, c) => sum + credits(c), 0);
      return options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    }
    function need(code: string, reason: string, program: 'major' | 'minor') {
      const existing = reasons.get(code) ?? [];
      if (!existing.includes(reason)) reasons.set(code, [...existing, reason]);
      programs.set(code, (programs.get(code) ?? new Set()).add(program));
      if (done.has(code) || needed.has(code)) return;
      const extra = [...closure(code)].filter((c) => c !== code);
      needed.add(code);
      for (const c of extra) need(c, `Prerequisite for ${code}`, program);
    }

    const groups = requirements.groups.map((group) => {
      const options = [...new Set(group.courses.map(normalize))].filter(known);
      const program = group.program;
      const label = `${group.name} (${(program === 'minor' && settings.minor) || settings.major || 'degree'} ${program})`;
      return { ...group, options, label, choose: Math.max(0, group.choose) };
    });
    for (const group of groups.filter((g) => g.choose >= g.options.length)) {
      group.options.filter((code) => !done.has(code)).forEach((code) => fixed.add(code));
    }
    // Fixed requirements first, so a choice can reuse a course that is needed anyway.
    for (const group of groups.filter((g) => g.choose >= g.options.length)) {
      if (group.choose > group.options.length) {
        warnings.push(`"${group.name}" needs ${group.choose} courses but the text lists ${group.options.length}, so the rest are not on any route.`);
      }
      for (const code of group.options) {
        need(code, group.label, group.program);
        counted[group.program].add(code);
      }
    }
    for (const group of groups.filter((g) => g.choose < g.options.length)) {
      const free = group.options.filter((c) => !counted[group.program].has(c));
      if (free.length < group.choose) {
        warnings.push(`"${group.name}" shares courses with other parts of the ${group.program}, so it has only ${free.length} of ${group.choose} on the routes. Ask an adviser what else counts.`);
      }
      const picked = free.filter((c) => !missing(c)).slice(0, group.choose);
      while (picked.length < Math.min(group.choose, free.length)) {
        picked.push(cheapest(free.filter((c) => !picked.includes(c))));
      }
      const others = group.options.filter((c) => !picked.includes(c));
      for (const code of picked) {
        counted[group.program].add(code);
        need(code, `${group.label}, one option of ${group.options.length}. You could take ${list(others, 'or')} instead`, group.program);
      }
    }
    return { needed, reasons, programs };
  }

  /** Fills each term in priority order. Null if some course never fits. */
  function build(priority: Priority, notBefore?: { code: string; term: number }): string[][] | null {
    const order = [...needed].sort((a, b) => priority(b) - priority(a));
    const taken = new Set(done);
    const terms: string[][] = [];

    for (let index = 0; taken.size < done.size + needed.size; index += 1) {
      if (index >= MAX_TERMS) return null;
      const { season } = termAt(settings.start, index, seasons);
      const current = new Set<string>();
      let room = settings.maxCredits;

      const ready = (code: string) => {
        const course = get(code);
        return (
          !(notBefore?.code === code && index < notBefore.term) &&
          index >= earliest(code) &&
          (course.offered.length === 0 || course.offered.includes(season)) &&
          course.prerequisites.every((group) => group.some((c) => taken.has(c)))
        );
      };
      for (const code of order) {
        if (taken.has(code) || current.has(code)) continue;
        const bundle = withCorequisites(code, (c) => taken.has(c) || current.has(c));
        const cost = bundle.reduce((sum, c) => sum + credits(c), 0);
        if (cost > room || !bundle.every(ready)) continue;
        bundle.forEach((c) => current.add(c));
        room -= cost;
      }
      current.forEach((c) => taken.add(c));
      terms.push([...current]);
    }
    return terms;
  }

  /** The course plus any corequisites still to be taken. */
  function withCorequisites(code: string, isTaken: (code: string) => boolean): string[] {
    const bundle = new Set([code]);
    for (const c of bundle) get(c).corequisites.filter((co) => !isTaken(co)).forEach((co) => bundle.add(co));
    return [...bundle];
  }

  /** The shortest route found, trying the obvious order and then variations of it. */
  function search({ notBefore }: { notBefore?: { code: string; term: number } }): string[][] | null {
    const random = seededRandom(7);
    let shortest = build(byChain, notBefore);
    if (!shortest) return null;
    const total = [...needed].reduce((sum, code) => sum + credits(code), 0);
    const floor = Math.max(Math.ceil(total / settings.maxCredits), ...[...needed].map((code) => earliest(code) + chain.get(code)!));
    for (let i = 0; i < ATTEMPTS && shortest.length > floor; i += 1) {
      const jitter = new Map([...needed].map((code) => [code, random() * (i % 2 ? 150 : 1000)]));
      const next = build((code) => byChain(code) + jitter.get(code)!, notBefore);
      if (next && next.length < shortest.length) shortest = next;
    }
    return shortest;
  }

  function stuckCourses(): string[] {
    const placed = new Set(done);
    for (let changed = true; changed; ) {
      changed = false;
      for (const code of needed) {
        if (placed.has(code)) continue;
        const bundle = withCorequisites(code, (c) => placed.has(c));
        const fits =
          bundle.reduce((sum, c) => sum + credits(c), 0) <= settings.maxCredits &&
          bundle.every((c) => get(c).prerequisites.every((g) => g.some((p) => placed.has(p)))) &&
          seasons.some((s) => bundle.every((c) => get(c).offered.length === 0 || get(c).offered.includes(s)));
        if (!fits) continue;
        bundle.forEach((c) => placed.add(c));
        changed = true;
      }
    }
    const stuck = [...needed].filter((code) => !placed.has(code));
    // Name the courses at fault, not the ones that are only waiting for them.
    const causes = stuck.filter((code) =>
      withCorequisites(code, (c) => placed.has(c)).every((c) => get(c).prerequisites.every((g) => g.some((p) => placed.has(p)))),
    );
    return causes.length > 0 ? causes : stuck;
  }
}

/** Number of study terms from start to end, both included. */
function countTerms(start: Term, end: Term, seasons: Season[]): number {
  let count = 0;
  for (let at = ordinal(start); at <= ordinal(end); at += 1) if (seasons.includes(SEASONS[at % 4])) count += 1;
  return count;
}

const dependsOn = (course: Course, code: string) =>
  course.prerequisites.some((group) => group.includes(code)) || course.corequisites.includes(code);

/** How many terms the longest run of courses starting at each course takes. */
function chainLengths(needed: Set<string>, done: Set<string>, get: (code: string) => Course): Map<string, number> {
  const lengths = new Map<string, number>();
  const visit = (code: string, path: Set<string>): number => {
    const saved = lengths.get(code);
    if (saved !== undefined) return saved;
    if (path.has(code)) return 0;
    path.add(code);
    let longest = 0;
    for (const next of needed) {
      // An "or" prerequisite with another option on the route, or already finished, doesn't force this order.
      const strict = get(next).prerequisites.some(
        (group) => group.includes(code) && !group.some((c) => done.has(c)) && group.filter((c) => needed.has(c)).length === 1,
      );
      if (strict) longest = Math.max(longest, visit(next, path));
    }
    path.delete(code);
    lengths.set(code, longest + 1);
    return longest + 1;
  };
  needed.forEach((code) => visit(code, new Set()));
  return lengths;
}

const shortName = (course: Course) => course.title || course.code;

function list(items: string[], word = 'and'): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;
}

export function creditsOf(plan: Plan, codes: string[], calendar: Calendar): number {
  return codes.reduce((sum, code) => sum + (plan.courses.get(code)!.credits ?? DEFAULT_CREDITS[calendar]), 0);
}

export function finishText(route: Route, settings: PlanSettings): string {
  const seasons = seasonsOf(settings.calendar, settings.summer);
  return termName(termAt(settings.start, route.terms.length - 1, seasons));
}

export function verdict(route: Route): string {
  if (route.late > 0) return `${route.late} term${route.late === 1 ? '' : 's'} late`;
  return route.late === 0 ? 'On time' : `On time, ${-route.late} term${route.late === -1 ? '' : 's'} to spare`;
}

// --- Flowcharts -------------------------------------------------------------

/** Mermaid labels: quotes would end the label, and "#" starts an entity (think "C#"). */
const label = (text: string) => `"${text.replace(/#/g, '#35;').replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/`/g, "'")}"`;

const STYLES = [
  'classDef major fill:#eef3fb,stroke:#1d4f9e',
  'classDef minor fill:#e8f6ee,stroke:#2e7d4f',
  'classDef both fill:#f3ecfb,stroke:#6b3fa0',
  'classDef ontime fill:#e8f6ee,stroke:#2e7d4f,stroke-width:2px',
  'classDef late fill:#fdecec,stroke:#b91c1c,stroke-width:2px',
];

type Chart = { mermaid: string; explanations: Explanations };

const explain = (nodeId: string, brief: string, role: string, detail: string): NodeExplanation => ({
  nodeId, kind: 'context', lead: 'role', brief, detail, role,
});

/** One route, term by term, with an arrow for each prerequisite. */
export function routeChart(plan: Plan, route: Route, settings: PlanSettings): Chart {
  const seasons = seasonsOf(settings.calendar, settings.summer);
  const name = (index: number) => termName(termAt(settings.start, index, seasons));
  const ids = new Map(route.terms.flat().map((code, i) => [code, `C${i}`]));
  const termOf = new Map(route.terms.flatMap((codes, i) => codes.map((code) => [code, i] as const)));
  const course = (code: string) => plan.courses.get(code)!;

  /** The course that meets each prerequisite group on this route, if it isn't finished already. */
  const waitsFor = (code: string) =>
    [
      ...course(code).prerequisites
        .filter((group) => !group.some((c) => plan.completed.includes(c)))
        .map((group) => group.filter((c) => termOf.has(c)).sort((a, b) => termOf.get(a)! - termOf.get(b)!)[0]),
      ...course(code).corequisites.filter((c) => termOf.has(c)),
    ].filter((c, i, all) => c && all.indexOf(c) === i);

  /** Everything that has to move if this course does. */
  const unlocks = (code: string) => [...termOf.keys()].filter((c) => waitsFor(c).includes(code));

  const lines = ['flowchart TD'];
  const rows: string[][] = [];
  route.terms.forEach((codes, i) => {
    const credits = creditsOf(plan, codes, settings.calendar);
    const past = i > route.terms.length - 1 - route.late;
    lines.push(`  subgraph T${i}[${label(`${name(i)} · ${codes.length ? `${credits} credits` : 'nothing can be taken yet'}${past ? ' · past your target' : ''}`)}]`);
    // An empty term still needs a box, or the terms around it would touch.
    const row = codes.length ? codes.map((code) => ids.get(code)!) : [`E${i}`];
    if (codes.length) codes.forEach((code) => lines.push(`    ${ids.get(code)}[${label(courseLabel(course(code)))}]`));
    else lines.push(`    E${i}[${label('Waiting for a course to run')}]`);
    lines.push('  end');
    if (past) lines.push(`  style T${i} fill:#fdf3f3,stroke:#b91c1c`);
    else lines.push(`  style T${i} fill:#fafbfc,stroke:#d1d5db`);
    rows.push(row);
  });
  // Invisible links keep every term below the one before it.
  rows.slice(1).forEach((row, i) => lines.push(`  ${rows[i].join(' & ')} ~~~ ${row.join(' & ')}`));
  for (const code of termOf.keys()) {
    for (const before of waitsFor(code)) {
      const together = termOf.get(before) === termOf.get(code);
      lines.push(`  ${ids.get(before)} ${together ? '-.-' : '-->'} ${ids.get(code)}`);
    }
  }
  lines.push(...STYLES.map((s) => `  ${s}`));
  for (const code of termOf.keys()) {
    const programs = plan.programs.get(code)!;
    lines.push(`  class ${ids.get(code)} ${programs.size === 2 ? 'both' : [...programs][0]}`);
  }

  const last = route.terms.length - 1;
  const target = termName(settings.target);
  const nodes = [...termOf.keys()].map((code) => {
    const opens = unlocks(code);
    const term = termOf.get(code)!;
    let latest = latestTerm(code);
    while (latest > term && !runsIn(code, latest)) latest -= 1;
    const room = latest - term;
    const timing =
      room > 0
        ? `Its prerequisites leave room to take it up to ${room} term${room === 1 ? '' : 's'} later, if that term has space for the credits and the course runs then.`
        : route.late > 0
          ? 'There is no slack here: taking it later pushes graduation back further.'
          : `There is no slack here: taking it later in this order means missing ${target}.`;
    const why = opens.length > 0 ? `It has to come before ${list(opens)}.` : 'Nothing else is waiting on it.';
    const needs = waitsFor(code);
    const { minimumYear } = course(code);
    const standing = minimumYear && minimumYear > 1 ? `\n\nIt needs ${YEARS[minimumYear - 1].toLowerCase()} standing.` : '';
    return explain(
      ids.get(code)!,
      `${why} ${room > 0 ? `Could wait up to ${room} term${room === 1 ? '' : 's'} if the credits fit.` : 'No room to delay it.'}`,
      `Counts toward: ${plan.reasons.get(code)!.join('; ')}.\n\n${why} ${timing}${needs.length ? `\n\nOn this route it comes after ${list(needs)}.` : ''}${standing}`,
      course(code).about,
    );
  });

  return {
    mermaid: lines.join('\n'),
    explanations: {
      concept: {
        name: `the ${route.name} route`,
        description: `${route.description} It finishes in ${finishText(route, settings)}. ${verdict(route)} for ${target}.`,
      },
      nodes,
    },
  };

  /** Latest term that still leaves time for everything after it, by the target if this route meets it. */
  function latestTerm(code: string, path: string[] = []): number {
    const end = route.late > 0 ? last : last - route.late;
    if (path.includes(code)) return end;
    return Math.min(
      end,
      ...unlocks(code).map((next) => {
        const together = course(next).corequisites.includes(code) && !course(next).prerequisites.some((g) => g.includes(code));
        let latest = latestTerm(next, [...path, code]);
        while (latest > 0 && !runsIn(next, latest)) latest -= 1;
        return latest - (together ? 0 : 1);
      }),
    );
  }

  function runsIn(code: string, index: number): boolean {
    const { offered } = course(code);
    return offered.length === 0 || offered.includes(termAt(settings.start, index, seasons).season);
  }
}

const courseLabel = (course: Course) => (course.title ? `${course.code}: ${course.title}` : course.code);

/** All routes in one chart. Routes share a path until the term where they differ. */
export function overviewChart(plan: Plan, settings: PlanSettings): Chart {
  const seasons = seasonsOf(settings.calendar, settings.summer);
  const lines = ['flowchart TD', `  S([${label('Where you are now')}])`];
  const target = termName(settings.target);
  const nodes: NodeExplanation[] = [
    explain(
      'S',
      `The plan starts in ${termName(settings.start)}. Your first-term choice decides which routes stay open.`,
      `Everything below starts in ${termName(settings.start)} and is measured against ${target}.`,
      plan.completed.length > 0 ? `Already finished: ${plan.completed.join(', ')}.` : 'No finished courses were given, so every requirement is still to be taken.',
    ),
  ];
  const steps = new Map<string, { id: string; term: number; codes: string[]; routes: Route[] }>();
  const links = new Set<string>();

  for (const [r, route] of plan.routes.entries()) {
    let previous = 'S';
    let path = '';
    route.terms.forEach((codes, term) => {
      path += `|${[...codes].sort().join()}`;
      const step = steps.get(path) ?? { id: `N${steps.size}`, term, codes, routes: [] };
      step.routes.push(route);
      steps.set(path, step);
      links.add(`${previous} --> ${step.id}`);
      previous = step.id;
    });
    const end = `F${r}`;
    lines.push(`  ${end}([${label(`${route.name}: ${finishText(route, settings)}. ${verdict(route)}`)}])`, `  class ${end} ${route.late > 0 ? 'late' : 'ontime'}`);
    links.add(`${previous} --> ${end}`);
    nodes.push(
      explain(
        end,
        `${verdict(route)} for ${target}. ${route.description}`,
        `This route finishes in ${finishText(route, settings)}, against your target of ${target}.`,
        route.description,
      ),
    );
  }

  for (const step of steps.values()) {
    const names = step.codes.map((code) => shortName(plan.courses.get(code)!));
    const when = termName(termAt(settings.start, step.term, seasons));
    lines.push(`  ${step.id}[${label(`${when}: ${names.join(', ') || 'waiting for a course to run'}`)}]`);
    const onTime = step.routes.filter((route) => route.late <= 0);
    const outcome =
      onTime.length === step.routes.length ? `finish by ${target}` : onTime.length === 0 ? `miss ${target}` : 'have mixed results';
    const shared = step.routes.map((route) => route.name);
    nodes.push(
      explain(
        step.id,
        `Part of ${list(shared)}. ${shared.length === 1 ? 'This route' : 'These routes'} ${shared.length === 1 ? outcome.replace('finish', 'finishes').replace('miss', 'misses') : outcome}.`,
        step.routes.map((route) => `${route.name}: ${verdict(route)}, done in ${finishText(route, settings)}.`).join('\n'),
        step.codes.map((code) => `${courseLabel(plan.courses.get(code)!)}. ${plan.courses.get(code)!.about}`).join('\n\n') || 'None of the courses you still need run in this term, or they are waiting on others.',
      ),
    );
  }
  lines.push(...[...links].map((link) => `  ${link}`), ...STYLES.map((s) => `  ${s}`));

  const onTime = plan.routes.filter((route) => route.late <= 0).length;
  return {
    mermaid: lines.join('\n'),
    explanations: {
      concept: {
        name: 'your routes',
        description: `${onTime} of ${plan.routes.length} route${plan.routes.length === 1 ? '' : 's'} finish${onTime === 1 ? 'es' : ''} by ${target}. The routes split where the order of courses differs.`,
      },
      nodes,
    },
  };
}

// --- Saved plans -------------------------------------------------------------

/** Holds the terms themselves, not "next term", so a plan reopened later doesn't shift. */
export type SavedSettings = Omit<PlanSettings, 'major' | 'minor'>;

/** Everything needed to reopen a plan without asking Claude again. */
export type SavedPlan = {
  id: string;
  major: string;
  minor: string;
  requirementsText: string;
  completedText: string;
  requirements: Requirements;
  settings: SavedSettings;
};

export type SavedPlanSummary = Pick<SavedPlan, 'id' | 'major' | 'minor' | 'settings'> & { createdAt: string };
