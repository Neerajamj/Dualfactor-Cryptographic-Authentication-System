const BASE = import.meta.env.VITE_API_URL || "/api";

export async function api(path, { method = "GET", body, token } = {}) {
  const t = token ?? sessionStorage.getItem("token");
  const demoIp = sessionStorage.getItem("demoIp"); // demo only: server honours it when ALLOW_IP_SIMULATION=true
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...(demoIp ? { "x-simulated-ip": demoIp } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}