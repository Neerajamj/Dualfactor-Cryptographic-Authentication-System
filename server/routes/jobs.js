const express = require("express");
const mongoose = require("mongoose");
const Job = require("../models/Job");
const Application = require("../models/Application");
const { requireAccess } = require("../middleware/auth");
const requireRole = require("../middleware/role");
const { buildModel, recommendHybrid, scoreApplicants } = require("../utils/ml");

const router = express.Router();
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fail = (e, res, next) =>
  e.name === "ValidationError" ? res.status(400).json({ error: Object.values(e.errors)[0].message }) : next(e);
const toSkills = (s) => (Array.isArray(s) ? s : String(s || "").split(",")).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
const fields = (b) => ({
  title: b.title, company: b.company, location: b.location, type: b.type,
  salary: b.salary, description: b.description, skills: toSkills(b.skills),
});

router.param("id", (req, res, next, id) =>
  mongoose.isValidObjectId(id) ? next() : res.status(404).json({ error: "Not found" })
);

// GET /api/jobs?q=&location=&type=&page=  (public)
router.get("/", async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(20, parseInt(req.query.limit) || 10);
    const filter = { status: "open" };
    if (req.query.q) {
      const r = new RegExp(esc(req.query.q), "i");
      filter.$or = [{ title: r }, { company: r }, { skills: r }];
    }
    if (req.query.location) filter.location = new RegExp(esc(req.query.location), "i");
    if (req.query.type) filter.type = String(req.query.type);

    const [jobs, total] = await Promise.all([
      Job.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Job.countDocuments(filter),
    ]);
    res.json({ jobs, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (e) {
    next(e);
  }
});

// GET /api/jobs/mine (recruiter)
router.get("/mine", requireAccess, requireRole("recruiter"), async (req, res, next) => {
  try {
    const jobs = await Job.find({ postedBy: req.user._id }).sort({ createdAt: -1 }).lean();
    const counts = await Application.aggregate([
      { $match: { job: { $in: jobs.map((j) => j._id) } } },
      { $group: { _id: "$job", n: { $sum: 1 } } },
    ]);
    const map = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
    res.json(jobs.map((j) => ({ ...j, applicants: map[String(j._id)] || 0 })));
  } catch (e) {
    next(e);
  }
});

// GET /api/jobs/recommended?mode=hybrid|content (candidate)
router.get("/recommended", requireAccess, requireRole("candidate"), async (req, res, next) => {
  try {
    const mode = req.query.mode === "content" ? "content" : "hybrid";
    const limit = Math.min(20, parseInt(req.query.limit) || 10);
    const profile = req.user.toObject().profile || {};

    const [allJobs, applications] = await Promise.all([
      Job.find().sort({ createdAt: -1 }).limit(2000).lean(),
      Application.find().select("candidate job status").limit(20000).lean(),
    ]);
    const uid = String(req.user._id);
    const applied = new Set(applications.filter((a) => String(a.candidate) === uid).map((a) => String(a.job)));
    const candidates = allJobs.filter((j) => j.status === "open" && !applied.has(String(j._id)));

    const out = recommendHybrid({
      allJobs, candidates, applications, userId: uid, profile, limit,
      feedback: mode === "hybrid", collaborative: mode === "hybrid",
    });
    res.json({ model: mode === "hybrid" ? "hybrid-ml" : "tfidf", ...out });
  } catch (e) {
    next(e);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    job ? res.json(job) : res.status(404).json({ error: "Not found" });
  } catch (e) {
    next(e);
  }
});

// POST /api/jobs (recruiter)
router.post("/", requireAccess, requireRole("recruiter"), async (req, res, next) => {
  try {
    res.status(201).json(await Job.create({ ...fields(req.body), postedBy: req.user._id }));
  } catch (e) {
    fail(e, res, next);
  }
});

// PUT /api/jobs/:id (owner)
router.put("/:id", requireAccess, requireRole("recruiter"), async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, postedBy: req.user._id });
    if (!job) return res.status(404).json({ error: "Not found" });
    Object.assign(job, fields(req.body));
    if (["open", "closed"].includes(req.body.status)) job.status = req.body.status;
    res.json(await job.save());
  } catch (e) {
    fail(e, res, next);
  }
});

// DELETE /api/jobs/:id (owner or admin)
router.delete("/:id", requireAccess, requireRole("recruiter", "admin"), async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? { _id: req.params.id } : { _id: req.params.id, postedBy: req.user._id };
    const job = await Job.findOneAndDelete(filter);
    if (!job) return res.status(404).json({ error: "Not found" });
    await Application.deleteMany({ job: job._id });
    res.json({ message: "Deleted" });
  } catch (e) {
    next(e);
  }
});

// POST /api/jobs/:id/apply (candidate)
router.post("/:id/apply", requireAccess, requireRole("candidate"), async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job || job.status !== "open") return res.status(404).json({ error: "Job not available" });

    const resumeUrl = String(req.body.resumeUrl || "").trim();
    if (resumeUrl && !/^https?:\/\//i.test(resumeUrl)) return res.status(400).json({ error: "Resume link must start with http:// or https://" });

    const application = await Application.create({
      job: job._id,
      candidate: req.user._id,
      coverLetter: String(req.body.coverLetter || "").slice(0, 3000),
      resumeUrl,
    });
    res.status(201).json(application);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: "You already applied to this job" });
    fail(e, res, next);
  }
});

// GET /api/jobs/:id/applications?sort=match (recruiter who owns the job), ranked by ML similarity
router.get("/:id/applications", requireAccess, requireRole("recruiter"), async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ error: "Not found" });
    if (String(job.postedBy) !== String(req.user._id)) return res.status(403).json({ error: "Forbidden" });

    const apps = await Application.find({ job: job._id }).populate("candidate", "username profile").sort({ createdAt: -1 }).lean();
    const allJobs = await Job.find().limit(2000).lean();
    const model = buildModel(allJobs, []);
    const scores = new Map(
      scoreApplicants(model, job.toObject(), apps.map((a) => ({ id: String(a._id), profile: a.candidate?.profile || {} })))
        .map((s) => [s.id, s])
    );

    const out = apps.map((a) => {
      const profile = a.candidate?.profile || {};
      const s = scores.get(String(a._id));
      return {
        _id: a._id, status: a.status, coverLetter: a.coverLetter, resumeUrl: a.resumeUrl, createdAt: a.createdAt,
        candidate: { username: a.candidate?.username, headline: profile.headline || "", skills: profile.skills || [] },
        match: { score: s.score, matchedSkills: s.matchedSkills },
      };
    });
    if (req.query.sort === "match") out.sort((x, y) => (y.match.score ?? -1) - (x.match.score ?? -1));
    res.json(out);
  } catch (e) {
    next(e);
  }
});

module.exports = router;