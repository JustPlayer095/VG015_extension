import * as path from "path";

/* Резолв скриптов: workspace — источник правды, встроенная копия — fallback. */

export interface ScriptPaths {
  runMakePs1: string;
  runOpenocdPs1: string;
  bootPy: string;
  osdpFtPy: string;
  /* откуда взят каждый скрипт не храним; сводка для панели */
  source: "workspace" | "bundled" | "mixed";
}

const SCRIPTS = [
  { key: "runMakePs1", ws: "tools/run_make.ps1", bundled: "run_make.ps1" },
  { key: "runOpenocdPs1", ws: "tools/run_openocd.ps1", bundled: "run_openocd.ps1" },
  { key: "bootPy", ws: "bootloader/boot.py", bundled: "boot.py" },
  { key: "osdpFtPy", ws: "tools/osdp_filetransfer.py", bundled: "osdp_filetransfer.py" },
] as const;

export function resolveScripts(
  wsRoot: string,
  extRoot: string,
  exists: (p: string) => boolean
): ScriptPaths {
  let fromWs = 0;
  const out: Record<string, string> = {};
  for (const s of SCRIPTS) {
    const wsPath = path.join(wsRoot, s.ws);
    if (exists(wsPath)) {
      out[s.key] = wsPath;
      fromWs++;
    } else {
      out[s.key] = path.join(extRoot, "scripts", s.bundled);
    }
  }
  const source =
    fromWs === SCRIPTS.length ? "workspace" : fromWs === 0 ? "bundled" : "mixed";
  return { ...(out as Omit<ScriptPaths, "source">), source } as ScriptPaths;
}
