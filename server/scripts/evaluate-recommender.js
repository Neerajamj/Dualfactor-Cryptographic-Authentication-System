require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/User");
const Job = require("../models/Job");
const Application = require("../models/Application");
const { recommendHybrid } = require("../utils/ml");

const rankOf = (ids, target) => {
  const i = ids.indexOf(target);
  return i === -1 ? Infinity : i + 1;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const [users, jobs, apps] = await Promise.all([
    User.find({ role: "candidate" }).lean(),
    Job.find().lean(),
    Application.find().select("candidate job status createdAt").sort({ createdAt: 1 }).lean(),
  ]);
  const profiles = new Map(users.map((u) => [String(u._id), u.profile || {}]));
  const byUser = new Map();
  for (const a of apps) {
    const k = String(a.candidate);
    if (!byUser.has(k)) byUser.set(k, []);
    byUser.get(k).push(a);
  }

  const names = ["Popularity (baseline)", "TF-IDF only", "ML hybrid (TF-IDF + Rocchio + CF)"];
  const stats = Object.fromEntries(names.map((n) => [n, { hit5: 0, hit10: 0, mrr: 0 }]));
  let evaluated = 0;

  for (const [uid, list] of byUser) {
    if (list.length < 2) continue;
    const held = list[list.length - 1];                       // hidden "future" application
    const train = apps.filter((a) => a !== held);             // the model never sees it
    const seen = new Set(list.slice(0, -1).map((a) => String(a.job)));
    const candidates = jobs.filter((j) => j.status === "open" && !seen.has(String(j._id)));
    const target = String(held.job);
    if (!candidates.some((j) => String(j._id) === target)) continue;

    const profile = profiles.get(uid) || {};
    const counts = new Map();
    for (const a of train) counts.set(String(a.job), (counts.get(String(a.job)) || 0) + 1);
    const base = { allJobs: jobs, candidates, applications: train, userId: uid, profile, limit: candidates.length };

    const rankings = {
      "Popularity (baseline)": [...candidates]
        .sort((a, b) => (counts.get(String(b._id)) || 0) - (counts.get(String(a._id)) || 0))
        .map((j) => String(j._id)),
      "TF-IDF only": recommendHybrid({ ...base, feedback: false, collaborative: false }).results.map((r) => String(r.job._id)),
      "ML hybrid (TF-IDF + Rocchio + CF)": recommendHybrid(base).results.map((r) => String(r.job._id)),
    };

    for (const n of names) {
      const rank = rankOf(rankings[n], target);
      stats[n].hit5 += rank <= 5 ? 1 : 0;
      stats[n].hit10 += rank <= 10 ? 1 : 0;
      stats[n].mrr += rank === Infinity ? 0 : 1 / rank;
    }
    evaluated++;
  }

  if (!evaluated) { console.log("Not enough data. Run: node scripts\\seed-demo.js"); process.exit(0); }
  const table = {};
  for (const n of names) {
    const s = stats[n];
    table[n] = { "Hit@5": (s.hit5 / evaluated).toFixed(3), "Hit@10": (s.hit10 / evaluated).toFixed(3), MRR: (s.mrr / evaluated).toFixed(3) };
  }
  console.log(`\nLeave-one-out evaluation: ${evaluated} candidates, ${jobs.length} jobs`);
  console.table(table);
  console.log("Note: synthetic demo data. It validates the pipeline, not real-world accuracy.");
  process.exit(0);
})();