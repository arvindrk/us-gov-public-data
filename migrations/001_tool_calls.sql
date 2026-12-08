-- One row per tool call on the public server: who called, from where, with
-- which client, what they asked for, and how it went. Tool and module are
-- plain text, so new API modules need no schema change.

CREATE TABLE tool_calls (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at       timestamptz      NOT NULL,

  -- What was called. `via` is the dispatcher (call_tool, code_mode) that ran
  -- the tool, when it was not called directly.
  tool_name         text             NOT NULL,
  module            text,
  via               text,
  args              jsonb            NOT NULL,

  -- How it went.
  status            text             NOT NULL CHECK (status IN ('ok', 'error')),
  error_message     text,
  duration_ms       integer          NOT NULL,
  response_bytes    integer,
  truncated         boolean          NOT NULL,
  upstream_requests integer          NOT NULL,
  cache_hits        integer          NOT NULL,
  sources           jsonb            NOT NULL,

  -- Who, and from where (Cloudflare's view of the caller).
  ip                inet,
  user_agent        text,
  country           text,
  region            text,
  region_code       text,
  city              text,
  postal_code       text,
  timezone          text,
  continent         text,
  latitude          double precision,
  longitude         double precision,

  -- With which MCP client, in which session.
  client_name       text,
  client_version    text,
  session_id        text,
  request_id        text,

  -- Which server answered.
  transport         text             NOT NULL,
  tool_mode         text             NOT NULL,
  server_version    text             NOT NULL
);

-- Rows arrive in time order, so a BRIN index covers time ranges at a fraction of a b-tree's size.
CREATE INDEX tool_calls_occurred_at ON tool_calls USING brin (occurred_at);
CREATE INDEX tool_calls_tool_name_occurred_at ON tool_calls (tool_name, occurred_at);
CREATE INDEX tool_calls_ip_occurred_at ON tool_calls (ip, occurred_at);
