CREATE TABLE IF NOT EXISTS verified_mail (
 owner TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
 address_hash TEXT NOT NULL UNIQUE,
 masked TEXT NOT NULL,
 verified_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS email_challenges (
 owner TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
 challenge TEXT NOT NULL,
 address_hash TEXT NOT NULL,
 masked TEXT NOT NULL,
 digest TEXT NOT NULL,
 expires_ms INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS playlists (
 owner TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 id TEXT NOT NULL,
 name TEXT NOT NULL,
 count INTEGER NOT NULL,
 tracks TEXT NOT NULL,
 created_ms INTEGER NOT NULL,
 PRIMARY KEY (owner,id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS wave_blocks (
 owner TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 track TEXT NOT NULL,
 created_ms INTEGER NOT NULL,
 PRIMARY KEY (owner,track)
);
