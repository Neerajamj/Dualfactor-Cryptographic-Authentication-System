const STOP = new Set(["a", "an", "the", "and", "or", "of", "for", "to", "in", "at", "with", "we", "are", "is", "you", "our", "i", "my", "me", "am", "on", "by", "be", "it", "as"]);
const ALIAS = {
  nodejs: "node.js", node: "node.js", "react.js": "react", reactjs: "react", js: "javascript",
  ts: "typescript", mongo: "mongodb", postgres: "postgresql", k8s: "kubernetes",
};

const BLEND = { content: 0.7, collab: 0.3 };
const FEEDBACK = { applied: 1, shortlisted: 1.5, hired: 2, rejected: 0.25 }; // interest strength per outcome
const ROCCHIO_BETA = 0.6;      // pull of "jobs I applied to" on the query
const CONTENT_SCALE = 0.6;     // a cosine of 0.6 counts as a perfect text match
const MIN_CONTENT = 0.08;      // below this a job is not considered related
const SIMILAR_TO_APPLIED = 0.12;

const norm = (s) => String(s ?? "").toLowerCase().trim();
const canon = (s) => ALIAS[s] || s;
const clamp = (n) => Math.max(0, Math.min(1, n));
const feedbackWeight = (a) => FEEDBACK[a.status] ?? 1;
const repeat = (s, n) => Array(n).fill(s).join(" ");

const tokens = (text) =>
  norm(text)
    .split(/[^a-z0-9+#.]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t && !STOP.has(t))
    .map(canon);
const skillSet = (arr) => [...new Set((arr || []).map((s) => canon(norm(s))).filter(Boolean))];

// Title and skills are repeated so they weigh more than free-text words
const jobText = (j) => [repeat(j.title || "", 2), repeat((j.skills || []).join(" "), 2), j.description || ""].join(" ");
const profileText = (p = {}) => [repeat(p.headline || "", 2), repeat((p.skills || []).join(" "), 3), p.about || ""].join(" ");

function skillOverlap(profileSkills, jobSkills) {
  const mine = new Set(skillSet(profileSkills));
  const required = skillSet(jobSkills);
  return {
    matched: required.filter((s) => mine.has(s)),
    missing: required.filter((s) => !mine.has(s)).slice(0, 5),
    total: required.length,
    hasSkills: mine.size > 0,
  };
}

// ---- TF-IDF -----------------------------------------------------------------
function fitIdf(docs) {
  const df = new Map();
  for (const d of docs) for (const t of new Set(tokens(d))) df.set(t, (df.get(t) || 0) + 1);
  const N = docs.length;
  const idf = new Map();
  for (const [t, c] of df) idf.set(t, Math.log((1 + N) / (1 + c)) + 1); // smoothed idf
  return idf;
}

function vectorize(text, idf) {
  const tf = new Map();
  for (const t of tokens(text)) if (idf.has(t)) tf.set(t, (tf.get(t) || 0) + 1); // unseen terms are dropped
  const vec = new Map();
  let n = 0;
  for (const [t, c] of tf) {
    const w = (1 + Math.log(c)) * idf.get(t); // sublinear tf
    vec.set(t, w);
    n += w * w;
  }
  n = Math.sqrt(n) || 1;
  for (const [t, w] of vec) vec.set(t, w / n); // L2 normalise
  return vec;
}

function dot(a, b) {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let s = 0;
  for (const [t, w] of small) {
    const x = large.get(t);
    if (x) s += w * x;
  }
  return s;
}
const cosine = (a, b) => {
  const d = Math.sqrt(dot(a, a)) * Math.sqrt(dot(b, b));
  return d ? dot(a, b) / d : 0;
};
const addScaled = (target, vec, k) => {
  for (const [t, w] of vec) target.set(t, (target.get(t) || 0) + w * k);
};

// ---- Model ------------------------------------------------------------------
function buildModel(allJobs, applications) {
  const idf = fitIdf(allJobs.map(jobText));
  const jobVecs = new Map(allJobs.map((j) => [String(j._id), vectorize(jobText(j), idf)]));

  const applicantsOf = new Map(); // job -> set of candidates
  for (const a of applications) {
    const k = String(a.job);
    if (!applicantsOf.has(k)) applicantsOf.set(k, new Set());
    applicantsOf.get(k).add(String(a.candidate));
  }
  // item-item similarity: shared applicants / sqrt(sizeA * sizeB)
  const coSim = (i, j) => {
    const A = applicantsOf.get(i);
    const B = applicantsOf.get(j);
    if (!A || !B) return 0;
    let inter = 0;
    for (const u of A) if (B.has(u)) inter++;
    return inter / Math.sqrt(A.size * B.size);
  };
  return { idf, jobVecs, coSim };
}

// ---- Recommendations for a candidate ------------------------------------------
// feedback / collaborative can be switched off to compare each ML component.
function recommendHybrid({
  allJobs, candidates, applications, userId, profile = {}, limit = 10, model,
  feedback = true, collaborative = true,
}) {
  const m = model || buildModel(allJobs, applications);
  const uid = String(userId);
  const mine = applications.filter((a) => String(a.candidate) === uid);
  const hasProfile = tokens(profileText(profile)).length > 0;
  const personalised = hasProfile || (mine.length > 0 && (feedback || collaborative));

  if (!personalised) {
    return {
      personalised: false,
      results: candidates.slice(0, limit).map((job) => ({
        job, score: null, matchedSkills: [], missingSkills: [], reasons: ["Latest opening"], matchingTerms: [], breakdown: null,
      })),
    };
  }

  // Query = profile vector + Rocchio feedback from jobs the candidate applied to
  const query = new Map();
  addScaled(query, vectorize(profileText(profile), m.idf), 1);
  const centroid = new Map();
  let wsum = 0;
  if (feedback) {
    for (const a of mine) {
      const v = m.jobVecs.get(String(a.job));
      if (!v) continue;
      addScaled(centroid, v, feedbackWeight(a));
      wsum += feedbackWeight(a);
    }
    if (wsum) {
      for (const [t, w] of centroid) centroid.set(t, w / wsum);
      addScaled(query, centroid, ROCCHIO_BETA);
    }
  }

  // Item-based collaborative filtering
  const cf = new Map();
  let cfMax = 0;
  if (collaborative && mine.length) {
    const total = mine.reduce((s, a) => s + feedbackWeight(a), 0);
    for (const job of candidates) {
      let s = 0;
      for (const a of mine) s += feedbackWeight(a) * m.coSim(String(a.job), String(job._id));
      s /= total;
      cf.set(String(job._id), s);
      cfMax = Math.max(cfMax, s);
    }
  }
  const cfActive = cfMax > 0;

  const scored = [];
  for (const job of candidates) {
    const id = String(job._id);
    const jv = m.jobVecs.get(id) || vectorize(jobText(job), m.idf);
    const content = cosine(query, jv);
    const cfVal = cfActive ? (cf.get(id) || 0) / cfMax : 0;
    if (content < MIN_CONTENT && cfVal <= 0) continue; // unrelated job

    const contentScaled = clamp(content / CONTENT_SCALE);
    const blended = cfActive ? BLEND.content * contentScaled + BLEND.collab * cfVal : contentScaled;
    const overlap = skillOverlap(profile.skills, job.skills);

    const matchingTerms = [...jv]
      .filter(([t]) => query.has(t))
      .map(([t, w]) => [t, w * query.get(t)])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map((x) => x[0]);

    const reasons = [];
    if (centroid.size && cosine(centroid, jv) > SIMILAR_TO_APPLIED) reasons.push("Similar to jobs you applied to");
    if (cfVal > 0) reasons.push("Candidates who applied to your jobs also applied here");
    if (overlap.hasSkills && overlap.matched.length) reasons.push(`Matches ${overlap.matched.length} of ${overlap.total} required skills`);

    scored.push({
      job,
      score: Math.round(blended * 100),
      matchedSkills: overlap.hasSkills ? overlap.matched : [],
      missingSkills: overlap.hasSkills ? overlap.missing : [],
      reasons,
      matchingTerms,
      breakdown: { content: Math.round(contentScaled * 100), collaborative: cfActive ? Math.round(cfVal * 100) : null },
    });
  }

  scored.sort((a, b) => b.score - a.score || new Date(b.job.createdAt) - new Date(a.job.createdAt));
  return { personalised: true, results: scored.slice(0, limit) };
}

// ---- Recruiter side: rank applicants for one job by TF-IDF similarity -----------
function scoreApplicants(model, job, people) {
  const jv = model.jobVecs.get(String(job._id)) || vectorize(jobText(job), model.idf);
  return people.map(({ id, profile = {} }) => {
    const text = profileText(profile);
    const hasProfile = tokens(text).length > 0;
    const sim = hasProfile ? cosine(vectorize(text, model.idf), jv) : 0;
    return {
      id,
      score: hasProfile ? Math.round(clamp(sim / CONTENT_SCALE) * 100) : null,
      matchedSkills: skillOverlap(profile.skills, job.skills).matched,
    };
  });
}

module.exports = { buildModel, recommendHybrid, scoreApplicants };