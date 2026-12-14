-- AI usage survey (DX) — two new tables. Touches nothing that already exists.
-- Safe to run twice: every statement is IF NOT EXISTS / ON CONFLICT DO NOTHING.
-- Choice keys are defined in lib/survey-ai/questions.ts.

BEGIN;

CREATE TABLE IF NOT EXISTS survey_ai_usage (
    employee_id     text PRIMARY KEY,            -- from the login session, never from the form
    fullname        text NOT NULL,               -- copied when the person answered
    department      text NOT NULL DEFAULT '',
    uses_ai         boolean NOT NULL,            -- Q1
    tools           text[] NOT NULL DEFAULT '{}',-- Q2
    tools_other     text,
    purposes        text[] NOT NULL DEFAULT '{}',-- Q3
    purposes_other  text,
    frequency       text,                        -- Q4
    payment         text,                        -- Q5
    data_types      text[] NOT NULL DEFAULT '{}',-- Q6
    data_other      text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS survey_ai_config (
    id          integer PRIMARY KEY CHECK (id = 1),  -- one row only
    is_open     boolean NOT NULL DEFAULT true,
    closes_at   timestamptz,
    updated_by  text,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO survey_ai_config (id, is_open) VALUES (1, true) ON CONFLICT (id) DO NOTHING;

COMMIT;

-- Undo (only if the feature is dropped; this deletes every answer):
--   DROP TABLE survey_ai_usage;
--   DROP TABLE survey_ai_config;
