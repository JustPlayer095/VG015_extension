import { describe, expect, it } from "vitest";
import { buildAppCmd, flashBootCmd, flashOsdpCmd, gdbFlashBootloaderArgs } from "./actions";
import type { ToolsConfig } from "./config";

const cfg: ToolsConfig = {
  workspaceFolder: "C:\\ws",
  appDir: "vg015",
  appName: "vg015",
  buildBeforeFlash: true,
  pythonExe: "python",
  gdbExe: "C:\\gcc\\bin\\gdb.exe",
  bootPort: "auto",
  bootBaud: "115200",
  bootTimeout: "30",
  osdpPort: "COM5",
  osdpBaud: "115200",
  osdpAddr: "1",
  osdpFrag: "200",
  openocdInterfaceCfg: "./interface/jlink.cfg",
  openocdTargetCfg: "./target/k1921vg015.cfg",
  makeExe: "make.exe",
  compilerPath: "C:\\gcc\\bin",
  openocdExe: "openocd.exe",
  scripts: {
    runMakePs1: "C:\\ws/tools/run_make.ps1",
    runOpenocdPs1: "C:\\ws/tools/run_openocd.ps1",
    bootPy: "C:\\ws/bootloader/boot.py",
    osdpFtPy: "C:\\ws/tools/osdp_filetransfer.py",
    source: "workspace" as const,
  },
};

describe("command builders", () => {
  it("buildAppCmd зовёт run_make.ps1 с папкой приложения и именем цели", () => {
    const c = buildAppCmd(cfg);
    expect(c).toContain("run_make.ps1");
    expect(c).toContain("C:\\ws/vg015");
    expect(c).toContain("-TargetName 'vg015'");
  });

  it("flashBootCmd: с buildBeforeFlash содержит make и boot.py", () => {
    const c = flashBootCmd(cfg);
    expect(c).toContain("run_make.ps1");
    expect(c).toContain("boot.py");
    expect(c).toContain("--port' 'auto'");
  });

  it("flashBootCmd: без сборки make отсутствует", () => {
    const c = flashBootCmd({ ...cfg, buildBeforeFlash: false });
    expect(c).not.toContain("run_make.ps1");
  });

  it("flashOsdpCmd содержит osdp_filetransfer.py и порт", () => {
    const c = flashOsdpCmd(cfg);
    expect(c).toContain("osdp_filetransfer.py");
    expect(c).toContain("COM5");
  });

  it("gdbFlashBootloaderArgs: elf и load в батче", () => {
    const a = gdbFlashBootloaderArgs(cfg);
    expect(a[0]).toContain("bootloader.elf");
    expect(a).toContain("-ex=load");
  });

  it("апостроф в пути экранируется удвоением", () => {
    const c = buildAppCmd({ ...cfg, workspaceFolder: "C:\\O'Brien" });
    expect(c).toContain("C:\\O''Brien");
  });
});
