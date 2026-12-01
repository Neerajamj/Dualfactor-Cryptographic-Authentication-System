const crypto = require("crypto");
const speakeasy = require("speakeasy");
const QRCode = require("qrcode");

const ISSUER = "DualFactorAuth";
const STEP_SECONDS = 30;

function getKey() {
  const hex = process.env.MFA_ENCRYPTION_KEY;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("MFA_ENCRYPTION_KEY must be 64 hex chars (32 bytes)");
  }
  return Buffer.from(hex, "hex");
}

// AES-256-GCM: returns "iv:tag:ciphertext" (base64 parts)
function encrypt(plainText) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, enc].map((b) => b.toString("base64")).join(":");
}

function decrypt(payload) {
  const [iv, tag, enc] = payload.split(":").map((p) => Buffer.from(p, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

function generateSecret(label) {
  const s = speakeasy.generateSecret({ length: 20, name: `${ISSUER}:${label}`, issuer: ISSUER });
  return { base32: s.base32, otpauthUrl: s.otpauth_url };
}

function qrDataUrl(otpauthUrl) {
  return QRCode.toDataURL(otpauthUrl);
}

// Verifies a TOTP code (+/-1 step drift) and blocks replay of an already-used step.
function verifyTotp(base32Secret, token, lastUsedStep = 0) {
  const result = speakeasy.totp.verifyDelta({
    secret: base32Secret,
    encoding: "base32",
    token: String(token),
    step: STEP_SECONDS,
    window: 1,
  });
  if (!result) return { valid: false };
  const step = Math.floor(Date.now() / 1000 / STEP_SECONDS) + result.delta;
  if (step <= lastUsedStep) return { valid: false, replay: true };
  return { valid: true, step };
}

// Current code for a secret (used by the tests)
function totpNow(base32Secret) {
  return speakeasy.totp({ secret: base32Secret, encoding: "base32", step: STEP_SECONDS });
}

module.exports = { encrypt, decrypt, generateSecret, qrDataUrl, verifyTotp, totpNow };
