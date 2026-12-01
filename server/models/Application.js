const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
    candidate: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    coverLetter: { type: String, maxlength: 3000, default: "" },
    resumeUrl: { type: String, maxlength: 500, default: "" },
    status: { type: String, enum: ["applied", "shortlisted", "rejected", "hired"], default: "applied" },
  },
  { timestamps: true }
);
schema.index({ job: 1, candidate: 1 }, { unique: true }); // one application per job

module.exports = mongoose.model("Application", schema);