const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mfa = require("mfa");
const User = require("../models/User");
const LoginEvent = require("../models/LoginEvent");
const getClientIp = require("../utils/ip");
const { requirePreAuth } = require("../middleware/auth");

const router = express.Router();
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const MAX_TRUSTED_IPS = 5;
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);

const sign = (user, purpose, expiresIn) =>
  jwt.sign({ sub: user.id, purpose }, process.env.JWT_SECRET, { algorithm: "HS256", expiresIn });
const publicUser = (u) => ({ username: u.username, role: u.role });
const isLocked = (user) => user.lockUntil && user.lockUntil > new Date();
const logEvent = (user, ip, type) =>
  LoginEvent.create({ user: user?._id, username: user?.username, ip, type }).catch(() => {});

function trustIp(user, ip) {
  if (!user.trustedIps.includes(ip)) user.trustedIps = [...user.trustedIps, ip].slice(-MAX_TRUSTED_IPS);
}

async function registerFailure(user) {
  user.failedAttempts += 1;
  if (user.failedAttempts >= MAX_ATTEMPTS) {
    user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
    user.failedAttempts = 0;
  }
  await user.save();
}

const normalizeCode = (c) => String(c || "").toLowerCase().replace(/[^a-f0-9]/g, "");
const generateRecoveryCodes = () =>
  Array.from({ length: 8 }, () => {
    const h = crypto.randomBytes(5).toString("hex");
    return `${h.slice(0, 5)}-${h.slice(5)}`;
  });

// POST /api/auth/register
router.post("/register", async (req, res, next) => {
  try {
    const { username, password } = req.body;
    const role = req.body.role || "candidate";
    if (typeof username !== "string" || username.length < 3) return res.status(400).json({ error: "Username must be at least 3 characters" });
    if (typeof password !== "string" || password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });
    if (!["candidate", "recruiter"].includes(role)) return res.status(400).json({ error: "Role must be candidate or recruiter" });

    if (await User.findOne({ username: username.toLowerCase() })) {
      return res.status(409).json({ error: "Username already taken" });
    }
    await User.create({ username, role, passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json({ message: "Registered. Please log in to set up your authenticator." });
  } catch (e) {
    next(e);
  }
});

// POST /api/auth/login: password step + adaptive (IP-based) risk decision
router.post("/login", async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (typeof username !== "string" || typeof password !== "string") return res.status(400).json({ error: "Username and password required" });

    const ip = getClientIp(req);
    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      return res.status(401).json({ error: "Invalid credentials" });
    }
    if (isLocked(user)) return res.status(423).json({ error: "Account temporarily locked. Try again later." });

    if (!(await bcrypt.compare(password, user.passwordHash))) {
      await logEvent(user, ip, "password_failed");
      await registerFailure(user);
      return res.status(401).json({ error: "Invalid credentials" });
    }

    // 1) MFA not set up yet -> must enrol
    if (!user.mfaEnabled) {
      await logEvent(user, ip, "setup_required");
      return res.json({ mfaRequired: true, mfaSetupRequired: true, preAuthToken: sign(user, "pre-auth", "5m") });
    }

    // 2) Risk rule: trusted IP -> skip OTP
    if (user.trustedIps.includes(ip)) {
      await logEvent(user, ip, "otp_skipped_trusted");
      return res.json({ mfaRequired: false, accessToken: sign(user, "access", "1h"), user: publicUser(user) });
    }

    // 3) Unrecognised IP -> OTP mandatory
    await logEvent(user, ip, "otp_required_new_ip");
    res.json({ mfaRequired: true, mfaSetupRequired: false, preAuthToken: sign(user, "pre-auth", "5m") });
  } catch (e) {
    next(e);
  }
});

// POST /api/auth/mfa/setup (pre-auth): QR; reuses a pending secret
router.post("/mfa/setup", requirePreAuth, async (req, res, next) => {
  try {
    const user = req.user;
    if (user.mfaEnabled) return res.status(400).json({ error: "MFA already enabled" });

    let base32;
    if (user.mfaSecretEnc) {
      base32 = mfa.decrypt(user.mfaSecretEnc);
    } else {
      base32 = mfa.generateSecret(user.username).base32;
      user.mfaSecretEnc = mfa.encrypt(base32);
      await user.save();
    }
    const otpauthUrl = `otpauth://totp/DualFactorAuth:${encodeURIComponent(user.username)}?secret=${base32}&issuer=DualFactorAuth`;
    res.json({ qr: await mfa.qrDataUrl(otpauthUrl), manualKey: base32 });
  } catch (e) {
    next(e);
  }
});

// POST /api/auth/mfa/verify (pre-auth): OTP step; success trusts this IP
router.post("/mfa/verify", requirePreAuth, async (req, res, next) => {
  try {
    const user = req.user;
    const ip = getClientIp(req);
    const { otp } = req.body;

    if (isLocked(user)) return res.status(423).json({ error: "Account temporarily locked. Try again later." });
    if (!user.mfaSecretEnc) return res.status(400).json({ error: "MFA not set up" });
    if (!/^\d{6}$/.test(otp || "")) return res.status(400).json({ error: "OTP must be 6 digits" });

    const result = mfa.verifyTotp(mfa.decrypt(user.mfaSecretEnc), otp, user.lastTotpStep);
    if (!result.valid) {
      await logEvent(user, ip, "otp_failed");
      await registerFailure(user);
      return res.status(401).json({ error: result.replay ? "Code already used" : "Invalid or expired code" });
    }

    const firstTime = !user.mfaEnabled;
    let recoveryCodes;
    if (firstTime) {
      recoveryCodes = generateRecoveryCodes();
      user.recoveryCodes = await Promise.all(recoveryCodes.map((c) => bcrypt.hash(normalizeCode(c), 10)));
    }

    user.lastTotpStep = result.step;
    user.mfaEnabled = true;
    user.failedAttempts = 0;
    user.lockUntil = null;
    trustIp(user, ip);
    await user.save();
    await logEvent(user, ip, "otp_verified");

    res.json({
      accessToken: sign(user, "access", "1h"),
      user: publicUser(user),
      ...(recoveryCodes ? { recoveryCodes } : {}),
    });
  } catch (e) {
    next(e);
  }
});

// POST /api/auth/mfa/recovery (pre-auth): one-time backup code
router.post("/mfa/recovery", requirePreAuth, async (req, res, next) => {
  try {
    const user = req.user;
    const ip = getClientIp(req);
    if (isLocked(user)) return res.status(423).json({ error: "Account temporarily locked. Try again later." });
    if (!user.mfaEnabled) return res.status(400).json({ error: "MFA not enabled" });

    const code = normalizeCode(req.body.code);
    let idx = -1;
    for (let i = 0; i < user.recoveryCodes.length; i++) {
      if (await bcrypt.compare(code, user.recoveryCodes[i])) { idx = i; break; }
    }
    if (idx === -1) {
      await logEvent(user, ip, "otp_failed");
      await registerFailure(user);
      return res.status(401).json({ error: "Invalid recovery code" });
    }

    user.recoveryCodes.splice(idx, 1);
    user.failedAttempts = 0;
    user.lockUntil = null;
    trustIp(user, ip);
    await user.save();
    await logEvent(user, ip, "recovery_used");

    res.json({ accessToken: sign(user, "access", "1h"), user: publicUser(user), recoveryCodesLeft: user.recoveryCodes.length });
  } catch (e) {
    next(e);
  }
});

module.exports = router;