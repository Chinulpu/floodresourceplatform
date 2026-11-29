const jwt = require('jsonwebtoken');
const { db } = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'flood-rescue-demo-secret-change-in-production';
const COOKIE_NAME = 'fr_session';

function signSession(principal) {
  return jwt.sign(principal, JWT_SECRET, { expiresIn: '7d' });
}

function setSessionCookie(res, principal) {
  res.cookie(COOKIE_NAME, signSession(principal), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function readPrincipal(req) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return null;
  try {
    const principal = jwt.verify(token, JWT_SECRET);
    if (!principal || !['citizen', 'operator'].includes(principal.kind)) return null;
    return principal;
  } catch {
    return null;
  }
}

function hydratePrincipal(principal) {
  if (!principal) return null;
  if (principal.kind === 'citizen') {
    const user = db
      .prepare('SELECT id, full_name, email, phone, created_at, is_demo FROM citizens WHERE id = ?')
      .get(principal.id);
    if (!user) return null;
    return {
      kind: 'citizen',
      id: user.id,
      name: user.full_name,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      createdAt: user.created_at,
      isDemo: Boolean(user.is_demo),
    };
  }
  const user = db
    .prepare('SELECT id, name, email, role, created_at, is_demo FROM operators WHERE id = ?')
    .get(principal.id);
  if (!user) return null;
  return {
    kind: 'operator',
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.created_at,
    isDemo: Boolean(user.is_demo),
  };
}

function optionalAuth(req, _res, next) {
  const principal = readPrincipal(req);
  req.principal = principal;
  req.user = hydratePrincipal(principal);
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  next();
}

function requireCitizen(req, res, next) {
  if (!req.user || req.user.kind !== 'citizen') {
    return res.status(401).json({ error: 'Citizen login required.' });
  }
  next();
}

function requireOperator(req, res, next) {
  if (!req.user || req.user.kind !== 'operator') {
    return res.status(403).json({ error: 'Authorized operator access required.' });
  }
  next();
}

module.exports = {
  COOKIE_NAME,
  signSession,
  setSessionCookie,
  clearSessionCookie,
  optionalAuth,
  requireAuth,
  requireCitizen,
  requireOperator,
};
