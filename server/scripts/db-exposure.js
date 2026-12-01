require("dotenv").config();
const mongoose = require("mongoose");
const speakeasy = require("../../mfa/node_modules/speakeasy");
const mfa = require("mfa");
const User = require("../models/User");

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const u = await User.findOne({ username: (process.argv[2] || "").toLowerCase() }).lean();
  if (!u || !u.mfaSecretEnc) { console.log("User not found or MFA not set up"); process.exit(1); }

  console.log("--- What an attacker sees after stealing the database ---");
  console.log("passwordHash :", u.passwordHash);
  console.log("mfaSecretEnc :", u.mfaSecretEnc);

  const stolenOtp = speakeasy.totp({ secret: u.mfaSecretEnc, encoding: "ascii" });
  const realOtp = speakeasy.totp({ secret: mfa.decrypt(u.mfaSecretEnc), encoding: "base32" });
  console.log("\nOTP computed from the stolen value :", stolenOtp);
  console.log("OTP your authenticator really shows:", realOtp, "(needs the server's encryption key)");
  console.log("Attacker's OTP valid?              :", stolenOtp === realOtp);
  process.exit(0);
})();