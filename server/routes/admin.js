const express = require("express");
const User = require("../models/User");
const LoginEvent = require("../models/LoginEvent");
const { requireAccess } = require("../middleware/auth");
const requireRole = require("../middleware/role");

const router = express.Router();
router.use(requireAccess, requireRole("admin"));

router.get("/users", async (req, res, next) => {
  try {
    res.json(await User.find().select("username role mfaEnabled createdAt").sort({ createdAt: -1 }));
  } catch (e) {
    next(e);
  }
});

// Numbers for the "Performance Metrics" slide
router.get("/metrics", async (req, res, next) => {
  try {
    const rows = await LoginEvent.aggregate([{ $group: { _id: "$type", count: { $sum: 1 } } }]);
    const counts = Object.fromEntries(rows.map((r) => [r._id, r.count]));
    const skipped = counts.otp_skipped_trusted || 0;
    const challenged = counts.otp_required_new_ip || 0;
    const decisions = skipped + challenged;
    res.json({
      counts,
      trustedLogins: skipped,
      challengedLogins: challenged,
      otpReductionPct: decisions ? +((skipped / decisions) * 100).toFixed(1) : 0,
    });
  } catch (e) {
    next(e);
  }
});

module.exports = router;