import { useEffect, useState } from "react";
import { api } from "./api";
import { card, Msg } from "./ui";

export default function Admin() {
  const [metrics, setMetrics] = useState(null);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api("/admin/metrics"), api("/admin/users")])
      .then(([m, u]) => { setMetrics(m); setUsers(u); })
      .catch((e) => setError(e.message));
  }, []);

  const Stat = ({ label, value }) => (
    <div className={card}>
      <p className="text-2xl font-semibold text-indigo-700">{value}</p>
      <p className="text-sm text-slate-500">{label}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <Msg error={error} />
      {metrics && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Logins that skipped OTP (trusted IP)" value={metrics.trustedLogins} />
          <Stat label="Logins challenged with OTP (new IP)" value={metrics.challengedLogins} />
          <Stat label="OTP prompts avoided" value={`${metrics.otpReductionPct}%`} />
        </div>
      )}
      {metrics && (
        <div className={card}>
          <h2 className="mb-2 font-semibold">All login events</h2>
          <ul className="text-sm text-slate-600">
            {Object.entries(metrics.counts).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><b>{v}</b></li>)}
          </ul>
        </div>
      )}
      <div className={card}>
        <h2 className="mb-2 font-semibold">Users</h2>
        <ul className="divide-y text-sm">
          {users.map((u) => (
            <li key={u._id} className="flex justify-between py-1">
              <span>{u.username}</span>
              <span className="text-slate-500">{u.role}{u.mfaEnabled ? " · 2FA ✓" : ""}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}