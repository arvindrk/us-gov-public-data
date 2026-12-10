-- The commit a deployed server was built from. server_version only changes at
-- a release, so this tells apart code deployed between releases. Null for
-- builds without one (npm installs, self-hosted images).

ALTER TABLE tool_calls
  ADD COLUMN server_commit text;

ALTER TABLE feedback
  ADD COLUMN server_commit text;
