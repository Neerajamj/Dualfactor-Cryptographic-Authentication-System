require("dotenv").config();
const mongoose = require("mongoose");

for (const k of ["MONGO_URI", "JWT_SECRET", "MFA_ENCRYPTION_KEY"]) {
  if (!process.env[k]) throw new Error(`Missing env var: ${k}`);
}

const app = require("./app");

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    const port = process.env.PORT || 5000;
    app.listen(port, () => console.log(`API running on http://localhost:${port}`));
  })
  .catch((e) => {
    console.error("Mongo connection failed:", e.message);
    process.exit(1);
  });