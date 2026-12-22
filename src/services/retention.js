'use strict';
// Срок хранения записей: аудио старше recording_retention_days удаляется, расшифровка и оценки остаются.
const fs = require('fs');
const db = require('../db');
const settings = require('./settings');

async function run() {
  const s = await settings.getAll();
  const rows = await db.many(
    `SELECT id, audio_path FROM attempts WHERE audio_path IS NOT NULL AND created_at < now() - make_interval(days => $1)`,
    [s.recording_retention_days]);
  for (const r of rows) {
    fs.unlink(r.audio_path, () => {});
    await db.query('UPDATE attempts SET audio_path=NULL WHERE id=$1', [r.id]);
  }
  if (rows.length) await db.audit(null, 'retention.audio_deleted', 'attempts', null, { count: rows.length });
  return rows.length;
}

function schedule() {
  const tick = () => run().catch((e) => console.error('retention', e.message));
  setTimeout(tick, 60 * 1000);
  setInterval(tick, 24 * 3600 * 1000).unref();
}

module.exports = { run, schedule };
