const express = require("express");
const mongoose = require("mongoose");
const Application = require("../models/Application");
const { requireAccess } = require("../middleware/auth");
const requireRole = require("../middleware/role");

const router = express.Router();
const STATUSES = ["applied", "shortlisted", "rejected", "hired"];

// GET /api/applications/mine (candidate)
router.get("/mine", requireAccess, requireRole("candidate"), async (req, res, next) => {
  try {
    res.json(
      await Application.find({ candidate: req.user._id })
        .populate("job", "title company location status")
        .sort({ createdAt: -1 })
    );
  } catch (e) {
    next(e);
  }
});

// PATCH /api/applications/:id/status (recruiter who owns the job)
router.patch("/:id/status", requireAccess, requireRole("recruiter"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Not found" });
    if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: "Invalid status" });

    const app = await Application.findById(req.params.id).populate("job", "postedBy");
    if (!app) return res.status(404).json({ error: "Not found" });
    if (String(app.job.postedBy) !== String(req.user._id)) return res.status(403).json({ error: "Forbidden" });

    app.status = req.body.status;
    await app.save();
    res.json({ _id: app._id, status: app.status });
  } catch (e) {
    next(e);
  }
});

module.exports = router;