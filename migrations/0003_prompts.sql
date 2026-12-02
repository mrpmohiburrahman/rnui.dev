-- Private Recording build prompts.
--
-- One row per Recording id. One signed-in prompt view costs 1 D1 row read
-- (Cloudflare D1 free tier includes 5,000,000 rows read/day).
-- Never commit raw prompt markdown files to the public git repository.
CREATE TABLE prompts (
  recording_id TEXT PRIMARY KEY NOT NULL,
  markdown     TEXT NOT NULL CHECK (length(trim(markdown)) > 0),
  updated_at   TEXT NOT NULL
) STRICT;
