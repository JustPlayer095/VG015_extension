import * as fs from "fs";
import * as net from "net";
import * as path from "path";
import * as vscode from "vscode";
import {
  buildAppCmd,
  buildBootloaderCmd,
  flashBootCmd,
  flashOsdpCmd,
  gdbFlashBootloaderArgs,
  openocdCmd,
} from "./actions";
import { extensionRoot, readConfig, setExtensionRoot, ToolsConfig, writeWorkprojectDefaults } from "./config";
import { listProjects } from "./projects";
import { isValidProjectName, scaffoldProject } from "./scaffold";
import { installSdk } from "./sdk";
import { Vg015Tree } from "./tree";

function runShellTask(name: string, command: string, cfg: ToolsConfig): Thenable<vscode.TaskExecution> {
  const task = new vscode.Task(
    { type: "vg015-tools", task: name },
    vscode.TaskScope.Workspace,
    name,
    "vg015-tools",
    new vscode.ShellExecution(command, {
      executable: "powershell",
      shellArgs: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command"],
      cwd: cfg.workspaceFolder,
    })
  );
  return vscode.tasks.executeTask(task);
}

function runProcessTask(name: string, exe: string, args: string[], cfg: ToolsConfig): Thenable<vscode.TaskExecution> {
  const task = new vscode.Task(
    { type: "vg015-tools", task: name },
    vscode.TaskScope.Workspace,
    name,
    "vg015-tools",
    new vscode.ProcessExecution(exe, args, { cwd: cfg.workspaceFolder })
  );
  return vscode.tasks.executeTask(task);
}

/* executeTask резолвится на СТАРТЕ задачи; для цепочек ждём завершения. */
function runShellTaskAndWait(name: string, command: string, cfg: ToolsConfig): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const sub = vscode.tasks.onDidEndTaskProcess((e) => {
      if (e.execution.task.name === name && e.execution.task.source === "vg015-tools") {
        sub.dispose();
        resolve(e.exitCode);
      }
    });
    void Promise.resolve(runShellTask(name, command, cfg)).catch((err) => {
      sub.dispose();
      reject(err);
    });
  });
}

function portOpen(port: number, host = "127.0.0.1", timeoutMs = 700): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    const done = (r: boolean) => {
      s.destroy();
      resolve(r);
    };
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
    s.setTimeout(timeoutMs, () => done(false));
  });
}

async function ensureOpenOcd(cfg: ToolsConfig): Promise<boolean> {
  if (await portOpen(3333)) return true;
  await runShellTask("openocd", openocdCmd(cfg), cfg);
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await portOpen(3333)) return true;
  }
  void vscode.window.showErrorMessage("OpenOCD не поднялся (порт 3333 закрыт)");
  return false;
}

function withCfg(fn: (cfg: ToolsConfig) => unknown): () => unknown {
  return () => {
    const cfg = readConfig();
    if (!cfg) {
      void vscode.window.showErrorMessage(
        "vg015-tools: в workspace нет настроек workproject.*"
      );
      return;
    }
    /* ловим отказы async-обработчиков — иначе unhandled rejection */
    return Promise.resolve(fn(cfg)).catch((err) =>
      vscode.window.showErrorMessage(
        `vg015-tools: ${err instanceof Error ? err.message : String(err)}`
      )
    );
  };
}

/* Pre-flight: понятная ошибка вместо PowerShell-простыни про несуществующий путь. */
function requireDir(cfg: ToolsConfig, rel: string, hint: string): boolean {
  const dir = path.join(cfg.workspaceFolder, rel);
  if (!fs.existsSync(dir)) {
    void vscode.window.showErrorMessage(
      `Папка ${dir} не найдена. ${hint}`
    );
    return false;
  }
  return true;
}

function gdbFlashElfArgs(elf: string): string[] {
  return [
    elf,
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

async function createProject(tree: Vg015Tree): Promise<string | undefined> {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!root) {
    void vscode.window.showErrorMessage("Открой папку (workspace), в ней будет создан проект");
    return undefined;
  }
  const name = await vscode.window.showInputBox({
    prompt: "Имя проекта (латиница, цифры, -_)",
    validateInput: (v) => (isValidProjectName(v) ? undefined : "Только A-Z, a-z, 0-9, -, _"),
  });
  if (!name) return undefined;
  try {
    scaffoldProject(extensionRoot(), root, name);
  } catch (err) {
    void vscode.window.showErrorMessage(String(err instanceof Error ? err.message : err));
    return undefined;
  }
  const own = vscode.workspace.getConfiguration("vg015-tools");
  await own.update("appDir", name, vscode.ConfigurationTarget.Workspace);
  await own.update("appName", name, vscode.ConfigurationTarget.Workspace);
  await writeWorkprojectDefaults();
  tree.refresh();
  void vscode.window.showInformationMessage(
    `Проект ${name} создан. «Собрать приложение» уже нацелено на него.`
  );
  return name;
}

export function activate(context: vscode.ExtensionContext): void {
  setExtensionRoot(context.extensionPath);
  const tree = new Vg015Tree();
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("vg015Tools", tree),

    vscode.commands.registerCommand("vg015Tools.refresh", () => tree.refresh()),

    vscode.commands.registerCommand(
      "vg015Tools.buildApp",
      withCfg((cfg) => {
        if (!requireDir(cfg, cfg.appDir, "Проверь настройку «Папка приложения» или открой проект прошивки.")) return;
        return runShellTask("Сборка приложения", buildAppCmd(cfg), cfg);
      })
    ),

    vscode.commands.registerCommand(
      "vg015Tools.flashBoot",
      withCfg((cfg) => {
        if (cfg.buildBeforeFlash && !requireDir(cfg, cfg.appDir, "Проверь настройку «Папка приложения» или открой проект прошивки.")) return;
        return runShellTask("Прошивка через загрузчик", flashBootCmd(cfg), cfg);
      })
    ),

    vscode.commands.registerCommand(
      "vg015Tools.flashOsdp",
      withCfg((cfg) => {
        if (cfg.buildBeforeFlash && !requireDir(cfg, cfg.appDir, "Проверь настройку «Папка приложения» или открой проект прошивки.")) return;
        return runShellTask("Прошивка по OSDP", flashOsdpCmd(cfg), cfg);
      })
    ),

    vscode.commands.registerCommand(
      "vg015Tools.flashBootloader",
      withCfg(async (cfg) => {
        if (!cfg.gdbExe) {
          void vscode.window.showErrorMessage(
            "workproject.gdbExe пуст — установи SDK или укажи путь к gdb"
          );
          return;
        }
        if (!requireDir(cfg, "bootloader", "Сборка загрузчика возможна только в проекте прошивки.")) return;
        const buildExit = await runShellTaskAndWait("Сборка загрузчика", buildBootloaderCmd(cfg), cfg);
        if (buildExit !== 0) return; /* ошибка уже показана обработчиком onDidEndTaskProcess */
        if (!(await ensureOpenOcd(cfg))) return;
        await runProcessTask("Прошивка загрузчика", cfg.gdbExe, gdbFlashBootloaderArgs(cfg), cfg);
      })
    ),

    vscode.commands.registerCommand(
      "vg015Tools.openocdToggle",
      withCfg(async (cfg) => {
        if (await portOpen(3333)) {
          const exec = vscode.tasks.taskExecutions.find(
            (e) => e.task.name === "openocd"
          );
          if (exec) {
            exec.terminate();
            void vscode.window.showInformationMessage("OpenOCD остановлен");
          } else {
            void vscode.window.showWarningMessage(
              "Порт 3333 занят, но задача openocd не наша — останови вручную"
            );
          }
        } else {
          await runShellTask("openocd", openocdCmd(cfg), cfg);
        }
      })
    ),

    vscode.commands.registerCommand("vg015Tools.installSdk", () =>
      vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "Установка SDK НИИЭТ",
          cancellable: true,
        },
        async (progress, token) => {
          try {
            await installSdk({
              report: (msg) => progress.report({ message: msg }),
              cancelled: () => token.isCancellationRequested,
            });
            tree.refresh();
            void vscode.window.showInformationMessage(
              "SDK установлен. Перезапусти VS Code, чтобы окружение увидело переменные."
            );
          } catch (err) {
            void vscode.window.showErrorMessage(
              `Установка SDK: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      )
    ),

    vscode.commands.registerCommand("vg015Tools.editSetting", async (key: string) => {
      const own = vscode.workspace.getConfiguration("vg015-tools");
      if (key === "buildBeforeFlash") {
        await own.update(key, !own.get(key, true), vscode.ConfigurationTarget.Workspace);
        tree.refresh();
      }
    }),

    vscode.commands.registerCommand("vg015Tools.initWorkspace", async () => {
      if (!vscode.workspace.workspaceFolders?.length) {
        void vscode.window.showErrorMessage("Открой папку проекта (workspace) сначала");
        return;
      }
      await writeWorkprojectDefaults();
      tree.refresh();
      void vscode.window.showInformationMessage(
        "workproject-настройки созданы в .vscode/settings.json. Установи SDK, если ещё не стоит."
      );
    }),

    vscode.commands.registerCommand("vg015Tools.newProject", () => createProject(tree)),

    vscode.commands.registerCommand("vg015Tools.selectProject", async () => {
      const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!root) {
        void vscode.window.showErrorMessage("Открой папку (workspace) сначала");
        return;
      }
      const CREATE = "➕ Создать проект…";
      const projects = listProjects(root);
      const pick = await vscode.window.showQuickPick([...projects, CREATE], {
        placeHolder: "Активный проект",
      });
      if (!pick) return;
      if (pick === CREATE) {
        await createProject(tree);
        return;
      }
      const own = vscode.workspace.getConfiguration("vg015-tools");
      await own.update("appDir", pick, vscode.ConfigurationTarget.Workspace);
      await own.update("appName", pick, vscode.ConfigurationTarget.Workspace);
      tree.refresh();
    }),

    vscode.commands.registerCommand(
      "vg015Tools.flashBundledBootloader",
      withCfg(async (cfg) => {
        if (!cfg.gdbExe) {
          void vscode.window.showErrorMessage(
            "workproject.gdbExe пуст — установи SDK или укажи путь к gdb"
          );
          return;
        }
        const elf = path.join(extensionRoot(), "templates", "bootloader.elf");
        if (!fs.existsSync(elf)) {
          void vscode.window.showErrorMessage("В расширении нет templates/bootloader.elf");
          return;
        }
        if (!(await ensureOpenOcd(cfg))) return;
        await runProcessTask("Прошивка встроенного загрузчика", cfg.gdbExe, gdbFlashElfArgs(elf), cfg);
      })
    ),

    /* код возврата задач + автообновление дерева */
    vscode.tasks.onDidEndTaskProcess((e) => {
      if (e.execution.task.source !== "vg015-tools") return;
      if (e.exitCode !== undefined && e.exitCode !== 0 && e.execution.task.name !== "openocd") {
        void vscode.window.showErrorMessage(
          `«${e.execution.task.name}» завершилась с кодом ${e.exitCode}`
        );
      }
      tree.refresh();
    }),

    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("vg015-tools") || e.affectsConfiguration("workproject")) {
        tree.refresh();
      }
    })
  );
}

export function deactivate(): void {}
