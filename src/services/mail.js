'use strict';
// Отправка писем через SMTP (по умолчанию Gmail с «паролем приложения»).
// Настройки только в переменных окружения: SMTP_USER, SMTP_PASS (+ при необходимости SMTP_HOST, SMTP_PORT, MAIL_FROM).
const nodemailer = require('nodemailer');

let transport = null;
const sent = []; // в тестах (MAIL_MOCK=1) письма складываются сюда

function enabled() {
  return process.env.MAIL_MOCK === '1' || !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function layout(body, siteUrl) {
  return `<!doctype html><html><body style="margin:0;background:#EEEDFA;font-family:Arial,Helvetica,sans-serif;color:#26244A">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#6C5DD3;color:#ffffff;padding:18px 24px;font-size:20px;font-weight:bold">Til <span style="color:#FF9F43">AI</span></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">${escapeHtml(body).replace(/\n/g, '<br>')}</td></tr>
${siteUrl ? `<tr><td style="padding:0 24px 24px"><a href="${escapeHtml(siteUrl)}" style="display:inline-block;background:#6C5DD3;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px">Til AI</a></td></tr>` : ''}
</table></td></tr></table></body></html>`;
}

async function send({ to, subject, text, siteUrl }) {
  if (!enabled()) throw Object.assign(new Error('mail_not_configured'), { status: 503 });
  const msg = {
    from: process.env.MAIL_FROM || `Til AI <${process.env.SMTP_USER || 'no-reply@tilai.uz'}>`,
    to, subject, text: text + (siteUrl ? `\n\n${siteUrl}` : ''), html: layout(text, siteUrl),
  };
  if (process.env.MAIL_MOCK === '1') { sent.push(msg); return; }
  await getTransport().sendMail(msg);
}

module.exports = { enabled, send, sent };
