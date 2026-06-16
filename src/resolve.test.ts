import { describe, expect, it } from "vitest";
import { resolveScripts } from "./resolve";

describe("resolveScripts", () => {
  it("все скрипты из workspace", () => {
    const r = resolveScripts("C:\\ws", "C:\\ext", () => true);
    expect(r.source).toBe("workspace");
    expect(r.runMakePs1.replace(/\\/g, "/")).toBe("C:/ws/tools/run_make.ps1");
    expect(r.bootPy.replace(/\\/g, "/")).toBe("C:/ws/bootloader/boot.py");
  });

  it("fallback на встроенные", () => {
    const r = resolveScripts("C:\\ws", "C:\\ext", () => false);
    expect(r.source).toBe("bundled");
    expect(r.osdpFtPy.replace(/\\/g, "/")).toBe("C:/ext/scripts/osdp_filetransfer.py");
  });

  it("смешанный набор", () => {
    const r = resolveScripts("C:\\ws", "C:\\ext", (p) => p.includes("run_make"));
    expect(r.source).toBe("mixed");
  });
});
