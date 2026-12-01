import { useEffect, useState } from "react";
import { api } from "./api";
import { input, btnSm, card, Msg } from "./ui";

export default function Profile() {
  const [form, setForm] = useState({ headline: "", skills: "", about: "" });
  const [msg, setMsg] = useState({ error: "", info: "" });

  useEffect(() => {
    api("/user/profile")
      .then((p) => setForm({ headline: p.headline || "", skills: (p.skills || []).join(", "), about: p.about || "" }))
      .catch((e) => setMsg({ error: e.message, info: "" }));
  }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      const p = await api("/user/profile", { method: "PUT", body: form });
      setForm((f) => ({ ...f, skills: (p.skills || []).join(", ") }));
      setMsg({ error: "", info: "Profile saved. Your recommendations are updated." });
    } catch (err) {
      setMsg({ error: err.message, info: "" });
    }
  };

  return (
    <form onSubmit={save} className={`${card} mx-auto max-w-xl space-y-4`}>
      <h1 className="text-xl font-semibold">My profile</h1>
      <p className="text-sm text-slate-500">
        The recommender learns from this text. Recruiters see your headline and skills only when you apply.
      </p>
      <label className="block text-sm font-medium">Headline
        <input className={input} placeholder="e.g. Full stack developer" value={form.headline}
          onChange={(e) => setForm({ ...form, headline: e.target.value })} />
      </label>
      <label className="block text-sm font-medium">Skills (comma separated)
        <input className={input} placeholder="react, node.js, mongodb, python" value={form.skills}
          onChange={(e) => setForm({ ...form, skills: e.target.value })} />
      </label>
      <label className="block text-sm font-medium">About you
        <textarea className={input} rows={4} placeholder="Projects, interests, what kind of work you want…" value={form.about}
          onChange={(e) => setForm({ ...form, about: e.target.value })} />
      </label>
      <Msg error={msg.error} info={msg.info} />
      <button className={btnSm}>Save profile</button>
    </form>
  );
}