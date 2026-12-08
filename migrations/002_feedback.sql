-- Requests and reports sent by agents through the submit_feedback tool:
-- missing data, formats that don't fit, broken tools, improvements. Triaged
-- by updating `status`.

CREATE TABLE feedback (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at      timestamptz      NOT NULL DEFAULT now(),

  kind            text             NOT NULL CHECK (kind IN ('missing_data', 'data_format', 'bug', 'improvement', 'other')),
  summary         text             NOT NULL,
  details         text             NOT NULL,
  tool_name       text,
  contact         text,
  status          text             NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'planned', 'done', 'declined')),

  -- Who sent it, and from where (the same columns as tool_calls).
  ip              inet,
  user_agent      text,
  country         text,
  region          text,
  region_code     text,
  city            text,
  postal_code     text,
  timezone        text,
  continent       text,
  latitude        double precision,
  longitude       double precision,
  client_name     text,
  client_version  text,
  session_id      text,
  server_version  text             NOT NULL
);

CREATE INDEX feedback_status_created_at ON feedback (status, created_at);
