process.env.JWT_SECRET = "test-secret";
process.env.MFA_ENCRYPTION_KEY = "a".repeat(64);
process.env.ALLOW_IP_SIMULATION = "true";

const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mfa = require("mfa");
const app = require("../app");
const User = require("../models/User");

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
const register = (u, role, p = PASSWORD) => request(app).post("/api/auth/register").send({ username: u, password: p, role });
const login = (u, address, p = PASSWORD) => request(app).post("/api/auth/login").set(ip(address)).send({ username: u, password: p });
const verifyOtp = (preAuth, address, otp) =>
  request(app).post("/api/auth/mfa/verify").set(bearer(preAuth)).set(ip(address)).send({ otp });

async function enableMfa(username, role = "candidate", address = "10.0.0.1") {
  await register(username, role);
  const { body } = await login(username, address);
  const setup = await request(app).post("/api/auth/mfa/setup").set(bearer(body.preAuthToken));
  const otp = mfa.totpNow(setup.body.manualKey);
  const verify = await verifyOtp(body.preAuthToken, address, otp);
  return { otp, verify, token: verify.body.accessToken, secret: setup.body.manualKey };
}

describe("registration & password step", () => {
  test("validates input, rejects duplicates and self-assigned admin", async () => {
    expect((await register("alice", "candidate", "short")).status).toBe(400);
    expect((await register("alice", "admin")).status).toBe(400);
    expect((await register("alice", "candidate")).status).toBe(201);
    expect((await register("alice", "candidate")).status).toBe(409);
  });

  test("wrong password and unknown user both give 401", async () => {
    await register("bob", "candidate");
    expect((await login("bob", "10.0.0.1", "wrong-password")).status).toBe(401);
    expect((await login("nobody", "10.0.0.1")).status).toBe(401);
  });
});

describe("adaptive MFA (IP risk rule)", () => {
  test("trusted IP skips OTP, new IP requires OTP, then becomes trusted", async () => {
    const { secret } = await enableMfa("carol", "candidate", "10.0.0.1");

    const trusted = await login("carol", "10.0.0.1");
    expect(trusted.body.mfaRequired).toBe(false);
    expect(trusted.body.accessToken).toBeDefined();

    const other = await login("carol", "10.0.0.9");
    expect(other.body.mfaRequired).toBe(true);
    expect(other.body.accessToken).toBeUndefined();

    await User.updateOne({ username: "carol" }, { lastTotpStep: 0 }); // allow a fresh code in the same 30s step
    const ok = await verifyOtp(other.body.preAuthToken, "10.0.0.9", mfa.totpNow(secret));
    expect(ok.status).toBe(200);
    expect((await login("carol", "10.0.0.9")).body.mfaRequired).toBe(false);
  });

  test("TOTP secret is encrypted at rest", async () => {
    const { secret } = await enableMfa("dave");
    const user = await User.findOne({ username: "dave" });
    expect(user.mfaSecretEnc).not.toContain(secret);
    expect(mfa.decrypt(user.mfaSecretEnc)).toBe(secret);
  });

  test("pre-auth token cannot access protected routes", async () => {
    await register("eve", "candidate");
    const { body } = await login("eve", "10.0.0.1");
    expect((await request(app).get("/api/user/me").set(bearer(body.preAuthToken))).status).toBe(401);
  });

  test("an already-used code is rejected (replay protection)", async () => {
    const { otp } = await enableMfa("erin", "candidate", "10.0.0.1");
    const { body } = await login("erin", "10.0.0.2"); // new IP -> OTP required
    const replay = await verifyOtp(body.preAuthToken, "10.0.0.2", otp);
    expect(replay.status).toBe(401);
    expect(replay.body.error).toBe("Code already used");
  });
});

describe("recovery codes", () => {
  test("a recovery code works exactly once", async () => {
    const { verify } = await enableMfa("frank", "candidate", "10.0.0.1");
    const code = verify.body.recoveryCodes[0];

    const first = await login("frank", "10.0.0.2");
    const use1 = await request(app).post("/api/auth/mfa/recovery").set(bearer(first.body.preAuthToken)).set(ip("10.0.0.2")).send({ code });
    expect(use1.status).toBe(200);
    expect(use1.body.recoveryCodesLeft).toBe(7);

    const second = await login("frank", "10.0.0.3");
    const use2 = await request(app).post("/api/auth/mfa/recovery").set(bearer(second.body.preAuthToken)).set(ip("10.0.0.3")).send({ code });
    expect(use2.status).toBe(401);
  });
});

describe("brute-force lockout", () => {
  test("locks after 5 failed logins", async () => {
    await register("heidi", "candidate");
    for (let i = 0; i < 5; i++) expect((await login("heidi", "10.0.0.1", "bad-password")).status).toBe(401);
    expect((await login("heidi", "10.0.0.1")).status).toBe(423);
  });
});

describe("job portal flow", () => {
  test("recruiter posts, candidate applies once, recruiter manages applicants", async () => {
    const rita = await enableMfa("rita", "recruiter");
    const cam = await enableMfa("cam", "candidate");
    const ravi = await enableMfa("ravi", "recruiter");

    // candidates cannot post jobs
    expect((await request(app).post("/api/jobs").set(bearer(cam.token)).send({ title: "x", company: "y", location: "z", description: "d" })).status).toBe(403);

    const job = await request(app).post("/api/jobs").set(bearer(rita.token)).send({
      title: "React Developer", company: "Acme", location: "Chennai", type: "full-time",
      description: "Build UIs", skills: "react, node",
    });
    expect(job.status).toBe(201);
    const id = job.body._id;

    // public search finds it
    const search = await request(app).get("/api/jobs?q=react");
    expect(search.body.total).toBe(1);

    // apply once only; recruiters cannot apply
    const apply = await request(app).post(`/api/jobs/${id}/apply`).set(bearer(cam.token)).send({ coverLetter: "Hi" });
    expect(apply.status).toBe(201);
    expect((await request(app).post(`/api/jobs/${id}/apply`).set(bearer(cam.token)).send({})).status).toBe(409);
    expect((await request(app).post(`/api/jobs/${id}/apply`).set(bearer(rita.token)).send({})).status).toBe(403);

    // only the owner sees applicants
    const list = await request(app).get(`/api/jobs/${id}/applications`).set(bearer(rita.token));
    expect(list.body).toHaveLength(1);
    expect((await request(app).get(`/api/jobs/${id}/applications`).set(bearer(ravi.token))).status).toBe(403);

    // status update: owner only
    const appId = apply.body._id;
    expect((await request(app).patch(`/api/applications/${appId}/status`).set(bearer(ravi.token)).send({ status: "hired" })).status).toBe(403);
    const upd = await request(app).patch(`/api/applications/${appId}/status`).set(bearer(rita.token)).send({ status: "shortlisted" });
    expect(upd.body.status).toBe("shortlisted");

    const mine = await request(app).get("/api/applications/mine").set(bearer(cam.token));
    expect(mine.body[0].status).toBe("shortlisted");
  });
});

describe("admin & metrics", () => {
  test("admin routes: 403 for others, metrics available to admin", async () => {
    const { token } = await enableMfa("grace");
    expect((await request(app).get("/api/admin/metrics").set(bearer(token))).status).toBe(403);

    await User.updateOne({ username: "grace" }, { role: "admin" });
    const users = await request(app).get("/api/admin/users").set(bearer(token));
    expect(users.status).toBe(200);
    expect(users.body[0].passwordHash).toBeUndefined();

    const metrics = await request(app).get("/api/admin/metrics").set(bearer(token));
    expect(metrics.status).toBe(200);
    expect(typeof metrics.body.otpReductionPct).toBe("number");
  });
});