'use strict';
// Расшифровка речи через локальный сервис whisper (docker-compose).
// Аудио не покидает сервер в Узбекистане. Если сервис не настроен — расшифровку вводит преподаватель.
const fs = require('fs');
const path = require('path');
const config = require('../config');

function enabled() {
  return !!config.whisperUrl;
}

async function transcribe(filePath) {
  if (!enabled()) return null;
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([buf]), path.basename(filePath));
  form.append('language', 'en');
  const res = await fetch(config.whisperUrl.replace(/\/$/, '') + '/transcribe', { method: 'POST', body: form });
  if (!res.ok) throw new Error('whisper_failed_' + res.status);
  const data = await res.json();
  return (data.text || '').trim();
}

module.exports = { enabled, transcribe };
