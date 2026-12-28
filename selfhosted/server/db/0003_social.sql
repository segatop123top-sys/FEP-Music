CREATE TABLE music_people (
 owner TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
 handle TEXT UNIQUE NOT NULL, nickname TEXT NOT NULL, hue INTEGER NOT NULL,
 seen INTEGER NOT NULL, seconds INTEGER NOT NULL DEFAULT 0, plays INTEGER NOT NULL DEFAULT 0,
 counted INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE music_pals (
 sender TEXT NOT NULL REFERENCES music_people(owner) ON DELETE CASCADE,
 target TEXT NOT NULL REFERENCES music_people(owner) ON DELETE CASCADE,
 ok INTEGER NOT NULL DEFAULT 0, stamp INTEGER NOT NULL, PRIMARY KEY(sender,target), CHECK(sender<>target)
);
--> statement-breakpoint
CREATE UNIQUE INDEX music_edges ON music_pals(min(sender,target),max(sender,target));
--> statement-breakpoint
CREATE TABLE music_notes (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL REFERENCES music_people(owner) ON DELETE CASCADE,
 body TEXT NOT NULL, stamp INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE music_mutes (
 source TEXT NOT NULL REFERENCES music_people(owner) ON DELETE CASCADE,
 target TEXT NOT NULL REFERENCES music_people(owner) ON DELETE CASCADE,
 PRIMARY KEY(source,target)
);
--> statement-breakpoint
CREATE TABLE music_rooms (
 code TEXT PRIMARY KEY, leader TEXT NOT NULL UNIQUE REFERENCES music_people(owner) ON DELETE CASCADE,
 title TEXT NOT NULL, listed INTEGER NOT NULL, stamp INTEGER NOT NULL, snapshot TEXT, position REAL NOT NULL DEFAULT 0, live INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE music_members (
 owner TEXT PRIMARY KEY REFERENCES music_people(owner) ON DELETE CASCADE, room TEXT NOT NULL REFERENCES music_rooms(code) ON DELETE CASCADE, stamp INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX music_attendance ON music_members(room,stamp);
