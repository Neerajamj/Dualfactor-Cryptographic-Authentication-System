module.exports = function getClientIp(req) {
  let ip = req.ip || req.socket.remoteAddress || "unknown";
  if (process.env.ALLOW_IP_SIMULATION === "true" && req.headers["x-simulated-ip"]) {
    ip = String(req.headers["x-simulated-ip"]).trim().slice(0, 45);
  }
  return ip.replace(/^::ffff:/, "");
};