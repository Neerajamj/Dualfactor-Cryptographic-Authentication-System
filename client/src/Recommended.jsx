import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { input, btnSm, btnGhost, card, Msg } from "./ui";

export default function Recommended() {
  const [mode, setMode] = useState("hybrid");
  const [data, setData] = useState(null);
  const [applyId, setApplyId] = useState(null);
  const [form, setForm] = useState({ coverLetter: "", resumeUrl: "" });
  const [msg, setMsg] = useState({ error: "", info: "" });

  const load = () =>
    api(`/jobs/recommended?mode=${mode}`).then(setData).catch((e) => setMsg({ error: e.message, info: "" }));
  useEffect(() => { load(); }, [mode]); // eslint-disable-line

  const apply = async (id) => {
    try {
      await api(`/jobs/${id}/apply`, { method: "POST", body: form });
      setApplyId(null);
      setForm({ coverLetter: "", resumeUrl: "" });
      setMsg({ error: "", info: "Application submitted! Your recommendations are updated." });
      load();
    } catch (e) {
      setMsg({ error: e.message, info: "" });
    }
  };

  if (!data) return <Msg error={msg.error} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Recommended for you</h1>
        <div className="flex overflow-hidden rounded-lg border text-sm">
          {[["hybrid", "ML hybrid"], ["content", "TF-IDF only"]].map(([v, label]) => (
            <button key={v} onClick={() => setMode(v)}
              className={`px-3 py-1.5 ${mode === v ? "bg-indigo-600 text-white" : "bg-white hover:bg-slate-50"}`}>{label}</button>
          ))}
        </div>
      </div>

      {!data.personalised && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Showing the latest jobs. <Link to="/profile" className="underline">Add your skills</Link> or apply to a job to get personalised matches.
        </p>
      )}
      <Msg error={msg.error} info={msg.info} />
      {data.personalised && data.results.length === 0 && (
        <p className="text-slate-500">No close matches yet. Try adding more detail to <Link to="/profile" className="underline">your profile</Link>.</p>
      )}

      {data.results.map(({ job, score, matchedSkills, missingSkills, reasons, matchingTerms, breakdown }) => (
        <div key={job._id} className={`${card} space-y-2`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-800">{job.title}</h2>
            {score !== null && <span className="text-sm font-semibold text-indigo-700">{score}% match</span>}
          </div>
          {score !== null && (
            <div className="h-2 w-full rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${score}%` }} />
            </div>
          )}
          <p className="text-sm text-slate-600">{job.company} · {job.location} · {job.type}{job.salary ? ` · ${job.salary}` : ""}</p>
          {reasons.length > 0 && <p className="text-xs text-slate-500">{reasons.join(" · ")}</p>}

          {breakdown && (
            <p className="text-xs text-slate-400">
              Content similarity {breakdown.content}
              {breakdown.collaborative !== null && ` · Collaborative ${breakdown.collaborative}`}
              {matchingTerms?.length > 0 && ` · key terms: ${matchingTerms.join(", ")}`}
            </p>
          )}

          <div className="flex flex-wrap gap-1 text-xs">
            {matchedSkills.map((s) => <span key={s} className="rounded-full bg-green-100 px-2 py-0.5 text-green-800">✓ {s}</span>)}
            {missingSkills.map((s) => <span key={s} className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">learn: {s}</span>)}
          </div>

          {applyId !== job._id ? (
            <button className={btnSm} onClick={() => { setApplyId(job._id); setMsg({ error: "", info: "" }); }}>Apply</button>
          ) : (
            <div className="space-y-2 border-t pt-3">
              <textarea className={input} rows={3} placeholder="Cover letter (optional)" value={form.coverLetter}
                onChange={(e) => setForm({ ...form, coverLetter: e.target.value })} />
              <input className={input} placeholder="Resume link (https://…)" value={form.resumeUrl}
                onChange={(e) => setForm({ ...form, resumeUrl: e.target.value })} />
              <div className="flex gap-2">
                <button className={btnSm} onClick={() => apply(job._id)}>Submit application</button>
                <button className={btnGhost} onClick={() => setApplyId(null)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}