const mongoose = require("mongoose");

const jobSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    company: { type: String, required: true, trim: true, maxlength: 120 },
    location: { type: String, required: true, trim: true, maxlength: 120 },
    type: { type: String, enum: ["full-time", "part-time", "internship", "contract"], default: "full-time" },
    salary: { type: String, trim: true, maxlength: 60, default: "" },
    description: { type: String, required: true, maxlength: 5000 },
    skills: { type: [String], default: [] },
    status: { type: String, enum: ["open", "closed"], default: "open" },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Job", jobSchema);