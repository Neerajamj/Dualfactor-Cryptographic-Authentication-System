import { useEffect, useState } from "react";
import { api } from "./api";
import { card, Msg } from "./ui";

const color = { applied: "bg-slate-100", shortlisted: "bg-blue-100", rejected: "bg-red-100", hired: "bg-green-100" };

export default function MyApplications() {
  const [apps, setApps] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/applications/mine").then(setApps).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">My applications</h1>
      <Msg error={error} />
      {apps.length === 0 && !error && <p className="text-slate-500">You haven't applied to any jobs yet.</p>}
      {apps.map((a) => (
        <div key={a._id} className={`${card} flex items-center justify-between`}>
          <div>
            <p className="font-medium">{a.job?.title ?? "(job removed)"}</p>
            <p className="text-sm text-slate-500">{a.job?.company} · applied {new Date(a.createdAt).toLocaleDateString()}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-medium ${color[a.status]}`}>{a.status}</span>
        </div>
      ))}
    </div>
  );
}