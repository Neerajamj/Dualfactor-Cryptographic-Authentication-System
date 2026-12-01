const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true, minlength: 3 },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["candidate", "recruiter", "admin"], default: "candidate" },
    mfaSecretEnc: { type: String, default: null },
    mfaEnabled: { type: Boolean, default: false },
    lastTotpStep: { type: Number, default: 0 },
    trustedIps: { type: [String], default: [] },
    recoveryCodes: { type: [String], default: [] },
    failedAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    profile: {
      headline: { type: String, maxlength: 120, default: "" },
      skills: { type: [String], default: [] },
      about: { type: String, maxlength: 1000, default: "" },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);