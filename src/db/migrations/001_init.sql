-- Til AI — схема базы данных, этап 1

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  login         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','methodist','teacher','student','researcher')),
  lang          TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz','ru','en')),
  is_minor      BOOLEAN NOT NULL DEFAULT FALSE,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Псевдоним для исследования. Таблица соответствия доступна только администратору.
CREATE TABLE pseudonyms (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code    TEXT NOT NULL UNIQUE
);

-- Согласия: participation (участие), recording (запись голоса), research (данные для исследования)
CREATE TABLE consents (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('participation','recording','research')),
  granted    BOOLEAN NOT NULL,
  by_parent  BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);

CREATE TABLE courses (
  id     SERIAL PRIMARY KEY,
  slug   TEXT NOT NULL UNIQUE,
  title  JSONB NOT NULL,           -- {"uz": "...", "ru": "...", "en": "..."}
  domain TEXT NOT NULL DEFAULT 'general'
);

CREATE TABLE groups (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  course_id    INTEGER NOT NULL REFERENCES courses(id),
  teacher_id   INTEGER REFERENCES users(id),
  research_arm TEXT NOT NULL DEFAULT 'none' CHECK (research_arm IN ('none','experimental','control')),
  stream       TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE group_members (
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);

-- Уровень по навыку. История хранится полностью; текущий уровень — последняя запись.
CREATE TABLE skill_levels (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill      TEXT NOT NULL CHECK (skill IN ('listening','dialogue','explanation','reading','writing')),
  level      TEXT NOT NULL CHECK (level IN ('A1','A2','B1','B2','C1','pending')),
  source     TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','diagnostic','transition')),
  note       TEXT,
  set_by     INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX skill_levels_user ON skill_levels(user_id, skill, created_at DESC);

-- Тема: общие действия одинаковы для всех уровней
CREATE TABLE topics (
  id         SERIAL PRIMARY KEY,
  course_id  INTEGER NOT NULL REFERENCES courses(id),
  title      JSONB NOT NULL,
  skill      TEXT NOT NULL CHECK (skill IN ('listening','dialogue','explanation','reading','writing')),
  task_type  TEXT NOT NULL DEFAULT 'open' CHECK (task_type IN ('open','closed')),
  actions    JSONB NOT NULL DEFAULT '[]',   -- [{key,title:{..},full:{..},partial:{..},none:{..}}]
  status     TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  approved_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Вариант задания для уровня. set_no: 1 — основной, 2 — равноценный для пересдачи
CREATE TABLE variants (
  id           SERIAL PRIMARY KEY,
  topic_id     INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  level        TEXT NOT NULL CHECK (level IN ('A1','A2','B1','B2','C1')),
  set_no       INTEGER NOT NULL DEFAULT 1,
  instruction  JSONB NOT NULL,        -- {"uz","ru"}
  partner_card JSONB,                 -- карточка партнёра/пациента {"uz","ru","en"}
  facts        JSONB NOT NULL DEFAULT '[]',   -- ключевые факты для проверки
  supports     JSONB NOT NULL DEFAULT '[]',   -- разрешённые опоры на проверке
  example      TEXT,                  -- пример ожидаемой реплики
  criteria     JSONB NOT NULL DEFAULT '[]',   -- [{key,title:{..},descriptor:{..}}]
  closed_key   JSONB,                 -- для закрытых заданий: [{q, options, answer}]
  UNIQUE (topic_id, level, set_no)
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Публикация темы для группы. scale — снимок настроек шкалы на момент публикации.
CREATE TABLE publications (
  id           SERIAL PRIMARY KEY,
  group_id     INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  topic_id     INTEGER NOT NULL REFERENCES topics(id),
  kind         TEXT NOT NULL DEFAULT 'lesson' CHECK (kind IN ('lesson','minimum')),
  due_date     DATE,
  scale        JSONB NOT NULL,
  published_by INTEGER REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE assignments (
  id             SERIAL PRIMARY KEY,
  publication_id INTEGER NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  student_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id     INTEGER NOT NULL REFERENCES variants(id),
  level          TEXT NOT NULL,
  partner_id     INTEGER REFERENCES users(id),
  UNIQUE (publication_id, student_id)
);

CREATE TABLE attempts (
  id                SERIAL PRIMARY KEY,
  assignment_id     INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  mode              TEXT NOT NULL CHECK (mode IN ('practice','check')),
  attempt_no        INTEGER,                -- номер зачётной попытки
  variant_id        INTEGER NOT NULL REFERENCES variants(id),
  answer_text       TEXT,
  audio_path        TEXT,
  transcript        TEXT,
  transcript_source TEXT CHECK (transcript_source IN ('student_text','whisper','teacher')),
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN
                    ('draft','submitted','ai_ready','second_review','under_review','not_observed','published')),
  meta              JSONB NOT NULL DEFAULT '{}',  -- поведенческие данные: время, паузы, подсказки
  final_total       NUMERIC,
  final_score       INTEGER,
  final_mark        INTEGER,
  feedback          JSONB,                  -- {success, next_step} для студента
  submitted_at      TIMESTAMPTZ,
  published_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX attempts_assignment ON attempts(assignment_id);

CREATE TABLE self_reports (
  id            SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  attempt_id    INTEGER REFERENCES attempts(id) ON DELETE SET NULL,
  phase         TEXT NOT NULL CHECK (phase IN ('pre','post')),
  calm          INTEGER CHECK (calm BETWEEN 1 AND 5),
  confidence    INTEGER CHECK (confidence BETWEEN 1 AND 5),
  others_effect INTEGER CHECK (others_effect BETWEEN 1 AND 5),
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ai_suggestions (
  id         SERIAL PRIMARY KEY,
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  model      TEXT,
  payload    JSONB,
  error      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reviews (
  id          SERIAL PRIMARY KEY,
  attempt_id  INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  kind        TEXT NOT NULL CHECK (kind IN ('first','second','resolution','dispute')),
  actions     JSONB NOT NULL,     -- {key: {points, comment}}
  criteria    JSONB NOT NULL,     -- {key: {score, comment}}
  not_observed TEXT[] NOT NULL DEFAULT '{}',
  total       NUMERIC,
  score       INTEGER,
  ai_agreed   BOOLEAN,            -- принял ли проверяющий предложение ИИ без изменений
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE review_queue (
  attempt_id  INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  kind        TEXT NOT NULL CHECK (kind IN ('second','resolution','dispute')),
  done        BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (attempt_id, kind)
);

CREATE TABLE disputes (
  id           SERIAL PRIMARY KEY,
  attempt_id   INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  student_id   INTEGER NOT NULL REFERENCES users(id),
  item_key     TEXT NOT NULL,
  message      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolution   TEXT,
  resolved_by  INTEGER REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ
);

CREATE TABLE audit_log (
  id        BIGSERIAL PRIMARY KEY,
  user_id   INTEGER REFERENCES users(id),
  action    TEXT NOT NULL,
  entity    TEXT,
  entity_id INTEGER,
  data      JSONB,
  at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
