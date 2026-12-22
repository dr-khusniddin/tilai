-- Аудио ответов хранится в базе: не теряется при перезапуске сервера и попадает в резервную копию
CREATE TABLE audio_files (
  attempt_id INTEGER PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
  mime       TEXT NOT NULL,
  data       BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
