import * as path from "path";
import * as fs from "fs";
import * as vscode from "vscode";
import { readConfig, extensionRoot } from "./config";
import { sdkInstalled } from "./sdk";
import { isProject } from "./projects";

interface ActionDef {
  label: string;
  icon: string;
  command: string;
  group: "Сборка" | "Прошивка" | "Сервис";
  needsSdk: boolean;
  needsProject: boolean;
}

const GROUP_ORDER: ActionDef["group"][] = ["Сборка", "Прошивка"];

const ACTIONS: ActionDef[] = [
  { label: "Собрать приложение", icon: "tools", command: "vg015Tools.buildApp", group: "Сборка", needsSdk: true, needsProject: true },
  { label: "Через загрузчик", icon: "arrow-up", command: "vg015Tools.flashBoot", group: "Прошивка", needsSdk: true, needsProject: true },
  { label: "По OSDP", icon: "radio-tower", command: "vg015Tools.flashOsdp", group: "Прошивка", needsSdk: true, needsProject: true },
  { label: "Встроенный загрузчик", icon: "package", command: "vg015Tools.flashBundledBootloader", group: "Прошивка", needsSdk: true, needsProject: false },
  { label: "Установить / обновить SDK", icon: "cloud-download", command: "vg015Tools.installSdk", group: "Сервис", needsSdk: false, needsProject: false },
  { label: "OpenOCD: старт / стоп", icon: "plug", command: "vg015Tools.openocdToggle", group: "Сервис", needsSdk: true, needsProject: false },
];

/* Пресеты интерфейса OpenOCD для строки настройки. cfg — значение
 * workproject.openocdInterfaceCfg относительно OPENOCD_SCRIPTS_ROOT. */
export const INTERFACES: { label: string; cfg: string }[] = [
  { label: "jlink", cfg: "./interface/jlink.cfg" },
  { label: "onboard_ftdi", cfg: "./interface/onboard_ftdi.cfg" },
];

class Node extends vscode.TreeItem {
  children: Node[] = [];
}

export class Vg015Tree implements vscode.TreeDataProvider<Node> {
  private emitter = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;

  refresh(): void {
    this.emitter.fire(undefined);
  }

  getTreeItem(n: Node): vscode.TreeItem {
    return n;
  }

  getChildren(n?: Node): Node[] {
    if (n) return n.children;

    const cfg = readConfig();
    if (!cfg) {
      const hint = new Node(
        "Workspace не настроен: нет workproject.* в settings.json"
      );
      hint.iconPath = new vscode.ThemeIcon("warning");
      const init = new Node("Создать настройки workproject");
      init.iconPath = new vscode.ThemeIcon("gear");
      init.command = {
        command: "vg015Tools.initWorkspace",
        title: "Создать настройки workproject",
      };
      return [hint, init];
    }

    const installed = sdkInstalled();
    const own = vscode.workspace.getConfiguration("vg015-tools");
    const appDir = own.get<string>("appDir", "");
    const projectExists = !!appDir && isProject(cfg.workspaceFolder, appDir);

    /* Строка активного проекта — точка входа в выбор/создание проекта. */
    const projectRow = new Node(`Проект: ${projectExists ? appDir : "не выбран"}`);
    projectRow.iconPath = new vscode.ThemeIcon(projectExists ? "folder-active" : "folder");
    projectRow.command = {
      command: "vg015Tools.selectProject",
      title: "Выбрать проект",
    };

    const status = new Node(`SDK: ${installed ? "установлен" : "не найден"}`);
    status.iconPath = new vscode.ThemeIcon(installed ? "check" : "circle-slash");

    /* Группы действий с фильтром видимости: SDK-зависимые скрыты без SDK,
     * проектные — без активного проекта. Пустая группа не рендерится. */
    const groups: Node[] = [];
    for (const g of GROUP_ORDER) {
      const visible = ACTIONS.filter(
        (a) => a.group === g && (installed || !a.needsSdk) && (projectExists || !a.needsProject)
      );
      if (!visible.length) continue;
      const groupNode = new Node(g, vscode.TreeItemCollapsibleState.Expanded);
      groupNode.children = visible.map((a) => {
        const item = new Node(a.label);
        item.iconPath = new vscode.ThemeIcon(a.icon);
        item.command = { command: a.command, title: a.label };
        return item;
      });
      groups.push(groupNode);
    }

    /* Настройки: остался только тумблер «Собирать перед прошивкой». */
    const settings = new Node("Настройки", vscode.TreeItemCollapsibleState.Expanded);
    const buildBefore = own.get("buildBeforeFlash", true);
    const toggle = new Node(`Собирать перед прошивкой: ${buildBefore ? "вкл" : "выкл"}`);
    toggle.iconPath = new vscode.ThemeIcon("settings-gear");
    toggle.command = {
      command: "vg015Tools.editSetting",
      title: "Собирать перед прошивкой",
      arguments: ["buildBeforeFlash"],
    };
    /* Интерфейс OpenOCD: показываем имя пресета по текущему cfg, иначе сырой путь. */
    const ifaceCfg = cfg.openocdInterfaceCfg;
    const ifaceLabel = INTERFACES.find((i) => i.cfg === ifaceCfg)?.label ?? ifaceCfg;
    const iface = new Node(`Интерфейс OpenOCD: ${ifaceLabel}`);
    iface.iconPath = new vscode.ThemeIcon("plug");
    iface.command = {
      command: "vg015Tools.selectInterface",
      title: "Интерфейс OpenOCD",
    };
    settings.children = [toggle, iface];

    /* Сервис: строка «Скрипты» с индикатором дрейфа от встроенных. */
    const src = cfg.scripts.source;
    const srcLabel =
      src === "workspace" ? "workspace" : src === "bundled" ? "встроенные" : "смешанные";
    let drift = "";
    if (src !== "bundled") {
      try {
        const pairs: [string, string][] = [
          [cfg.scripts.runMakePs1, "run_make.ps1"],
          [cfg.scripts.runOpenocdPs1, "run_openocd.ps1"],
          [cfg.scripts.bootPy, "boot.py"],
          [cfg.scripts.osdpFtPy, "osdp_filetransfer.py"],
        ];
        for (const [used, bundledName] of pairs) {
          const bundled = path.join(extensionRoot(), "scripts", bundledName);
          if (
            used !== bundled &&
            fs.existsSync(bundled) &&
            !fs.readFileSync(used).equals(fs.readFileSync(bundled))
          ) {
            drift = " · отличаются от встроенных";
            break;
          }
        }
      } catch {
        /* нечитаемый файл — не валим панель */
      }
    }
    const scriptsNode = new Node(`Скрипты: ${srcLabel}${drift}`);
    scriptsNode.iconPath = new vscode.ThemeIcon("file-code");

    /* Сервис: SDK-действия + строка «Скрипты». Группа «Сервис» не в GROUP_ORDER,
     * собираем её действия напрямую из ACTIONS тем же фильтром видимости. */
    const service = new Node("Сервис", vscode.TreeItemCollapsibleState.Expanded);
    const serviceActions = ACTIONS.filter(
      (a) => a.group === "Сервис" && (installed || !a.needsSdk) && (projectExists || !a.needsProject)
    ).map((a) => {
      const item = new Node(a.label);
      item.iconPath = new vscode.ThemeIcon(a.icon);
      item.command = { command: a.command, title: a.label };
      return item;
    });
    service.children = [...serviceActions, scriptsNode];

    return [projectRow, status, ...groups, settings, service];
  }
}
