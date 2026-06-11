import type { ToolsConfig } from "./config";

/* Команды повторяют tasks.json из WORKPROJECT один-в-один: скрипты живут
 * в workspace, расширение их только вызывает. Всё исполняется через
 * powershell -Command "<строка>". */

function ps(parts: string[]): string {
  return parts.join("; ");
}

/* PowerShell: одиночная кавычка внутри '...' экранируется удвоением. */
function q(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

function makePart(c: ToolsConfig, dir: string, target?: string): string {
  const t = target ? ` -TargetName ${q(target)}` : "";
  return (
    `& ${q(c.scripts.runMakePs1)} -WorkingDirectory ${q(dir)}${t}; ` +
    `if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`
  );
}

export function buildAppCmd(c: ToolsConfig): string {
  /* Имя цели передаём всегда: прошивка ищет build/<appName>.bin,
   * полагаться на дефолт makefile нельзя. */
  return makePart(c, `${c.workspaceFolder}/${c.appDir}`, c.appName);
}

export function buildBootloaderCmd(c: ToolsConfig): string {
  return makePart(c, `${c.workspaceFolder}/bootloader`);
}

export function flashBootCmd(c: ToolsConfig): string {
  const bin = `${c.workspaceFolder}/${c.appDir}/build/${c.appName}.bin`;
  const flash =
    `& ${q(c.pythonExe)} ${q(c.scripts.bootPy)} ` +
    `'--port' ${q(c.bootPort)} '--bin' ${q(bin)} ` +
    `'--baud' ${q(c.bootBaud)} '--timeout' ${q(c.bootTimeout)}; exit $LASTEXITCODE`;
  return c.buildBeforeFlash
    ? ps([makePart(c, `${c.workspaceFolder}/${c.appDir}`, c.appName), flash])
    : flash;
}

export function flashOsdpCmd(c: ToolsConfig): string {
  const bin = `${c.workspaceFolder}/${c.appDir}/build/${c.appName}.bin`;
  const flash =
    `& ${q(c.pythonExe)} ${q(c.scripts.osdpFtPy)} ` +
    `'--port' ${q(c.osdpPort)} '--baud' ${q(c.osdpBaud)} ` +
    `'--addr' ${q(c.osdpAddr)} '--frag' ${q(c.osdpFrag)} ${q(bin)}; exit $LASTEXITCODE`;
  return c.buildBeforeFlash
    ? ps([makePart(c, `${c.workspaceFolder}/${c.appDir}`, c.appName), flash])
    : flash;
}

export function gdbFlashBootloaderArgs(c: ToolsConfig): string[] {
  return [
    `${c.workspaceFolder}/bootloader/build/bootloader.elf`,
    "-q",
    "-batch",
    "-ex=set confirm off",
    "-ex=target extended-remote localhost:3333",
    "-ex=monitor reset halt",
    "-ex=load",
    "-ex=monitor reset run",
    "-ex=disconnect",
    "-ex=quit",
  ];
}

export function openocdCmd(c: ToolsConfig): string {
  return (
    `& ${q(c.scripts.runOpenocdPs1)} ` +
    `-WorkingDirectory ${q(c.workspaceFolder)} ` +
    `-InterfaceCfg ${q(c.openocdInterfaceCfg)} -TargetCfg ${q(c.openocdTargetCfg)}`
  );
}
