-- Регистрация по коду группы, расписание, посещаемость

ALTER TABLE groups ADD COLUMN invite_code TEXT UNIQUE;
ALTER TABLE groups ADD COLUMN invite_open BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE groups ADD COLUMN subject TEXT;
ALTER TABLE groups ADD COLUMN starts_on DATE;
ALTER TABLE groups ADD COLUMN ends_on DATE;

ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN phone TEXT;
ALTER TABLE users ADD COLUMN last_login_at TIMESTAMPTZ;

CREATE TABLE schedule (
  id         SERIAL PRIMARY KEY,
  group_id   INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),  -- 1 = понедельник
  starts_at  TIME NOT NULL,
  ends_at    TIME NOT NULL,
  room       TEXT,
  CHECK (ends_at > starts_at)
);

CREATE TABLE attendance (
  group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day       DATE NOT NULL,
  status    TEXT NOT NULL CHECK (status IN ('present','absent','late','excused')),
  marked_by INTEGER REFERENCES users(id),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id, day)
);
