import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "./api";
import { useAuth } from "./auth";
import { input, btnSm, btnGhost, card, Msg } from "./ui";

export default function Jobs() {
  const { user } = useAuth();
  const { state } = useLocation();
  const [filters, setFilters] = useState({ q: "", location: "", type: "" });
  const [data, setData] = useState({ jobs: [], pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [applyId, setApplyId] = useState(null);
  const [appForm, setAppForm] = useState({ coverLetter: "", resumeUrl: "" });
  const [msg, setMsg] = useState({ error: "", info: "" });

  const load = () => {
    const p = new URLSearchParams({ ...filters, page });
    [...p].forEach(([k, v]) => !v && p.delete(k));
    api(`/jobs?${p}`).then(setData).catch((e) => setMsg({ error: e.message, info: "" }));
  };
  useEffect(load, [page]); // eslint-disable-line

  const search = (e) => {
    e.preventDefault();
    page === 1 ? load() : setPage(1);
  };

  const apply = async (id) => {
    try {
      await api(`/jobs/${id}/apply`, { method: "POST", body: appForm });
      setMsg({ error: "", info: "Application submitted!" });
      setApplyId(null);
      setAppForm({ coverLetter: "", resumeUrl: "" });
    } catch (e) {
      setMsg({ error: e.message, info: "" });
    }
  };

  return (
    <div className="space-y-4">
      {state?.notice && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{state.notice}</p>}

      <form onSubmit={search} className={`${card} grid gap-3 sm:grid-cols-4`}>
        <input className={input} placeholder="Title, company or skill" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        <input className={input} placeholder="Location" value={filters.location} onChange={(e) => setFilters({ ...filters, location: e.target.value })} />
        <select className={input} value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
          <option value="">Any type</option>
          <option value="full-time">Full-time</option>
          <option value="part-time">Part-time</option>
          <option value="internship">Internship</option>
          <option value="contract">Contract</option>
        </select>
        <button className={btnSm}>Search</button>
      </form>

      <Msg error={msg.error} info={msg.info} />
      <p className="text-sm text-slate-500">{data.total} open job(s)</p>

      {data.jobs.map((j) => (
        <div key={j._id} className={`${card} space-y-2`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-800">{j.title}</h2>
            <span className="text-xs uppercase tracking-wide text-indigo-600">{j.type}</span>
          </div>
          <p className="text-sm text-slate-600">{j.company} · {j.location}{j.salary ? ` · ${j.salary}` : ""}</p>
          <p className="whitespace-pre-line text-sm text-slate-700">{j.description}</p>
          {j.skills.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {j.skills.map((s) => <span key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{s}</span>)}
            </div>
          )}

          {user?.role === "candidate" && applyId !== j._id && (
            <button className={btnSm} onClick={() => { setApplyId(j._id); setMsg({ error: "", info: "" }); }}>Apply</button>
          )}
          {!user && <Link to="/login" className="text-sm text-indigo-600 underline">Log in to apply</Link>}

          {applyId === j._id && (
            <div className="space-y-2 border-t pt-3">
              <textarea className={input} rows={3} placeholder="Cover letter (optional)" value={appForm.coverLetter}
                onChange={(e) => setAppForm({ ...appForm, coverLetter: e.target.value })} />
              <input className={input} placeholder="Resume link (https://…)" value={appForm.resumeUrl}
                onChange={(e) => setAppForm({ ...appForm, resumeUrl: e.target.value })} />
              <div className="flex gap-2">
                <button className={btnSm} onClick={() => apply(j._id)}>Submit application</button>
                <button className={btnGhost} onClick={() => setApplyId(null)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      ))}

      {data.pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
          <span className="text-sm text-slate-500">Page {page} of {data.pages}</span>
          <button className={btnGhost} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}