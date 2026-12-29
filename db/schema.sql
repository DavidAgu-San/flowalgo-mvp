-- Tables for saved work. Safe to run more than once.
-- Run it in Neon's SQL Editor, or with: psql "$DATABASE_URL_UNPOOLED" -f db/schema.sql
-- Users and sign-in sessions are in Neon's own neon_auth schema.
-- It is one DO block because some web SQL editors accept only one command at a time.
do $$
begin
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

  create table if not exists degree_plans (
    id                uuid        primary key,
    user_id           text        not null,
    major             text        not null,
    minor             text        not null,
    -- What the student pasted in.
    requirements_text text        not null,
    completed_text    text        not null,
    -- Claude's reading of that text (Requirements in src/lib/degree.ts).
    requirements      jsonb       not null,
    -- SavedSettings in src/lib/degree.ts. The routes are worked out from it, so they aren't stored.
    settings          jsonb       not null,
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now()
  );

  create index if not exists degree_plans_by_user on degree_plans (user_id, created_at desc);
end
$$;
