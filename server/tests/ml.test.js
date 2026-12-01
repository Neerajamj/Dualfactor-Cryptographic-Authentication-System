process.env.JWT_SECRET = "test-secret";
process.env.MFA_ENCRYPTION_KEY = "a".repeat(64);
process.env.ALLOW_IP_SIMULATION = "true";

const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mfa = require("mfa");
const app = require("../app");
const { recommendHybrid } = require("../utils/ml");

const J = (id, title, skills, description = "") => ({
  _id: id, title, skills, description, location: "Chennai", type: "full-time", status: "open", createdAt: new Date(),
});
const jobs = [
  J("1", "React Developer", ["react", "javascript"], "Build web UIs"),
  J("2", "Data Scientist", ["python", "machine learning"], "Train models"),
  J("3", "Frontend Engineer", ["react", "css"], "Component libraries"),
];
const run = (o) =>
  recommendHybrid({ allJobs: jobs, candidates: jobs, applications: [], userId: "u1", profile: {}, ...o });
const app1 = (candidate, job) => ({ candidate, job, status: "applied" });
const cfData = [app1("u1", "1"), app1("u2", "1"), app1("u2", "2"), app1("u3", "1"), app1("u3", "2")];

describe("ML recommender (TF-IDF, Rocchio, collaborative filtering)", () => {
  test("cold start returns latest jobs without scores", () => {
    const r = run({});
    expect(r.personalised).toBe(false);
    expect(r.results[0].score).toBeNull();
  });

  test("content-based: a React profile ranks frontend jobs, not data jobs", () => {
    const r = run({ profile: { headline: "Frontend developer", skills: ["react", "javascript"] } });
    const ids = r.results.map((x) => x.job._id);
    expect(r.personalised).toBe(true);
    expect(ids).toContain("1");
    expect(ids).not.toContain("2");
    expect(r.results[0].breakdown.content).toBeGreaterThan(0);
    expect(r.results[0].matchingTerms).toContain("react");
  });

  test("Rocchio feedback: applying to a React job pulls similar jobs up (no profile needed)", () => {
    const r = run({ candidates: [jobs[1], jobs[2]], applications: [app1("u1", "1")] });
    expect(r.personalised).toBe(true);
    expect(r.results.map((x) => x.job._id)).toEqual(["3"]);
    expect(r.results[0].reasons).toContain("Similar to jobs you applied to");
  });

  test("collaborative filtering: co-applicants' behaviour surfaces job 2", () => {
    const r = run({ candidates: [jobs[1], jobs[2]], applications: cfData });
    expect(r.results[0].job._id).toBe("2");
    expect(r.results[0].reasons).toContain("Candidates who applied to your jobs also applied here");
  });

  test("components can be switched off for comparison", () => {
    const noCf = run({ candidates: [jobs[1], jobs[2]], applications: cfData, collaborative: false });
    expect(noCf.results.map((x) => x.job._id)).toEqual(["3"]);
    const none = run({ applications: [app1("u1", "1")], feedback: false, collaborative: false });
    expect(none.personalised).toBe(false);
  });
});

let mongod;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

const PASSWORD = "Str0ng-pass!";
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const ip = (v) => ({ "x-simulated-ip": v });

async function enableMfa(username, role) {
  await request(app).post("/api/auth/register").send({ username, password: PASSWORD, role });
  const { body } = await request(app).post("/api/auth/login").set(ip("10.0.0.1")).send({ username, password: PASSWORD });
  const setup = await request(app).post("/api/auth/mfa/setup").set(bearer(body.preAuthToken));
  const verify = await request(app)
    .post("/api/auth/mfa/verify").set(bearer(body.preAuthToken)).set(ip("10.0.0.1"))
    .send({ otp: mfa.totpNow(setup.body.manualKey) });
  return { token: verify.body.accessToken };
}

describe("recommendation API", () => {
  test("profile -> ranked recommendations; applied and unrelated jobs are excluded", async () => {
    const rita = await enableMfa("rita", "recruiter");
    const cam = await enableMfa("cam", "candidate");
    const post = (b) => request(app).post("/api/jobs").set(bearer(rita.token)).send(b);
    const a = await post({ title: "React Developer", company: "A", location: "Chennai", description: "UI work", skills: "react, node" });
    const b = await post({ title: "Data Engineer", company: "B", location: "Pune", description: "Pipelines", skills: "python, spark" });

    let rec = await request(app).get("/api/jobs/recommended").set(bearer(cam.token));
    expect(rec.body.personalised).toBe(false);
    expect(rec.body.results).toHaveLength(2);

    const put = await request(app).put("/api/user/profile").set(bearer(cam.token))
      .send({ headline: "React developer", skills: "React, Node.js", about: "I build web interfaces" });
    expect(put.status).toBe(200);
    expect(put.body.skills).toEqual(["react", "node.js"]);

    rec = await request(app).get("/api/jobs/recommended").set(bearer(cam.token));
    expect(rec.body.model).toBe("hybrid-ml");
    expect(rec.body.personalised).toBe(true);
    expect(rec.body.results[0].job._id).toBe(a.body._id);
    expect(rec.body.results[0].matchedSkills).toEqual(expect.arrayContaining(["react", "node.js"]));
    expect(rec.body.results.find((r) => r.job._id === b.body._id)).toBeUndefined();

    const content = await request(app).get("/api/jobs/recommended?mode=content").set(bearer(cam.token));
    expect(content.body.model).toBe("tfidf");

    await request(app).post(`/api/jobs/${a.body._id}/apply`).set(bearer(cam.token)).send({});
    rec = await request(app).get("/api/jobs/recommended").set(bearer(cam.token));
    expect(rec.body.results.find((r) => r.job._id === a.body._id)).toBeUndefined();
  });

  test("recruiters can't use candidate recommendations; applicants are ranked by ML match", async () => {
    const rex = await enableMfa("rex", "recruiter");
    const c1 = await enableMfa("strongc", "candidate");
    const c2 = await enableMfa("weakc", "candidate");

    expect((await request(app).get("/api/jobs/recommended").set(bearer(rex.token))).status).toBe(403);

    const job = await request(app).post("/api/jobs").set(bearer(rex.token))
      .send({ title: "Full Stack Developer", company: "X", location: "Remote", description: "MERN", skills: "react, node" });
    const id = job.body._id;

    await request(app).put("/api/user/profile").set(bearer(c1.token)).send({ headline: "Full stack developer", skills: "react, node.js" });
    await request(app).put("/api/user/profile").set(bearer(c2.token)).send({ headline: "Accountant", skills: "excel" });
    await request(app).post(`/api/jobs/${id}/apply`).set(bearer(c2.token)).send({});
    await request(app).post(`/api/jobs/${id}/apply`).set(bearer(c1.token)).send({});

    const list = await request(app).get(`/api/jobs/${id}/applications?sort=match`).set(bearer(rex.token));
    expect(list.body[0].candidate.username).toBe("strongc");
    expect(list.body[0].match.score).toBeGreaterThan(list.body[1].match.score);
  });
});