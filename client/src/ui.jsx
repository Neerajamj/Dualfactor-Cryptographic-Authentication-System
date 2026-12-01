export const input = "w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500";
export const btn = "w-full rounded-lg bg-indigo-600 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
export const btnSm = "rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
export const btnGhost = "rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50";
export const card = "rounded-2xl bg-white p-5 shadow";

export const Msg = ({ error, info }) =>
  error ? <p className="text-sm text-red-600">{error}</p> : info ? <p className="text-sm text-green-600">{info}</p> : null;