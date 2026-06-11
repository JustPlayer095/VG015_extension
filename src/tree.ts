import * as vscode from "vscode";
import { readConfig } from "./config";
import { sdkInstalled } from "./sdk";

interface ActionDef {
  label: string;
  icon: string;
  command: string;
  needsSdk: boolean;
}

const ACTIONS: ActionDef[] = [
  { label: "Установить / обновить SDK", icon: "cloud-download", command: "vg015Tools.installSdk", needsSdk: false },
  { label: "Собрать приложение", icon: "tools", command: "vg015Tools.buildApp", needsSdk: true },
  { label: "Прошить через загрузчик", icon: "arrow-up", command: "vg015Tools.flashBoot", needsSdk: true },
  { label: "Прошить по OSDP", icon: "radio-tower", command: "vg015Tools.flashOsdp", needsSdk: true },
  { label: "Собрать и прошить загрузчик", icon: "circuit-board", command: "vg015Tools.flashBootloader", needsSdk: true },
  { label: "OpenOCD: старт / стоп", icon: "plug", command: "vg015Tools.openocdToggle", needsSdk: true },
];

type SettingKey = "appDir" | "appName" | "buildBeforeFlash";

const SETTINGS: { key: SettingKey; label: string }[] = [
  { key: "appDir", label: "Папка приложения" },
  { key: "appName", label: "Имя бинаря" },
  { key: "buildBeforeFlash", label: "Собирать перед прошивкой" },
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

    const actions = new Node("Действия", vscode.TreeItemCollapsibleState.Expanded);
    actions.children = ACTIONS.filter((a) => installed || !a.needsSdk).map(
      (a) => {
        const item = new Node(a.label);
        item.iconPath = new vscode.ThemeIcon(a.icon);
        item.command = { command: a.command, title: a.label };
        return item;
      }
    );

    const own = vscode.workspace.getConfiguration("vg015-tools");
    const settings = new Node("Настройки", vscode.TreeItemCollapsibleState.Expanded);
    settings.children = SETTINGS.map((s) => {
      const value = own.get(s.key);
      const item = new Node(`${s.label}: ${value}`);
      item.iconPath = new vscode.ThemeIcon("settings-gear");
      item.command = {
        command: "vg015Tools.editSetting",
        title: s.label,
        arguments: [s.key],
      };
      return item;
    });

    const status = new Node(
      `SDK: ${installed ? "установлен" : "не найден"}`,
      vscode.TreeItemCollapsibleState.None
    );
    status.iconPath = new vscode.ThemeIcon(installed ? "check" : "circle-slash");

    return [actions, settings, status];
  }
}
