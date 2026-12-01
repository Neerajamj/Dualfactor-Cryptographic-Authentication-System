require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Job = require("../models/Job");
const Application = require("../models/Application");

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(42);
const pick = (a) => a[Math.floor(rand() * a.length)];
const sample = (a, n) => {
  const c = [...a], out = [];
  while (out.length < n && c.length) out.push(c.splice(Math.floor(rand() * c.length), 1)[0]);
  return out;
};

const PERSONAS = {
  frontend: { titles: ["Frontend Developer", "React Developer", "UI Engineer"], skills: ["react", "javascript", "typescript", "css", "html", "redux"] },
  backend: { titles: ["Backend Developer", "Node.js Engineer", "API Developer"], skills: ["node.js", "express", "mongodb", "sql", "rest", "docker"] },
  data: { titles: ["Data Analyst", "Machine Learning Engineer", "Data Scientist"], skills: ["python", "pandas", "sql", "machine learning", "scikit-learn", "statistics"] },
  devops: { titles: ["DevOps Engineer", "Cloud Engineer", "Site Reliability Engineer"], skills: ["docker", "kubernetes", "aws", "linux", "terraform", "ci/cd"] },
  mobile: { titles: ["Mobile Developer", "React Native Developer", "Android Developer"], skills: ["react native", "flutter", "android", "kotlin", "firebase", "javascript"] },
};
const SHARED = ["git", "agile", "communication"];
const LOCATIONS = ["Chennai", "Bengaluru", "Hyderabad", "Remote"];
const TYPES = ["full-time", "part-time", "internship", "contract"];
const COMPANIES = ["Labs", "Systems", "Works", "Soft", "Cloud"];
const STATUSES = ["applied", "applied", "shortlisted", "rejected", "hired"];

(async () => {
  await mongoose.connect(process.env.MONGO_URI);

  // remove earlier demo data
  const oldUsers = (await User.find({ username: /^demo_/ }).select("_id")).map((u) => u._id);
  const oldJobs = (await Job.find({ company: /^Demo / }).select("_id")).map((j) => j._id);
  await Application.deleteMany({ $or: [{ candidate: { $in: oldUsers } }, { job: { $in: oldJobs } }] });
  await Job.deleteMany({ _id: { $in: oldJobs } });
  await User.deleteMany({ _id: { $in: oldUsers } });

  const passwordHash = await bcrypt.hash("Demo@12345", 10);
  const recruiter = await User.create({ username: "demo_recruiter", passwordHash, role: "recruiter" });

  const jobsByPersona = {};
  for (const [name, p] of Object.entries(PERSONAS)) {
    jobsByPersona[name] = [];
    for (let i = 0; i < 8; i++) {
      const title = pick(p.titles);
      const skills = sample(p.skills, 3).concat(rand() < 0.5 ? [pick(SHARED)] : []);
      jobsByPersona[name].push(
        await Job.create({
          title, skills, company: `Demo ${pick(COMPANIES)}`, location: pick(LOCATIONS), type: pick(TYPES),
          description: `We are hiring a ${title}. You will work with ${skills.join(", ")} in a collaborative team.`,
          postedBy: recruiter._id,
        })
      );
    }
  }
  const allJobs = Object.values(jobsByPersona).flat();

  let apps = 0;
  for (const [name, p] of Object.entries(PERSONAS)) {
    for (let i = 1; i <= 12; i++) {
      const skills = sample(p.skills, 4);
      const user = await User.create({
        username: `demo_${name}_${i}`, passwordHash, role: "candidate",
        profile: { headline: pick(p.titles), skills, about: `Interested in ${skills.slice(0, 2).join(" and ")} projects.` },
      });
      const chosen = new Set();
      while (chosen.size < 4) chosen.add(pick(rand() < 0.8 ? jobsByPersona[name] : allJobs)); // 80% in own field
      for (const job of chosen) {
        await Application.create({ job: job._id, candidate: user._id, status: pick(STATUSES) });
        apps++;
      }
    }
  }
  console.log(`Seeded 1 recruiter, 60 candidates, ${allJobs.length} jobs, ${apps} applications.`);
  console.log("Demo logins: demo_frontend_1 ... demo_mobile_12 and demo_recruiter, password Demo@12345");
  console.log("(They still set up an authenticator on first login.)");
  process.exit(0);
})();