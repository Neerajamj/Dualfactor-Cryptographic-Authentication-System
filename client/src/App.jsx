import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useAuth } from "./auth";
import Login from "./Login";
import Jobs from "./Jobs";
import Recommended from "./Recommended";
import Profile from "./Profile";
import MyApplications from "./MyApplications";
import Recruiter from "./Recruiter";
import Admin from "./Admin";

function Guard({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-6 text-slate-500">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const link = "text-sm text-slate-600 hover:text-indigo-600";

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-white shadow-sm">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-4 py-3">
          <Link to="/" className="font-semibold text-indigo-700">🔐 SecureJobs</Link>
          <Link to="/" className={link}>Jobs</Link>
          {user?.role === "candidate" && (
            <>
              <Link to="/recommended" className={link}>For you</Link>
              <Link to="/applications" className={link}>My applications</Link>
              <Link to="/profile" className={link}>Profile</Link>
            </>
          )}
          {user?.role === "recruiter" && <Link to="/recruiter" className={link}>Recruiter</Link>}
          {user?.role === "admin" && <Link to="/admin" className={link}>Admin</Link>}
          <span className="ml-auto flex items-center gap-3 text-sm text-slate-500">
            {user ? (
              <>
                {user.username} ({user.role})
                <button className={link} onClick={() => { logout(); nav("/login"); }}>Log out</button>
              </>
            ) : (
              <Link to="/login" className={link}>Log in</Link>
            )}
          </span>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl p-4">
        <Routes>
          <Route path="/" element={<Jobs />} />
          <Route path="/login" element={<Login />} />
          <Route path="/recommended" element={<Guard roles={["candidate"]}><Recommended /></Guard>} />
          <Route path="/profile" element={<Guard roles={["candidate"]}><Profile /></Guard>} />
          <Route path="/applications" element={<Guard roles={["candidate"]}><MyApplications /></Guard>} />
          <Route path="/recruiter" element={<Guard roles={["recruiter"]}><Recruiter /></Guard>} />
          <Route path="/admin" element={<Guard roles={["admin"]}><Admin /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}