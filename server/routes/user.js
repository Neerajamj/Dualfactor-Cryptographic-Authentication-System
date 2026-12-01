const express = require("express");
const { requireAccess } = require("../middleware/auth");
const requireRole = require("../middleware/role");

const router = express.Router();

router.get("/me", requireAccess, (req, res) => {
  const u = req.user;
  res.json({ username: u.username, role: u.role, mfaEnabled: u.mfaEnabled, createdAt: u.createdAt });
});

// Candidate profile: the text the recommender learns from
router.get("/profile", requireAccess, requireRole("candidate"), (req, res) => {
  res.json(req.user.toObject().profile || {});
});

router.put("/profile", requireAccess, requireRole("candidate"), async (req, res, next) => {
  try {
    const b = req.body || {};
    const skills = (Array.isArray(b.skills) ? b.skills : String(b.skills || "").split(","))
      .map((s) => String(s).trim().toLowerCase())
      .filter((s) => s && s.length <= 40);

    req.user.profile = {
      headline: String(b.headline || "").trim().slice(0, 120),
      skills: [...new Set(skills)].slice(0, 30),
      about: String(b.about || "").trim().slice(0, 1000),
    };
    await req.user.save();
    res.json(req.user.toObject().profile);
  } catch (e) {
    next(e);
  }
});

module.exports = router;