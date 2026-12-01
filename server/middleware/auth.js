const jwt = require("jsonwebtoken");
const passport = require("passport");
const { Strategy: JwtStrategy, ExtractJwt } = require("passport-jwt");
const User = require("../models/User");

// Passport.js: full access tokens only
passport.use(
  new JwtStrategy(
    {
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKeyProvider: (req, rawJwt, done) => done(null, process.env.JWT_SECRET),
      algorithms: ["HS256"],
    },
    async (payload, done) => {
      try {
        if (payload.purpose !== "access") return done(null, false);
        const user = await User.findById(payload.sub);
        return done(null, user || false);
      } catch (e) {
        return done(e, false);
      }
    }
  )
);

const requireAccess = (req, res, next) =>
  passport.authenticate("jwt", { session: false }, (err, user) => {
    if (err) return next(err);
    if (!user) return res.status(401).json({ error: "Invalid or expired token" });
    req.user = user;
    next();
  })(req, res, next);

// Short-lived token issued after the password step, valid only for the MFA endpoints
async function requirePreAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: "Missing token" });

    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (payload.purpose !== "pre-auth") return res.status(401).json({ error: "Wrong token type" });

    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: "User not found" });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

module.exports = { requireAccess, requirePreAuth };