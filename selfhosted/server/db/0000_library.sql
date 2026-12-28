CREATE TABLE IF NOT EXISTS liked_tracks (
  owner TEXT NOT NULL,
  track_key TEXT NOT NULL,
  snapshot TEXT NOT NULL CHECK(length(snapshot) <= 4608),
  added_ms INTEGER NOT NULL,
  PRIMARY KEY (owner,track_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS likes_by_date ON liked_tracks (owner,added_ms DESC);
