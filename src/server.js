'use strict';
const config = require('./config');
const db = require('./db');
const { ensureContent } = require('./db/seed');
const { createApp } = require('./app');
const retention = require('./services/retention');

async function main() {
  await db.migrate();
  await ensureContent();
  const app = createApp();
  app.listen(config.port, () => console.log(`Til AI listening on :${config.port}`));
  // ежедневное удаление аудио старше срока хранения
  retention.schedule();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
