import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "./api";
import { useAuth } from "./auth";
import { input, btn, card, Msg } from "./ui";

export default function Auth() {
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [view, setView] = useState("login"); // login | register | otp | codes
  const [form, setForm] = useState({ username: "", password: "", role: "candidate" });
  const [otp, setOtp] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [codes, setCodes] = useState([]);
  const [pendingToken, setPendingToken] = useState("");
  const [preAuth, setPreAuth] = useState("");
  const [setup, setSetup] = useState(null);
  const [demoIp, setDemoIp] = useState(sessionStorage.getItem("demoIp") || "");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (token, notice) => {
    await signIn(token);
    nav("/", { state: { notice } });
  };

  const changeDemoIp = (v) => {
    setDemoIp(v);
    v ? sessionStorage.setItem("demoIp", v) : sessionStorage.removeItem("demoIp");
  };

  const register = (e) => {
    e.preventDefault();
    run(async () => {
      await api("/auth/register", { method: "POST", body: form });
      setInfo("Registered! Please log in.");
      setView("login");
    });
  };

  const login = (e) => {
    e.preventDefault();
    run(async () => {
      const data = await api("/auth/login", { method: "POST", body: { username: form.username, password: form.password } });
      if (!data.mfaRequired) {
        return finish(data.accessToken, "Trusted network detected, so OTP verification was skipped.");
      }
      setPreAuth(data.preAuthToken);
      setSetup(data.mfaSetupRequired ? await api("/auth/mfa/setup", { method: "POST", token: data.preAuthToken }) : null);
      setRecoveryMode(false);
      setView("otp");
    });
  };

  const verify = (e) => {
    e.preventDefault();
    run(async () => {
      if (recoveryMode) {
        const d = await api("/auth/mfa/recovery", { method: "POST", token: preAuth, body: { code: recoveryCode } });
        return finish(d.accessToken, "Signed in with a recovery code.");
      }
      const d = await api("/auth/mfa/verify", { method: "POST", token: preAuth, body: { otp } });
      if (d.recoveryCodes) {
        setCodes(d.recoveryCodes);
        setPendingToken(d.accessToken);
        setView("codes");
      } else {
        finish(d.accessToken, "New network verified with OTP and now trusted.");
      }
    });
  };

    const Wrap = ({ title, children }) => (
    <div className={`${card} mx-auto mt-8 max-w-sm space-y-4`}>
      <h1 className="text-xl font-semibold text-slate-800">🔐 {title}</h1>
      {children}
    </div>
  );

  if (view === "codes") {
    return (
      <Wrap title="Save your recovery codes">
        <p className="text-sm text-slate-600">Each code works once if you lose your authenticator. They are shown only now.</p>
        <pre className="rounded-lg bg-slate-100 p-3 text-center font-mono text-sm">{codes.join("\n")}</pre>
        <button className="text-sm text-indigo-600 underline" onClick={() => navigator.clipboard.writeText(codes.join("\n"))}>Copy codes</button>
        <button className={btn} onClick={() => finish(pendingToken, "2FA enabled and this network is now trusted.")}>I've saved them, continue</button>
      </Wrap>
    );
  }

  if (view === "otp") {
    return (
      <Wrap title={recoveryMode ? "Use recovery code" : "Verify OTP"}>
        {!setup && !recoveryMode && <p className="text-sm text-amber-700">New network detected, so a one-time code is required.</p>}
        {setup && !recoveryMode && (
          <div className="space-y-2 text-center">
            <p className="text-sm text-slate-600">Scan with Google Authenticator / Authy:</p>
            <img src={setup.qr} alt="TOTP QR" className="mx-auto h-44 w-44" />
            <p className="break-all text-xs text-slate-500">Manual key: {setup.manualKey}</p>
          </div>
        )}
        <form onSubmit={verify} className="space-y-3">
          {recoveryMode ? (
            <input className={input} placeholder="xxxxx-xxxxx" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} autoFocus />
          ) : (
            <input className={input} inputMode="numeric" maxLength={6} placeholder="6-digit code" value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} autoFocus />
          )}
          <Msg error={error} />
          <button className={btn} disabled={busy || (recoveryMode ? recoveryCode.length < 10 : otp.length !== 6)}>Verify</button>
        </form>
        {!setup && (
          <button className="block text-sm text-slate-500 underline" onClick={() => { setError(""); setRecoveryMode(!recoveryMode); }}>
            {recoveryMode ? "Use authenticator code instead" : "Use a recovery code"}
          </button>
        )}
        <button className="text-sm text-slate-500 underline" onClick={() => { setView("login"); setError(""); }}>Back to login</button>
      </Wrap>
    );
  }

  const isRegister = view === "register";
  return (
    <Wrap title={isRegister ? "Register" : "Login"}>
      <form onSubmit={isRegister ? register : login} className="space-y-3">
        <input className={input} placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        <input className={input} type="password" placeholder="Password (min 8 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        {isRegister && (
          <select className={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="candidate">I'm a job seeker</option>
            <option value="recruiter">I'm a recruiter</option>
          </select>
        )}
        <Msg error={error} info={info} />
        <button className={btn} disabled={busy}>{isRegister ? "Create account" : "Continue"}</button>
      </form>
      <button className="text-sm text-slate-500 underline" onClick={() => { setError(""); setInfo(""); setView(isRegister ? "login" : "register"); }}>
        {isRegister ? "Have an account? Log in" : "No account? Register"}
      </button>
      {import.meta.env.DEV && (
        <div className="rounded-lg border border-dashed border-amber-400 bg-amber-50 p-3 text-xs text-amber-800">
          <p className="mb-1 font-medium">Demo mode: simulated IP</p>
          <input className={input} placeholder="e.g. 10.0.0.1 (empty = real IP)" value={demoIp} onChange={(e) => changeDemoIp(e.target.value)} />
        </div>
      )}
    </Wrap>
  );
}