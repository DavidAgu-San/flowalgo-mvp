-- Tables for saved work. Safe to run more than once.
-- Run it in Neon's SQL Editor, or with: psql "$DATABASE_URL_UNPOOLED" -f db/schema.sql
-- Users and sign-in sessions are in Neon's own neon_auth schema.

create table if not exists flowcharts (
  id           uuid        primary key,
  -- The user's ID in neon_auth. Every query must filter on it.
  user_id      text        not null,
  title        text        not null,
  notes        text        not null,
  mermaid      text        not null,
  summary      text        not null,
  -- Steps filled in from the syllabus (InferredStep[] in src/lib/flowchart.ts).
  inferred     jsonb       not null default '[]',
  -- Only the file's name. The PDF itself is never stored.
  pdf_name     text,
  -- Hover and side panel text (Explanations in src/lib/flowchart.ts). Null until written.
  explanations jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- History: one student's charts, newest first.
create index if not exists flowcharts_by_user on flowcharts (user_id, created_at desc);
