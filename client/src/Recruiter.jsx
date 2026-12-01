import { useEffect, useState } from "react";
import { api } from "./api";
import { input, btnSm, btnGhost, card, Msg } from "./ui";

const empty = { title: "", company: "", location: "", type: "full-time", salary: "", skills: "", description: "" };

export default function Recruiter() {
  const [jobs, setJobs] = useState([]);
  const [form, setForm] = useState(empty);
  const [openId, setOpenId] = useState(null);
  const [applicants, setApplicants] = useState([]);
  const [msg, setMsg] = useState({ error: "", info: "" });

  const loadJobs = () => api("/jobs/mine").then(setJobs).catch((e) => setMsg({ error: e.message, info: "" }));
  useEffect(() => { loadJobs(); }, []);

  const loadApplicants = async (id) => setApplicants(await api(`/jobs/${id}/applications?sort=match`));

  const post = async (e) => {
    e.preventDefault();
    try {
      await api("/jobs", { method: "POST", body: form });
      setForm(empty);
      setMsg({ error: "", info: "Job posted." });
      loadJobs();
    } catch (err) {
      setMsg({ error: err.message, info: "" });
    }
  };

  const toggleApplicants = async (id) => {
    if (openId === id) return setOpenId(null);
    await loadApplicants(id);
    setOpenId(id);
  };

  const setStatus = async (appId, status) => {
    await api(`/applications/${appId}/status`, { method: "PATCH", body: { status } });
    loadApplicants(openId);
  };

  const toggleOpen = async (j) => {
    await api(`/jobs/${j._id}`, { method: "PUT", body: { ...j, status: j.status === "open" ? "closed" : "open" } });
    loadJobs();
  };

  const remove = async (id) => {
    if (!confirm("Delete this job and its applications?")) return;
    await api(`/jobs/${id}`, { method: "DELETE" });
    loadJobs();
  };

  const f = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <div className="space-y-6">
      <form onSubmit={post} className={`${card} grid gap-3 sm:grid-cols-2`}>
        <h2 className="font-semibold sm:col-span-2">Post a job</h2>
        <input className={input} placeholder="Job title" {...f("title")} />
        <input className={input} placeholder="Company" {...f("company")} />
        <input className={input} placeholder="Location" {...f("location")} />
        <select className={input} {...f("type")}>
          <option value="full-time">Full-time</option>
          <option value="part-time">Part-time</option>
          <option value="internship">Internship</option>
          <option value="contract">Contract</option>
        </select>
        <input className={input} placeholder="Salary (optional)" {...f("salary")} />
        <input className={input} placeholder="Required skills, comma separated" {...f("skills")} />
        <textarea className={`${input} sm:col-span-2`} rows={4} placeholder="Description" {...f("description")} />
        <div className="sm:col-span-2"><Msg error={msg.error} info={msg.info} /></div>
        <button className={`${btnSm} sm:col-span-2`}>Post job</button>
      </form>

      <h2 className="text-lg font-semibold">My jobs</h2>
      {jobs.map((j) => (
        <div key={j._id} className={`${card} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium">{j.title} <span className="text-xs text-slate-500">({j.status})</span></p>
              <p className="text-sm text-slate-500">{j.company} · {j.location} · {j.applicants} applicant(s)</p>
            </div>
            <div className="flex gap-2">
              <button className={btnGhost} onClick={() => toggleApplicants(j._id)}>{openId === j._id ? "Hide" : "Applicants"}</button>
              <button className={btnGhost} onClick={() => toggleOpen(j)}>{j.status === "open" ? "Close" : "Reopen"}</button>
              <button className={btnGhost} onClick={() => remove(j._id)}>Delete</button>
            </div>
          </div>

          {openId === j._id && (
            <ul className="divide-y border-t text-sm">
              {applicants.length === 0 && <li className="py-2 text-slate-500">No applicants yet.</li>}
              {applicants.map((a) => (
                <li key={a._id} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {a.candidate?.username}
                      {a.match?.score !== null && a.match?.score !== undefined && (
                        <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-800">{a.match.score}% match</span>
                      )}
                    </span>
                    <select className="rounded border px-2 py-1" value={a.status} onChange={(e) => setStatus(a._id, e.target.value)}>
                      <option value="applied">applied</option>
                      <option value="shortlisted">shortlisted</option>
                      <option value="rejected">rejected</option>
                      <option value="hired">hired</option>
                    </select>
                  </div>
                  {a.candidate?.headline && <p className="text-slate-600">{a.candidate.headline}</p>}
                  {a.candidate?.skills?.length > 0 && (
                    <div className="flex flex-wrap gap-1 text-xs">
                      {a.candidate.skills.map((s) => (
                        <span key={s} className={`rounded-full px-2 py-0.5 ${a.match?.matchedSkills?.includes(s) ? "bg-green-100 text-green-800" : "bg-slate-100"}`}>{s}</span>
                      ))}
                    </div>
                  )}
                  {a.coverLetter && <p className="text-slate-600">{a.coverLetter}</p>}
                  {a.resumeUrl && <a href={a.resumeUrl} target="_blank" rel="noreferrer noopener" className="text-indigo-600 underline">Resume</a>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}