'use strict';
// Срок хранения записей: аудио старше recording_retention_days удаляется, расшифровка и оценки остаются.
const db = require('../db');
const settings = require('./settings');

async function run() {
  const s = await settings.getAll();
  const rows = await db.many(
    `DELETE FROM audio_files WHERE created_at < now() - make_interval(days => $1) RETURNING attempt_id`,
    [s.recording_retention_days]);
  for (const r of rows) await db.query('UPDATE attempts SET audio_path=NULL WHERE id=$1', [r.attempt_id]);
  if (rows.length) await db.audit(null, 'retention.audio_deleted', 'attempts', null, { count: rows.length });
  return rows.length;
}

function schedule() {
  const tick = () => run().catch((e) => console.error('retention', e.message));
  setTimeout(tick, 60 * 1000);
  setInterval(tick, 24 * 3600 * 1000).unref();
}

module.exports = { run, schedule };
