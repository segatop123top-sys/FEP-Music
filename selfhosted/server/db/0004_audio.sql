CREATE TABLE media (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL, artist TEXT NOT NULL, genre TEXT NOT NULL, search TEXT NOT NULL,
  fingerprint TEXT NOT NULL, size INTEGER NOT NULL CHECK(size>0), duration INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'private' CHECK(state IN ('private','pending','public','declined','blocked')),
  created INTEGER NOT NULL, requested INTEGER, published INTEGER, notice TEXT NOT NULL DEFAULT '',
  UNIQUE(owner,fingerprint)
);
CREATE UNIQUE INDEX one_release ON media(fingerprint) WHERE state='public';
CREATE INDEX media_feed ON media(state,published DESC);
CREATE INDEX media_owner ON media(owner, created DESC);
CREATE TABLE flags (
  id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  user TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL, stamp INTEGER NOT NULL, PRIMARY KEY(id,user)
);
CREATE TABLE roles (
  owner TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  moderator INTEGER NOT NULL DEFAULT 0, suspended INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE actions(
  seq INTEGER PRIMARY KEY AUTOINCREMENT, track TEXT NOT NULL, moderator TEXT,
  action TEXT NOT NULL, stamp INTEGER NOT NULL
);
-- A durable queue ensures that account deletion also revokes the underlying media.
CREATE TABLE retired(id TEXT PRIMARY KEY);
CREATE TRIGGER retire_media AFTER DELETE ON media BEGIN
  INSERT OR IGNORE INTO retired(id) VALUES(OLD.id);
  DELETE FROM liked_tracks WHERE track_key='upload:'||OLD.id;
  DELETE FROM wave_blocks WHERE track='upload:'||OLD.id;
END;
CREATE TRIGGER forget_media AFTER DELETE ON media BEGIN
  UPDATE playlists SET tracks=(SELECT json_group_array(json(value)) FROM json_each(playlists.tracks)
    WHERE json_extract(value,'$.id')<>'upload:'||OLD.id), count=count-1
    WHERE instr(tracks,'"id":"upload:'||OLD.id||'"')>0;
END;
CREATE TRIGGER unlist_media AFTER UPDATE OF state ON media
 WHEN OLD.state='public' AND NEW.state<>'public' BEGIN
  DELETE FROM liked_tracks WHERE track_key='upload:'||OLD.id AND owner<>OLD.owner;
  UPDATE playlists SET tracks=(SELECT json_group_array(json(value)) FROM json_each(playlists.tracks)
    WHERE json_extract(value,'$.id')<>'upload:'||OLD.id), count=count-1
    WHERE owner<>OLD.owner AND instr(tracks,'"id":"upload:'||OLD.id||'"')>0;
END;
