import type { Course, Requirements } from '@/lib/degree';

// Majors built into Degree Routes, so students don't have to paste anything and no
// request goes to Claude. Johnson C. Smith University, Bachelor of Science, 2023 catalog.
// Credits and prerequisites come from the school's public catalogs:
// https://www.jcsu.edu/sites/default/files/2025-01/2024-2025%20University%20Catalog.pdf
// The catalogs don't say which terms a course runs in, so "offered" stays empty.

export type Program = {
  /** Saved in place of pasted text, to recognise the program when a plan is reopened. */
  id: string;
  major: string;
  requirements: Requirements;
};

export const SCHOOL = 'Johnson C. Smith University';
export const CATALOG = '2023 catalog';

/** Prerequisites are separated by spaces. "A|B" means either one will do. */
function course(code: string, title: string, credits: number, about: string, prerequisites = '', more: Partial<Course> = {}): Course {
  return {
    code,
    title,
    about,
    credits,
    offered: [],
    prerequisites: prerequisites.split(' ').filter(Boolean).map((group) => group.split('|')),
    corequisites: [],
    ...more,
  };
}

const CONSENT = 'Needs department consent.';
const MTH_132_OR_HIGHER = 'MTH-132|MTH-133|MTH-136|MTH-137|MTH-138|MTH-231';

const COURSES = [
  // General education. "GE-" codes stand for a choice from a list, not one real course.
  course('SMS-100', 'Smith Seminar', 3, 'The orientation course for first-year students.', '', { early: true }),
  course('ENG-131', 'Composition', 3, 'Writing clear, organised college essays. Needs at least a C.', '', { early: true }),
  course('COM-130', 'Public Speaking and Communication', 3, 'Speaking to an audience in public and at work. Needs at least a C.'),
  course('RHC-133', 'Academic Research', 3, 'Finding a research question and writing about it for different subjects. Needs at least a C.', 'ENG-131'),
  course('CSC-131', 'Computers in Society', 3, 'How computing affects people, work and public life.'),
  course('GE-HPE', 'Health or Physical Education', 3, 'Choose from HED-132, PED-131, PED-136 and PED-138.'),
  course('GE-LANG-1', 'Foreign Language I', 3, 'The 131 course in Arabic, Chinese, French, Latin or Spanish.'),
  course('GE-LANG-2', 'Foreign Language II', 3, 'The 132 course in the same language as the first one.', 'GE-LANG-1'),
  course('GE-HUM', 'Humanities course', 3, 'One course from the humanities list, such as PHI-131, REL-231, MUS-130 or ENG-232.'),
  course('GE-GLOBAL', 'Global course', 3, 'One course from the global list, such as HIS-131, HIS-132, ETH-131 or BUS-100.'),
  course('GE-SOCIAL', 'Social and Behavioral course', 3, 'One course from the social and behavioral list, such as PSY-131, POL-131 or HIS-135.'),
  course('GE-ARTS', 'Arts course', 3, 'Choose from PED-130, PED-135, PED-138, VPD-131, VPD-224 and VPG-341.'),
  course('GE-SCIENCE', 'Natural Science course', 4, 'One 4-credit course in biology, chemistry, physics or NSC-140.'),

  course('CSE-138', 'Introduction to Computer Science and Engineering', 3, 'A first look at the ideas and careers in computer science and engineering.'),
  course('CSC-210', 'Career Preparation Seminar I', 1, 'Getting ready for internships and a career in computing.'),
  course('CSC-211', 'Career Preparation Seminar II', 1, 'A second seminar on preparing for a career in computing.'),
  course('CSC-230', 'Introduction to Programming', 3, 'Basic programming ideas and problem solving.', `MTH-131|${MTH_132_OR_HIGHER}`),
  course('CSC-233', 'Introduction to Discrete Structures', 3, 'The math behind computing, such as logic, sets and graphs.', 'CSE-138 MTH-131'),
  course('CSC-234', 'Data Structures and Algorithms', 3, 'Ways to organise data, and how to compare the speed of algorithms.', 'CSC-242'),
  course('CSC-238', 'Introduction to Information Security', 3, 'Protecting computers, networks and data from attack.'),
  course('CSC-239', 'GIS Mapping', 3, 'Making and reading maps from geographic data.'),
  course('CSC-241', 'Computer Programming I with Lab', 4, 'Writing and testing your first programs, with lab practice.'),
  course('CSC-242', 'Computer Programming II with Lab', 4, 'Builds larger programs on top of Programming I, with lab practice.', 'CSC-241'),
  course('CSC-330', 'Systems Analysis and Design', 3, 'Working out what an information system must do, and planning it.', 'CSC-241'),
  course('CSC-331', 'Applications Programming', 3, 'Developing complete applications.', 'CSC-234'),
  course('CSC-332', 'Computer Networking', 3, 'How computers connect and exchange data.'),
  course('CSC-333', 'Computer Organization and Architecture', 3, 'How a processor, memory and instructions work together.', 'CSC-242'),
  course('CSC-334', 'Introduction to Operating Systems', 3, 'How an operating system shares the computer between programs.', 'CSC-242'),
  course('CSC-335', 'Internet Programming', 3, 'Building programs that run on the web.', 'CSC-331'),
  course('CSC-336', 'Introduction to Bioinformatics', 3, 'Using computing to study biological data.', 'CSC-131'),
  course('CSC-339', 'Bioinformatics Programming', 3, 'Writing programs that work with biological data.', 'CSC-336'),
  course('CSC-431', 'Computer and Network Forensics', 3, 'Finding and preserving digital evidence.', 'CSC-238'),
  course('CSC-432', 'Data Mining', 3, `Finding patterns in large sets of data. ${CONSENT}`),
  course('CSC-433', 'Explorations in Genomics/Bioinformatics', 3, 'A closer look at problems in genomics and bioinformatics.', 'CSC-336'),
  course('CSC-435', 'Special Topics in Bioinformatic Algorithms', 3, 'Selected algorithms used on biological data.', 'CSC-336'),
  course('CSC-436', 'Topics in Computer Science', 3, `The topic can change each time it runs. ${CONSENT}`),
  course('CSC-437', 'Software Engineering', 3, 'Planning, building and testing software as a team.', 'CSC-234'),
  course('CSC-438', 'Database Processing', 3, 'Designing databases and working with the data in them.', 'CSC-234'),

  course('CSE-330', 'Logic and Digital Circuits', 3, 'Building circuits from logic gates, the base of digital hardware.', 'MTH-137|MTH-138|MTH-231 CSE-138'),
  course('CSE-331', 'Circuit Theory I', 3, 'Analysing basic electric circuits.', 'MTH-231|MTH-232'),
  course('CSE-332', 'Foundations of Semiconductor Devices', 3, 'How diodes, transistors and similar parts work.', 'CSE-331'),
  course('CSE-334', 'Electronics Measurements and Design', 3, 'Measuring and designing electronic circuits.', '', { corequisites: ['CSE-332'] }),
  course('CSE-335', 'Circuit Theory II', 3, 'Goes further into circuit analysis.', 'CSE-331'),
  course('CSE-430', 'Senior Project', 3, 'A large project that uses what you learned in the major. Needs senior status and department permission.', '', { minimumYear: 4 }),
  course('CSE-432', 'Electronics Circuit Design', 3, 'Designing circuits from semiconductor parts.', 'CSE-332'),
  course('CSE-433', 'Digital Signal Processing', 3, 'Processing signals such as sound in digital form.', '', { corequisites: ['CSE-432'] }),
  course('CSE-434', 'Advanced Electronics Systems', 3, 'Larger electronic systems. The catalog prints CSC 432 as its corequisite. CSE-432 is used here, so check with the department.', '', { corequisites: ['CSE-432'] }),
  course('CSE-435', 'Practicum', 3, `Practical work experience. ${CONSENT}`),
  course('CSE-436', 'Automatic Control Systems', 3, 'Systems that measure and correct themselves.', 'CSE-332'),
  course('CSE-438', 'Advanced Logic and Microprocessors', 3, 'Builds from digital logic up to microprocessors.', 'CSE-330'),
  course('CSE-439', 'Special Topics in Computer Science and Engineering', 3, `The topic can change each time it runs. ${CONSENT}`),

  course('MTH-131', 'College Algebra', 3, 'Functions and equations, the start of the path to calculus.'),
  course('MTH-132', 'Finite Math', 3, 'Math used in business and social science.', 'MTH-131'),
  course('MTH-133', 'Survey of Practical Applications of Mathematics', 3, 'Everyday uses of math. Needs MTH 130 or placement.'),
  course('MTH-136', 'Introductory Statistics', 3, 'Describing data and drawing conclusions from it.', 'MTH-131'),
  course('MTH-137', 'Precalculus I', 3, 'The first half of the preparation for calculus.', 'MTH-131'),
  course('MTH-138', 'Precalculus II', 3, 'The second half of the preparation for calculus.', 'MTH-137'),
  course('MTH-231', 'Calculus I', 3, 'The first calculus course.', 'MTH-138'),
  course('MTH-232', 'Calculus II', 3, 'Continues from Calculus I.', 'MTH-231'),
  course('MTH-333', 'Probability and Statistics I', 3, 'The mathematics of chance and data.', 'MTH-232'),
  course('MTH-336', 'Introductory Linear Algebra', 3, 'Vectors, matrices and systems of linear equations.', 'MTH-231'),
  course('MTH-434', 'Differential Equations I', 3, 'Equations that describe how things change.', 'MTH-232'),
  course('MTH-438', 'Biostatistics', 3, 'Statistics for biological and health data.', 'MTH-231'),

  course('PHY-241', 'General Physics I', 4, 'The first general physics course.', 'MTH-138'),
  course('PHY-242', 'General Physics II', 4, 'Continues from General Physics I.', 'PHY-241'),
  course('PHY-243', 'Mechanics', 4, 'Motion, forces and energy, using calculus.', 'MTH-231'),
  course('PHY-244', 'Electricity and Magnetism', 4, 'Electric and magnetic fields, using calculus.', 'PHY-243 MTH-232'),

  course('ACC-235', 'Financial and Managerial Accounting I', 3, 'Recording and reading the finances of a business.', MTH_132_OR_HIGHER),
  course('ACC-236', 'Financial and Managerial Accounting II', 3, 'Continues from Accounting I.', 'ACC-235'),
  course('BAF-330', 'Business Finance', 3, 'How businesses raise and spend money.', 'ACC-235 ECO-231'),
  course('ECO-231', 'Principles of Macroeconomics', 3, 'The economy as a whole, such as growth, jobs and inflation.', MTH_132_OR_HIGHER),
  course('MGT-333', 'Principles of Management', 3, 'Planning, organising and leading in a business.', 'MTH-131|MTH-132|MTH-133|MTH-136|MTH-137'),
  course('MKT-331', 'Principles of Marketing', 3, 'How businesses find customers and reach them.'),
];

const byCode = new Map(COURSES.map((c) => [c.code, c]));

/** The math for general education is always covered by the math in the major. */
const GENERAL_EDUCATION =
  'SMS-100 ENG-131 COM-130 RHC-133 CSC-131 GE-HPE GE-LANG-1 GE-LANG-2 GE-HUM GE-GLOBAL GE-SOCIAL GE-ARTS';
const CORE = 'CSE-138 CSC-210 CSC-211 CSC-241 CSC-242 CSC-234 CSC-332 CSC-333 CSE-430';

/** Groups are [name, how many courses or "all", codes]. */
function program(id: string, major: string, groups: [string, number | 'all', string][], notes: string[] = []): Program {
  const listed = groups.map(([name, choose, text]) => {
    const courses = text.split(' ');
    return { name, program: 'major' as const, choose: choose === 'all' ? courses.length : choose, courses };
  });
  // Prerequisites that aren't part of the major still have to be described.
  const codes = new Set(listed.flatMap((group) => group.courses));
  for (const code of codes) {
    const { prerequisites, corequisites } = byCode.get(code)!;
    [...prerequisites.flat(), ...corequisites].forEach((c) => codes.add(c));
  }
  return {
    id: `jcsu:${id}`,
    major,
    requirements: {
      courses: [...codes].map((code) => byCode.get(code)!),
      groups: listed,
      completed: [],
      other: [
        'At least 122 credits in total, 32 or more of them from this school. If you placed out of courses and fall short, add free electives.',
        'At least a C in every course for the major, and a 2.0 GPA.',
        ...notes,
      ],
    },
  };
}

// The first options with the fewest credits are the ones put on a route, so courses that need consent come last.
export const PROGRAMS: Program[] = [
  program('computer-engineering', 'Computer Engineering', [
    ['General education', 'all', GENERAL_EDUCATION],
    ['Computer science core', 'all', CORE],
    ['Computer engineering', 'all', 'CSE-330 CSE-331 CSE-332 CSE-334 CSE-335 CSE-432 CSE-433 CSE-434 CSE-438'],
    ['Math and physics', 'all', 'MTH-231 MTH-232 MTH-333 MTH-336 PHY-243 PHY-244'],
    ['Math choice', 1, 'MTH-434 MTH-438'],
    ['Electives', 3, 'CSC-331 CSC-334 CSC-437 CSC-438 CSC-335 CSC-336 CSC-339 CSC-433 CSC-435 CSC-432 CSE-435 CSE-439'],
  ]),
  program('computer-science-information-systems', 'Computer Science/Information Systems', [
    ['General education', 'all', `${GENERAL_EDUCATION} GE-SCIENCE`],
    ['Computer science core', 'all', CORE],
    ['Computer science', 'all', 'CSC-233 CSC-238 CSC-330 CSC-331 CSC-334 CSC-335 CSC-438'],
    ['Business', 'all', 'ACC-235 ACC-236 BAF-330 ECO-231 MGT-333 MKT-331'],
    ['Math', 'all', 'MTH-136 MTH-231'],
    ['Electives', 3, 'CSC-431 CSE-330 MTH-232 CSC-239 CSC-336 CSC-339 CSC-433 CSC-435 CSC-230 CSC-432 CSC-436 CSE-435 CSE-439'],
  ]),
  program(
    'information-systems-engineering',
    'Information Systems Engineering',
    [
      ['General education', 'all', GENERAL_EDUCATION],
      ['Computer science core', 'all', CORE],
      ['Computer science', 'all', 'CSC-238 CSC-331 CSC-334 CSC-335 CSC-438'],
      ['Computer engineering', 'all', 'CSE-330 CSE-331 CSE-332 CSE-334 CSE-335 CSE-432'],
      ['Math', 'all', 'MTH-136 MTH-231 MTH-232'],
      ['Physics I', 1, 'PHY-241 PHY-243'],
      ['Physics II', 1, 'PHY-242 PHY-244'],
      ['Electives', 3, 'CSC-233 CSC-437 CSE-438 CSE-433 CSE-434 CSE-436 CSC-335 CSC-336 CSC-339 CSC-433 CSC-435 CSC-230 CSE-435 CSE-439'],
    ],
    ['CSC-335 is listed as both required and an elective. It is counted once here.'],
  ),
];

export const findProgram = (id: string) => PROGRAMS.find((p) => p.id === id);

/** The course and everything a student must have finished, or placed out of, to be past it. */
function impliedBy(program: Program, code: string, found = new Set<string>()): Set<string> {
  if (found.has(code)) return found;
  found.add(code);
  const { prerequisites, corequisites } = program.requirements.courses.find((c) => c.code === code)!;
  for (const group of prerequisites) if (group.length === 1) impliedBy(program, group[0], found);
  for (const c of corequisites) impliedBy(program, c, found);
  return found;
}

/** Ticks a finished course with the ones before it, or unticks it with the ones that build on it. */
export function toggleFinished(program: Program, finished: string[], code: string): string[] {
  if (finished.includes(code)) return finished.filter((c) => !impliedBy(program, c).has(code));
  return [...new Set([...finished, ...impliedBy(program, code)])];
}

/** The program's courses as a checklist, each one listed once. */
export function checklist({ requirements }: Program): { name: string; courses: Course[] }[] {
  const shown = new Set<string>();
  const take = (codes: string[]) =>
    requirements.courses.filter((c) => codes.includes(c.code) && !shown.has(c.code) && shown.add(c.code));
  const groups = requirements.groups.map(({ name, courses }) => ({ name, courses: take(courses) }));
  return [...groups, { name: 'Other courses that count as prerequisites', courses: take(requirements.courses.map((c) => c.code)) }].filter(
    (group) => group.courses.length > 0,
  );
}
