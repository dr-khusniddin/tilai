-- Входная диагностика уровня
CREATE TABLE placement_tests (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','writing','done')),
  current_level TEXT CHECK (current_level IN ('A1','A2','B1','B2','C1')),
  orders        JSONB NOT NULL DEFAULT '{}',   -- {item_id: [перестановка вариантов]}
  answers       JSONB NOT NULL DEFAULT '{}',   -- {item_id: индекс исходного варианта}
  blocks        JSONB NOT NULL DEFAULT '[]',   -- [{level, correct, total, sections:{listening:[c,t],...}}]
  tts_missing   BOOLEAN NOT NULL DEFAULT false,
  writing_text  TEXT,
  writing_level TEXT,
  writing_note  TEXT,
  result        JSONB,                          -- {overall, below_a1, sections:{...}, skills:{...}}
  retake_allowed BOOLEAN NOT NULL DEFAULT false,
  retake_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  applied_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  applied_at    TIMESTAMPTZ,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ
);
CREATE INDEX placement_user ON placement_tests(user_id, started_at DESC);
