const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    username: String,
    ip: String,
    type: {
      type: String,
      enum: ["setup_required", "otp_skipped_trusted", "otp_required_new_ip", "otp_verified", "recovery_used", "password_failed", "otp_failed"],
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.model("LoginEvent", schema);
