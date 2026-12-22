-- Статусы пользователей, одобрение, временная блокировка, паспорт, письма

ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','archived'));
ALTER TABLE users ADD COLUMN banned_until TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN ban_reason TEXT;
ALTER TABLE users ADD COLUMN passport TEXT;
ALTER TABLE users ADD COLUMN approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN approved_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN archived_at TIMESTAMPTZ;
CREATE UNIQUE INDEX users_passport_uq ON users(passport) WHERE passport IS NOT NULL;

-- Чтобы полное удаление пользователя не упиралось в ссылки на него
ALTER TABLE groups        DROP CONSTRAINT groups_teacher_id_fkey,        ADD FOREIGN KEY (teacher_id)  REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE skill_levels  DROP CONSTRAINT skill_levels_set_by_fkey,      ADD FOREIGN KEY (set_by)      REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE topics        DROP CONSTRAINT topics_approved_by_fkey,       ADD FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE settings      DROP CONSTRAINT settings_updated_by_fkey,      ADD FOREIGN KEY (updated_by)  REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE publications  DROP CONSTRAINT publications_published_by_fkey, ADD FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE assignments   DROP CONSTRAINT assignments_partner_id_fkey,   ADD FOREIGN KEY (partner_id)  REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE disputes      DROP CONSTRAINT disputes_resolved_by_fkey,     ADD FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE disputes      DROP CONSTRAINT disputes_student_id_fkey,      ADD FOREIGN KEY (student_id)  REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE audit_log     DROP CONSTRAINT audit_log_user_id_fkey,        ADD FOREIGN KEY (user_id)     REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE attendance    DROP CONSTRAINT attendance_marked_by_fkey,     ADD FOREIGN KEY (marked_by)   REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reviews       ALTER COLUMN reviewer_id DROP NOT NULL;
ALTER TABLE reviews       DROP CONSTRAINT reviews_reviewer_id_fkey,      ADD FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE review_queue  DROP CONSTRAINT review_queue_reviewer_id_fkey, ADD FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE;

CREATE TABLE emails (
  id         SERIAL PRIMARY KEY,
  sender_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  recipient_ids INTEGER[] NOT NULL,
  sent       INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  skipped    INTEGER NOT NULL DEFAULT 0,
  kind       TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
