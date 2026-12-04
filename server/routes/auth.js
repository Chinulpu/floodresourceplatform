const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { db } = require('../db');
const { uid, nowIso } = require('../lib/common');
const {
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  optionalAuth,
} = require('../lib/auth');
const { issueOtp, checkOtp, OTP_TTL_SECONDS } = require('../lib/otp');
const { sendOtpEmail, isMailConfigured, maskEmail } = require('../lib/mailer');

const router = express.Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(7).max(30),
  password: z.string().min(8).max(200),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  role: z.enum(['citizen', 'operator']).default('citizen'),
});

// Email verification. When SMTP is configured (see server/lib/mailer.js) the
// code is sent to the inbox and never returned in the response. Without it the
// code comes back in the response so the demo still works on a fresh checkout.
// DEMO_OTP=true forces the on-screen code even when SMTP is configured.
// Requesting again while a code is still valid resends the same code.
router.post('/otp/request', async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address.' });

  const email = parsed.data.email.toLowerCase();
  const { code, expiresInSeconds } = issueOtp(email);
  const demoForced = process.env.DEMO_OTP === 'true';

  if (!demoForced && isMailConfigured()) {
    try {
      await sendOtpEmail(email, code, Math.round(OTP_TTL_SECONDS / 60));
      return res.json({
        delivered: true,
        demo: false,
        email: maskEmail(email),
        message: `Verification code sent to ${maskEmail(email)}. Check the inbox and the spam folder.`,
        expiresInSeconds,
      });
    } catch (error) {
      console.error('Verification email failed:', error.message);
      return res.status(502).json({
        error: 'The verification email could not be sent. Check SMTP_USER / SMTP_PASS in .env, or set DEMO_OTP=true to show the code on screen.',
      });
    }
  }

  res.json({
    delivered: false,
    demo: true,
    message: 'Email delivery is not configured, so the demo code is shown here.',
    code,
    expiresInSeconds,
  });
});

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please check the registration details.', details: parsed.error.flatten() });
  }
  const { fullName, email, phone, password, otp } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  const otpStatus = checkOtp(normalizedEmail, otp);
  if (otpStatus !== 'ok') {
    return res.status(400).json({
      error:
        otpStatus === 'missing'
          ? 'Request a code first: continue and enter the 6 digits sent to your inbox.'
          : otpStatus === 'expired'
            ? 'That code has expired after too many wrong attempts. Press “Resend code” for a fresh one.'
            : 'That code does not match. Use the latest code — pressing “Resend code” again sends the same code while it is still valid.',
      details: { otp: otpStatus },
    });
  }
  const exists = db.prepare('SELECT id FROM citizens WHERE lower(email) = ?').get(normalizedEmail);
  if (exists) return res.status(409).json({ error: 'An account with this email already exists.' });

  const citizen = {
    id: uid('cit_'),
    fullName,
    email: normalizedEmail,
    phone,
    passwordHash: bcrypt.hashSync(password, 10),
    createdAt: nowIso(),
  };
  db.prepare(`
    INSERT INTO citizens (id, full_name, email, phone, password_hash, created_at, is_demo)
    VALUES (@id, @fullName, @email, @phone, @passwordHash, @createdAt, 0)
  `).run(citizen);

  setSessionCookie(res, { kind: 'citizen', id: citizen.id });
  res.status(201).json({
    user: {
      kind: 'citizen',
      id: citizen.id,
      name: fullName,
      fullName,
      email: normalizedEmail,
      phone,
      isDemo: false,
    },
  });
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Email and password are required.' });
  const { email, password, role } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  if (role === 'citizen') {
    const user = db.prepare('SELECT * FROM citizens WHERE lower(email) = ?').get(normalizedEmail);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    setSessionCookie(res, { kind: 'citizen', id: user.id });
    return res.json({
      user: {
        kind: 'citizen',
        id: user.id,
        name: user.full_name,
        fullName: user.full_name,
        email: user.email,
        phone: user.phone,
        isDemo: Boolean(user.is_demo),
      },
    });
  }

  const user = db.prepare('SELECT * FROM operators WHERE lower(email) = ?').get(normalizedEmail);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid operator credentials.' });
  }
  setSessionCookie(res, { kind: 'operator', id: user.id });
  return res.json({
    user: {
      kind: 'operator',
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isDemo: Boolean(user.is_demo),
    },
  });
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', optionalAuth, (req, res) => {
  if (!req.user) return res.status(401).json({ user: null });
  res.json({ user: req.user });
});

router.get('/session', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
