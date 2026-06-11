import type { ToolsConfig } from "./config";

/* Команды повторяют tasks.json из WORKPROJECT один-в-один: скрипты живут
 * в workspace, расширение их только вызывает. Всё исполняется через
 * powershell -Command "<строка>". */

function ps(parts: string[]): string {
  return parts.join("; ");
}

function makePart(c: ToolsConfig, dir: string, target?: string): string {
  const t = target ? ` -TargetName '${target}'` : "";
  return (
    `& '${c.workspaceFolder}/tools/run_make.ps1' -WorkingDirectory '${dir}'${t}; ` +
    `if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`
  );
}

export function buildAppCmd(c: ToolsConfig): string {
  return makePart(c, `${c.workspaceFolder}/${c.appDir}`);
}

export function buildBootloaderCmd(c: ToolsConfig): string {
  return makePart(c, `${c.workspaceFolder}/bootloader`);
}

export function flashBootCmd(c: ToolsConfig): string {
  const bin = `${c.workspaceFolder}/${c.appDir}/build/${c.appName}.bin`;
  const flash =
    `& '${c.pythonExe}' '${c.workspaceFolder}/bootloader/boot.py' ` +
    `'--port' '${c.bootPort}' '--bin' '${bin}' ` +
    `'--baud' '${c.bootBaud}' '--timeout' '${c.bootTimeout}'; exit $LASTEXITCODE`;
  return c.buildBeforeFlash
    ? ps([makePart(c, `${c.workspaceFolder}/${c.appDir}`, c.appName), flash])
    : flash;
}

export function flashOsdpCmd(c: ToolsConfig): string {
  const bin = `${c.workspaceFolder}/${c.appDir}/build/${c.appName}.bin`;
  const flash =
    `& '${c.pythonExe}' '${c.workspaceFolder}/tools/osdp_filetransfer.py' ` +
    `'--port' '${c.osdpPort}' '--baud' '${c.osdpBaud}' ` +
    `'--addr' '${c.osdpAddr}' '--frag' '${c.osdpFrag}' '${bin}'; exit $LASTEXITCODE`;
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
    `& '${c.workspaceFolder}/tools/run_openocd.ps1' ` +
    `-WorkingDirectory '${c.workspaceFolder}' ` +
    `-InterfaceCfg '${c.openocdInterfaceCfg}' -TargetCfg '${c.openocdTargetCfg}'`
  );
}
