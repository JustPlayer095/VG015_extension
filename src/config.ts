import * as vscode from "vscode";
import * as fs from "fs";
export { expandVars } from "./expand";
import { expandVars } from "./expand";
import { resolveScripts, ScriptPaths } from "./resolve";

let g_extensionRoot = "";

export function setExtensionRoot(p: string): void {
  g_extensionRoot = p;
}

export function extensionRoot(): string {
  return g_extensionRoot;
}

export interface ToolsConfig {
  workspaceFolder: string;
  appDir: string;
  appName: string;
  buildBeforeFlash: boolean;
  pythonExe: string;
  gdbExe: string;
  bootPort: string;
  bootBaud: string;
  bootTimeout: string;
  osdpPort: string;
  osdpBaud: string;
  osdpAddr: string;
  osdpFrag: string;
  openocdInterfaceCfg: string;
  openocdTargetCfg: string;
  makeExe: string;
  compilerPath: string;
  openocdExe: string;
  scripts: ScriptPaths;
}

export function workspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function wp(key: string, root: string): string {
  const raw = vscode.workspace.getConfiguration("workproject").get<string>(key, "");
  return expandVars(raw, process.env, root);
}

/* undefined => workspace не настроен (нет workproject.*) */
export function readConfig(): ToolsConfig | undefined {
  const root = workspaceRoot();
  if (!root) return undefined;
  /* Намеренно только workspace-уровень: workproject.* — конфигурация
   * конкретного проекта, глобальные значения не считаются настройкой. */
  const probe = vscode.workspace
    .getConfiguration("workproject")
    .inspect<string>("pythonExe");
  if (!probe?.workspaceValue && !probe?.workspaceFolderValue) return undefined;

  const own = vscode.workspace.getConfiguration("vg015-tools");
  return {
    workspaceFolder: root,
    appDir: own.get("appDir", "vg015"),
    appName: own.get("appName", "vg015"),
    buildBeforeFlash: own.get("buildBeforeFlash", true),
    pythonExe: wp("pythonExe", root) || "python",
    gdbExe: wp("gdbExe", root),
    bootPort: wp("bootPort", root) || "auto",
    bootBaud: wp("bootBaud", root) || "115200",
    bootTimeout: wp("bootTimeout", root) || "30",
    osdpPort: wp("osdpPort", root) || "auto",
    osdpBaud: wp("osdpBaud", root) || "115200",
    osdpAddr: wp("osdpAddr", root) || "1",
    osdpFrag: wp("osdpFrag", root) || "200",
    openocdInterfaceCfg: wp("openocdInterfaceCfg", root),
    openocdTargetCfg: wp("openocdTargetCfg", root),
    makeExe: wp("makeExe", root),
    compilerPath: wp("compilerPath", root),
    openocdExe: wp("openocdExe", root),
    scripts: resolveScripts(root, g_extensionRoot, (p) => fs.existsSync(p)),
  };
}

/* Стандартный блок workproject.* для нового workspace. Пути инструментов —
 * через ${env:...}: их заполняет установка SDK. */
export const WORKPROJECT_DEFAULTS: Record<string, string> = {
  makeExe: "${env:MAKE_EXE}",
  compilerPath: "${env:COMPILER_PATH}",
  prefix: "riscv64-unknown-elf-",
  march: "rv32imfc_zicsr",
  mabi: "ilp32f",
  optimisation: "-O0",
  openocdExe: "${env:OPENOCD_EXE}",
  openocdScriptsRoot: "${env:OPENOCD_SCRIPTS_ROOT}",
  openocdInterfaceCfg: "./interface/jlink.cfg",
  openocdTargetCfg: "./target/k1921vg015.cfg",
  openocdInitCmd: "init;halt",
  gdbExe: "${env:GDB_EXE}",
  objcopyExe: "${env:OBJCOPY_EXE}",
  pythonExe: "python",
  bootPort: "auto",
  bootBaud: "115200",
  bootTimeout: "30",
  osdpPort: "auto",
  osdpPortFilter: "CH340|CP210|FTDI|USB",
  osdpBaud: "115200",
  osdpAddr: "1",
  osdpFrag: "200",
};

/* Пишет дефолты в .vscode/settings.json workspace, не трогая прочие ключи.
 * Существующие workproject-значения не перезатирает. */
export async function writeWorkprojectDefaults(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration("workproject");
  for (const [key, value] of Object.entries(WORKPROJECT_DEFAULTS)) {
    const cur = cfg.inspect<string>(key);
    if (cur?.workspaceValue === undefined) {
      await cfg.update(key, value, vscode.ConfigurationTarget.Workspace);
    }
  }
}
