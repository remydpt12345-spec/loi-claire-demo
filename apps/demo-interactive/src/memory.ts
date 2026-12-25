import { readFileSync } from "node:fs";

const read = (paths: string[]): number | null => {
  for (const p of paths) try { const n = Number(readFileSync(p, "utf8").trim()); if (Number.isFinite(n) && n < 1e12) return Math.round(n / 1048576); } catch { /* autre version du système */ }
  return null;
};
/** Cache de fichiers que le système reprend dès qu'il manque de place : il ne compte pas comme mémoire occupée. */
const cache = (): number => {
  for (const p of ["/sys/fs/cgroup/memory.stat", "/sys/fs/cgroup/memory/memory.stat"]) try { return Math.round(Number(/^(?:total_)?inactive_file (\d+)/m.exec(readFileSync(p, "utf8"))?.[1] ?? 0) / 1048576); } catch { /* idem */ }
  return 0;
};
/** Mémoire en Mo : le site seul, puis toute la boîte (PostgreSQL compris, cache récupérable à part) et son plafond quand le système les donne. */
export const memory = () => ({
  site_mo: Math.round(process.memoryUsage.rss() / 1048576),
  boite_mo: ((total) => (total === null ? null : total - cache()))(read(["/sys/fs/cgroup/memory.current", "/sys/fs/cgroup/memory/memory.usage_in_bytes"])),
  cache_mo: cache(),
  plafond_mo: read(["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]),
});
