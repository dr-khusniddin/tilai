'use strict';
const crypto = require('crypto');

const env = process.env;

const config = {
  port: Number(env.PORT || 3000),
  databaseUrl: env.DATABASE_URL || 'postgres://tilai:tilai@localhost:5432/tilai',
  jwtSecret: env.JWT_SECRET || (env.NODE_ENV === 'production' ? null : 'dev-secret-change-me'),
  production: env.NODE_ENV === 'production',
  uploadsDir: env.UPLOADS_DIR || require('path').join(__dirname, '..', 'data', 'uploads'),
  // ИИ: ключ задаётся только переменной окружения на сервере
  anthropicKey: env.ANTHROPIC_API_KEY || '',
  anthropicModel: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  aiMock: env.AI_MOCK === '1',
  // Расшифровка речи (сервис whisper в docker-compose). Пусто — расшифровку вводит преподаватель.
  whisperUrl: env.WHISPER_URL || '',
  maxAudioMb: Number(env.MAX_AUDIO_MB || 25),
};

if (!config.jwtSecret) {
  throw new Error('JWT_SECRET must be set in production');
}

config.newSecret = () => crypto.randomBytes(32).toString('hex');

module.exports = config;
