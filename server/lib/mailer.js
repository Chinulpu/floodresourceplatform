// Real email delivery for account verification codes.
//
// Configure any SMTP provider through environment variables. Gmail is the
// default: create an App Password (Google Account → Security → 2-Step
// Verification → App passwords) and put it in SMTP_PASS, not your normal
// password.
//
//   SMTP_USER=you@gmail.com
//   SMTP_PASS=the-16-character-app-password
//   SMTP_HOST / SMTP_PORT / SMTP_SECURE   optional, default Gmail 465 secure
//   MAIL_FROM                             optional display sender
//
// When SMTP is not configured the API falls back to returning the code in its
// response, so a fresh checkout still works without any account.
const nodemailer = require('nodemailer');

function smtpConfig() {
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').replace(/\s+/g, '');
  if (!user || !pass) return null;
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : true;
  const port = Number(process.env.SMTP_PORT) || (secure ? 465 : 587);
  return {
    host: String(process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
    port,
    secure,
    auth: { user, pass },
  };
}

let cached = null;

function transporter() {
  const config = smtpConfig();
  if (!config) return null;
  const key = JSON.stringify(config);
  if (!cached || cached.key !== key) {
    cached = { key, transport: nodemailer.createTransport(config) };
  }
  return cached.transport;
}

function isMailConfigured() {
  return Boolean(smtpConfig());
}

function maskEmail(email) {
  const [name, domain] = String(email).split('@');
  if (!domain) return email;
  const visible = name.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(1, name.length - visible.length))}@${domain}`;
}

async function sendOtpEmail(email, code, ttlMinutes) {
  const transport = transporter();
  if (!transport) return { sent: false, reason: 'not-configured' };

  const from = process.env.MAIL_FROM
    || `FloodRescue <${smtpConfig().auth.user}>`;

  await transport.sendMail({
    from,
    to: email,
    subject: `Your FloodRescue verification code: ${code}`,
    text: [
      'FloodRescue — account verification',
      '',
      `Your verification code is ${code}.`,
      `It is valid for ${ttlMinutes} minutes and can be used once.`,
      '',
      'If you did not try to create a FloodRescue account, ignore this email.',
      'For immediate danger call 112 (India) or 999.',
    ].join('\n'),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;color:#0a2a40;line-height:1.6">
        <h2 style="margin:0 0 4px">FloodRescue</h2>
        <p style="margin:0 0 18px;color:#5d7f93">Account verification</p>
        <p style="margin:0 0 8px">Your verification code is:</p>
        <p style="margin:0 0 18px;font-size:30px;font-weight:700;letter-spacing:6px;color:#0a6ea6">${code}</p>
        <p style="margin:0 0 8px">It is valid for ${ttlMinutes} minutes and can be used once.</p>
        <p style="margin:0;color:#5d7f93;font-size:13px">
          If you did not try to create a FloodRescue account, ignore this email.
          For immediate danger call 112 (India) or 999.
        </p>
      </div>
    `,
  });

  return { sent: true };
}

module.exports = { sendOtpEmail, isMailConfigured, maskEmail };
