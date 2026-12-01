require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const passport = require("passport");
const rateLimit = require("express-rate-limit");

const app = express();
app.set("trust proxy", 1); // correct client IP behind Render/Vercel proxies
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN }));
app.use(express.json({ limit: "10kb" }));
app.use(passport.initialize());
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, max: 100, skip: () => process.env.NODE_ENV === "test" }));

app.use("/api/auth", require("./routes/auth"));
app.use("/api/user", require("./routes/user"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api/jobs", require("./routes/jobs"));
app.use("/api/applications", require("./routes/applications"));

app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

module.exports = app;