ALTER TABLE profiles ADD COLUMN pending INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE email_challenges ADD COLUMN purpose TEXT NOT NULL DEFAULT 'bind';
--> statement-breakpoint
ALTER TABLE email_challenges ADD COLUMN relay_key TEXT;
--> statement-breakpoint
ALTER TABLE email_challenges ADD COLUMN provider TEXT NOT NULL DEFAULT 'local';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS signup_challenges (
  ticket TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  address_hash TEXT NOT NULL,
  masked TEXT NOT NULL,
  digest TEXT NOT NULL,
  expires_ms INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  relay_key TEXT,
  provider TEXT NOT NULL DEFAULT 'local',
  created_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS signup_challenge_expiry ON signup_challenges(expires_ms);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS signup_challenge_owner ON signup_challenges(owner);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS email_challenge_token ON email_challenges(challenge);
