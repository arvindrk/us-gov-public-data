-- Enough to read a call's story from its row: why it failed, as one word
-- (src/server/errors.ts), and what a successful call returned. Each entry of
-- `sources` now also says how its request went (status, error, attempts,
-- durationMs), failed requests included.
--
-- Requests turned away before their tool was known (rate limited) are rows
-- too, with no tool name.

ALTER TABLE tool_calls
  ALTER COLUMN tool_name DROP NOT NULL,
  ADD COLUMN error_kind text CHECK (error_kind IN (
    'invalid_args', 'unknown_tool', 'missing_credentials', 'upstream_error', 'upstream_unavailable',
    'rate_limited', 'script_error', 'internal'
  )),
  ADD COLUMN result_type text,
  ADD COLUMN result_summary text;
