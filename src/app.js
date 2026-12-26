'use strict';
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const auth = require('./auth');
const config = require('./config');
const ai = require('./services/ai');
const transcribe = require('./services/transcribe');

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'"],
      },
    },
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(auth.loadUser);

  app.get('/api/health', (_req, res) => res.json({ ok: true, ai: ai.enabled(), whisper: transcribe.enabled() }));
  app.use('/api', auth.csrfGuard);
  app.use('/api', auth.pendingGuard);
  app.use('/api/public', require('./routes/public'));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api', require('./routes/classroom').router);
  app.use('/api', require('./routes/control'));
  app.use('/api', require('./routes/placement'));
  app.use('/api', require('./routes/admin'));
  app.use('/api', require('./routes/content'));
  app.use('/api', require('./routes/teaching'));
  app.use('/api', require('./routes/student'));
  app.use('/api', require('./routes/research'));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

  app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html', maxAge: config.production ? '1h' : 0 }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'server_error' : err.message, details: err.details });
  });
  return app;
}

module.exports = { createApp };
