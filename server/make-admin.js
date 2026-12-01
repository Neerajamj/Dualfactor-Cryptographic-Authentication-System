require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/User");

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const r = await User.updateOne({ username: (process.argv[2] || "").toLowerCase() }, { role: "admin" });
  console.log(r.matchedCount ? "Promoted to admin." : "User not found.");
  process.exit(0);
})();