CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY, identity_hash TEXT NOT NULL UNIQUE,
  salt TEXT, verifier TEXT, created_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS library_keys (
  digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  expires_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS library_key_expiry ON library_keys(expires_ms);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS library_limits (
  bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS google_once (nonce TEXT PRIMARY KEY, expires_ms INTEGER NOT NULL);

