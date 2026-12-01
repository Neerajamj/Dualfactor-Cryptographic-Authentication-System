import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!sessionStorage.getItem("token"));

  const logout = useCallback(() => {
    sessionStorage.removeItem("token");
    setUser(null);
  }, []);

  const signIn = useCallback(async (token) => {
    sessionStorage.setItem("token", token);
    setUser(await api("/user/me"));
  }, []);

  useEffect(() => {
    if (!sessionStorage.getItem("token")) return;
    api("/user/me").then(setUser).catch(logout).finally(() => setLoading(false));
  }, [logout]);

  return <Ctx.Provider value={{ user, loading, signIn, logout }}>{children}</Ctx.Provider>;
}