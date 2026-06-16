# Panel Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Переделать панель VG015 Tools: активный проект через селектор (мультипроект), скрытие «Создать проект» когда проект есть, действия по группам.

**Architecture:** Новый чистый модуль `projects.ts` (детект проектов по makefile+main.c) под юнит-тесты. `tree.ts` переписывает `getChildren` под строку проекта + группы действий с фильтрами видимости. `extension.ts` получает команду `selectProject` (QuickPick) и рефакторит `newProject` в переиспользуемую функцию.

**Tech Stack:** TypeScript, VS Code Extension API, vitest, esbuild.

Спека: `docs/superpowers/specs/2026-06-16-panel-redesign-design.md`

---

## File Structure

- **Create** `src/projects.ts` — чистый модуль: `listProjects(wsRoot)`, `isProject(wsRoot, name)`. Без `vscode`.
- **Create** `src/projects.test.ts` — vitest на временной FS.
- **Modify** `src/tree.ts` — строка проекта, группы действий, фильтры, сокращённый `SETTINGS`.
- **Modify** `src/extension.ts` — команда `selectProject`, рефактор `newProject`, чистка `editSetting`.
- **Modify** `package.json` — регистрация команды `vg015Tools.selectProject`.

---

## Task 1: Модуль определения проектов

**Files:**
- Create: `src/projects.ts`
- Test: `src/projects.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { isProject, listProjects } from "./projects";

const tmp = path.join(os.tmpdir(), `vg015-projects-test-${process.pid}`);

function mkProject(root: string, name: string): void {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "makefile"), "all:");
  fs.writeFileSync(path.join(dir, "main.c"), "int main(){}");
}

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("projects", () => {
  it("listProjects находит папки с makefile+main.c, сортирует, исключает bootloader", () => {
    fs.mkdirSync(tmp, { recursive: true });
    mkProject(tmp, "sensor");
    mkProject(tmp, "motor");
    mkProject(tmp, "bootloader");
    fs.mkdirSync(path.join(tmp, "empty"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "loose.txt"), "x");
    expect(listProjects(tmp)).toEqual(["motor", "sensor"]);
  });

  it("isProject требует оба маркера", () => {
    fs.mkdirSync(tmp, { recursive: true });
    mkProject(tmp, "ok");
    fs.mkdirSync(path.join(tmp, "half"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "half", "makefile"), "all:");
    expect(isProject(tmp, "ok")).toBe(true);
    expect(isProject(tmp, "half")).toBe(false);
    expect(isProject(tmp, "missing")).toBe(false);
  });

  it("listProjects на несуществующем пути возвращает []", () => {
    expect(listProjects(path.join(tmp, "nope"))).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/projects.test.ts`
Expected: FAIL — `Cannot find module './projects'`.

- [ ] **Step 3: Write minimal implementation**

```ts
import * as fs from "fs";
import * as path from "path";

/* Детект проектов прошивки. Чистый модуль — без vscode, под юнит-тесты. */

const MARKERS = ["makefile", "main.c"];
const EXCLUDE = new Set(["bootloader"]);

export function isProject(wsRoot: string, name: string): boolean {
  const dir = path.join(wsRoot, name);
  return MARKERS.every((m) => fs.existsSync(path.join(dir, m)));
}

/* Имена подпапок верхнего уровня wsRoot, где есть makefile + main.c.
 * bootloader исключён (служебная папка). Нечитаемый путь -> []. */
export function listProjects(wsRoot: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(wsRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory() && !EXCLUDE.has(e.name) && isProject(wsRoot, e.name))
    .map((e) => e.name)
    .sort();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/projects.test.ts`
Expected: PASS — 3 теста.

- [ ] **Step 5: Commit**

```bash
git add src/projects.ts src/projects.test.ts
git commit -m "feat: project detection module (makefile+main.c marker)"
```

---

## Task 2: Группы действий и строка проекта в дереве

**Files:**
- Modify: `src/tree.ts`

Полностью заменить содержимое `src/tree.ts`. Текущая структура (`ACTIONS`,
`SETTINGS`, плоские секции) переписывается на: строку «Проект», группы действий
с полем `group`, статус SDK, секцию «Настройки» (только тумблер), секцию
«Сервис» (SDK + строка «Скрипты»).

- [ ] **Step 1: Заменить заголовок и определения действий**

В начале файла, после импортов, заменить блок `interface ActionDef` …
`const SETTINGS` целиком на:

```ts
import { isProject } from "./projects";

interface ActionDef {
  label: string;
  icon: string;
  command: string;
  group: "Сборка" | "Прошивка" | "Отладка" | "Сервис";
  needsSdk: boolean;
  needsProject: boolean;
}

const GROUP_ORDER: ActionDef["group"][] = ["Сборка", "Прошивка", "Отладка", "Сервис"];

const ACTIONS: ActionDef[] = [
  { label: "Собрать приложение", icon: "tools", command: "vg015Tools.buildApp", group: "Сборка", needsSdk: true, needsProject: true },
  { label: "Через загрузчик", icon: "arrow-up", command: "vg015Tools.flashBoot", group: "Прошивка", needsSdk: true, needsProject: true },
  { label: "По OSDP", icon: "radio-tower", command: "vg015Tools.flashOsdp", group: "Прошивка", needsSdk: true, needsProject: true },
  { label: "Встроенный загрузчик", icon: "package", command: "vg015Tools.flashBundledBootloader", group: "Прошивка", needsSdk: true, needsProject: false },
  { label: "Собрать и прошить загрузчик", icon: "circuit-board", command: "vg015Tools.flashBootloader", group: "Отладка", needsSdk: true, needsProject: false },
  { label: "OpenOCD: старт / стоп", icon: "plug", command: "vg015Tools.openocdToggle", group: "Отладка", needsSdk: true, needsProject: false },
  { label: "Установить / обновить SDK", icon: "cloud-download", command: "vg015Tools.installSdk", group: "Сервис", needsSdk: false, needsProject: false },
];
```

Примечание: import `isProject` добавляется к существующим импортам (не дублируй
строку import, если редактор ругается — помести рядом с `import { readConfig … }`).

- [ ] **Step 2: Переписать тело `getChildren` (ветка без `n`)**

Заменить блок от `const installed = sdkInstalled();` до `return [actions, settings, status, scriptsNode];`
на следующий код (ветка `if (n) return n.children;` и блок `if (!cfg)` остаются без изменений):

```ts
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
    settings.children = [toggle];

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

    const service = new Node("Сервис", vscode.TreeItemCollapsibleState.Expanded);
    const sdkAction = groups.find((g) => g.label === "Сервис");
    /* SDK-действие уже попало в groups как «Сервис»; переносим его детей сюда
     * вместе со строкой «Скрипты», а отдельную группу «Сервис» убираем. */
    const serviceActions = sdkAction ? sdkAction.children : [];
    service.children = [...serviceActions, scriptsNode];
    const actionGroups = groups.filter((g) => g.label !== "Сервис");

    return [projectRow, status, ...actionGroups, settings, service];
```

- [ ] **Step 3: Build to verify it compiles**

Run: `npm run build`
Expected: esbuild завершается без ошибок TypeScript.

- [ ] **Step 4: Run existing tests**

Run: `npx vitest run`
Expected: PASS — старые тесты + projects.test.ts. (tree.ts юнит-тестами не покрыт; проверка компиляцией.)

- [ ] **Step 5: Commit**

```bash
git add src/tree.ts
git commit -m "feat: project row + grouped actions in tree panel"
```

---

## Task 3: Команда выбора проекта и рефактор newProject

**Files:**
- Modify: `src/extension.ts`
- Modify: `package.json`

- [ ] **Step 1: Вынести тело newProject в переиспользуемую функцию**

В `src/extension.ts` добавить функцию перед `export function activate` (после
`gdbFlashElfArgs`). Это тело текущего обработчика `newProject` без изменения
логики, плюс возврат имени:

```ts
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
```

- [ ] **Step 2: Переписать обработчик newProject на вызов createProject**

Заменить весь блок `vscode.commands.registerCommand("vg015Tools.newProject", async () => { … })`
(строки тела до закрывающей `}),`) на:

```ts
    vscode.commands.registerCommand("vg015Tools.newProject", () => createProject(tree)),
```

- [ ] **Step 3: Добавить команду selectProject**

Сразу после регистрации `newProject` добавить:

```ts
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
```

- [ ] **Step 4: Добавить импорт listProjects**

В блок импортов `src/extension.ts` к строке
`import { isValidProjectName, scaffoldProject } from "./scaffold";` добавить
рядом:

```ts
import { listProjects } from "./projects";
```

- [ ] **Step 5: Почистить editSetting от appDir/appName**

Обработчик `vg015Tools.editSetting` сейчас умеет править любой ключ. После
редизайна из дерева приходит только `buildBeforeFlash`. Упростить тело до
тумблера (заменить весь обработчик `editSetting`):

```ts
    vscode.commands.registerCommand("vg015Tools.editSetting", async (key: string) => {
      const own = vscode.workspace.getConfiguration("vg015-tools");
      if (key === "buildBeforeFlash") {
        await own.update(key, !own.get(key, true), vscode.ConfigurationTarget.Workspace);
        tree.refresh();
      }
    }),
```

- [ ] **Step 6: Зарегистрировать команду в package.json**

В `contributes.commands` добавить элемент:

```json
      { "command": "vg015Tools.selectProject", "title": "VG015: Выбрать проект" },
```

- [ ] **Step 7: Build to verify it compiles**

Run: `npm run build`
Expected: без ошибок.

- [ ] **Step 8: Run all tests**

Run: `npx vitest run`
Expected: PASS — все тесты зелёные.

- [ ] **Step 9: Commit**

```bash
git add src/extension.ts package.json
git commit -m "feat: selectProject QuickPick, refactor newProject, slim editSetting"
```

---

## Task 4: Ручная проверка в dev-хосте

**Files:** нет (ручная проверка).

- [ ] **Step 1: Запустить dev-хост**

Run: F5 в VS Code (конфиг запуска уже есть, коммит `80c0f06`).
Открыть тестовый workspace без `.vscode/settings.json` от workproject.

- [ ] **Step 2: Проверить чек-лист**

- [ ] Нет настроек workproject → подсказка + «Создать настройки workproject».
- [ ] После init без SDK: видны «Проект: не выбран», группа «Сервис» (SDK).
      Группы «Сборка»/«Прошивка»/«Отладка» скрыты (нет проекта).
- [ ] Создать 2 проекта через строку «Проект» → «➕ Создать проект…».
- [ ] Строка «Проект» → QuickPick показывает оба проекта; переключение меняет
      `Проект: <имя>` и таргет сборки.
- [ ] С активным проектом, но без SDK — действия сборки/прошивки скрыты
      (needsSdk). Со стоящим SDK — появляются, разнесены по группам.
- [ ] Тумблер «Собирать перед прошивкой» переключается.

- [ ] **Step 3: Commit (если были фиксы)**

```bash
git add -A
git commit -m "fix: panel redesign manual-test fixes"
```

---

## Self-Review

**Spec coverage:**
- п.1 (скрыть «Создать проект») → Task 2 (убран из ACTIONS), Task 3 (QuickPick).
- п.2-B (селектор проекта, скрыт appName) → Task 1 (детект), Task 2 (строка
  проекта), Task 3 (selectProject пишет appDir+appName).
- п.3 (группы действий) → Task 2 (GROUP_ORDER, фильтры).
- Мультипроект → Task 1 `listProjects` + Task 3 QuickPick.
- Обработка ошибок (нет workspace, нечитаемая папка → []) → Task 1, Task 3.
- Тесты → Task 1 (projects.test.ts), Task 4 (ручная проверка дерева/команд).
- п.4 (webview) — вне скоупа спеки, в плане отсутствует намеренно.

**Type consistency:** `ActionDef.group` ∈ GROUP_ORDER; `isProject`/`listProjects`
сигнатуры совпадают между Task 1, 2, 3. `createProject(tree)` возвращает
`Promise<string | undefined>`, вызовы не используют возврат (ок).

**Placeholder scan:** код приведён полностью в каждом шаге, заглушек нет.
