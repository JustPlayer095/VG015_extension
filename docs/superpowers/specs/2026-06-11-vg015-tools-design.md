# Дизайн: VS Code расширение vg015-tools

Дата: 2026-06-11
Статус: одобрен

## Проблема

Рабочий цикл прошивки vg015 живёт в tasks.json: каждый запуск — палитра задач,
поиск нужной, затем до трёх promptString-вопросов (папка проекта, имя бинаря,
собирать ли перед прошивкой). Установка SDK — вендорское расширение
niiet-aspect с сырой реализацией (zip в память, без прогресса, команды в
терминал без проверки результата).

## Решение

Отдельное VS Code-расширение (репозиторий `C:\_WORKSPACE\vg015-tools`,
TypeScript + esbuild, установка VSIX). Боковая панель в Activity Bar
(вариант B, codicons, без эмодзи): действия в один клик, настройки кликом,
никаких промптов. Действия исполняются через `vscode.tasks.executeTask` теми
же командами, что нынешний tasks.json — скрипты остаются в workspace,
расширение их только вызывает.

Расширение универсально: работает в любом workspace, где есть настройки
`workproject.*` и папка `tools/`; жёстких путей в коде нет.

## Панель

```
VG015 TOOLS
  ДЕЙСТВИЯ
    $(cloud-download)  Установить / обновить SDK     (если SDK не найден — только это)
    $(tools)           Собрать приложение
    $(arrow-up)        Прошить через загрузчик
    $(radio-tower)     Прошить по OSDP
    $(circuit-board)   Собрать и прошить загрузчик
    $(plug)            OpenOCD: старт / стоп
  НАСТРОЙКИ
    Папка приложения: vg015            (клик -> ввод)
    Имя бинаря: vg015                  (клик -> ввод)
    Собирать перед прошивкой: да       (клик -> переключение)
    Порт OSDP: auto / Адрес PD: 1      (клик -> ввод)
  СТАТУС
    SDK: установлен | не найден        (проверка ключевых exe)
```

## Структура

```
vg015-tools/
  package.json      манифест: viewsContainer, view, команды, настройки vg015-tools.*
  src/extension.ts  activate: регистрация дерева и команд
  src/tree.ts       TreeDataProvider: секции Действия / Настройки / Статус
  src/actions.ts    сборка vscode.Task для каждого действия
  src/config.ts     чтение workproject.* + vg015-tools.*, разворачивание
                    ${env:...} и ${workspaceFolder} вручную
  src/sdk.ts        установка SDK: скачивание, распаковка, env, статус
  esbuild.js, tsconfig.json, .vscodeignore, README.md
```

## Действия

Каждое действие = `vscode.Task` c `ShellExecution`, команды идентичны
tasks.json из WORKPROJECT:

| Действие | Команда |
|---|---|
| Собрать приложение | `tools/run_make.ps1 -WorkingDirectory <ws>/<appDir>` |
| Прошить через загрузчик | [make при включённой настройке] + `python bootloader/boot.py --port <bootPort> --bin <appDir>/build/<appName>.bin --baud <bootBaud> --timeout <bootTimeout>` |
| Прошить по OSDP | [make] + `python tools/osdp_filetransfer.py --port <osdpPort> --baud <osdpBaud> --addr <osdpAddr> --frag <osdpFrag> <bin>` |
| Собрать и прошить загрузчик | make в bootloader/ + gdb batch (reset halt, load, reset run) через OpenOCD |
| OpenOCD старт/стоп | `tools/run_openocd.ps1` фоновой задачей / завершение процесса |

Перед gdb-заливкой — проверка TCP 3333; OpenOCD не запущен — стартуем и ждём
готовности (аналог background-задачи `start-openocd`).

Параметры берутся из `workproject.*` (существующие ключи, ноль миграции) и
настроек расширения `vg015-tools.*` (appDir, appName, buildBeforeFlash —
бывшие промпты). Значения вида `${env:GDB_EXE}` и `${workspaceFolder}`
разворачивает `config.ts` (API VS Code этого не делает).

## Установка SDK (src/sdk.ts)

Источник — gitflic.ru/niiet (как у вендорского niiet-aspect), в
`~/.niiet_aspect/<имя>`:

- `riscv_gcc_windows` — компилятор;
- `riscv_kit_windows` — make + openocd + скрипты;
- `k1921vg015_sdk` — SVD, заголовки, примеры.

Zip-эндпоинт `https://gitflic.ru/project/niiet/<repo>/file/downloadAll?branch=master&format=zip`
(точные URL сверить пробным скачиванием при реализации).

Отличия от вендорской реализации (их недостатки не повторять):

- скачивание потоком на диск, не в память;
- `vscode.window.withProgress` с отменой;
- после распаковки проверка ключевых файлов (gdb, make, openocd, gcc);
- ошибки — нотификацией с причиной, не молчаливый терминал;
- никаких `path.resolve` по URL.

После установки расширение прописывает User-переменные окружения:
`MAKE_EXE`, `COMPILER_PATH`, `OPENOCD_EXE`, `OPENOCD_SCRIPTS_ROOT`,
`GDB_EXE`, `OBJCOPY_EXE` — на стандартные пути в `~/.niiet_aspect`
(замена интерактивного `setup_toolchain_env.ps1`). Предупредить о
необходимости перезапуска VS Code после смены переменных.

Статус «SDK установлен» = существуют exe по путям из env/настроек.

## Ошибки

- Код возврата задачи != 0 -> `showErrorMessage` с именем действия.
- Нет `workproject.*` в workspace -> панель показывает подсказку настройки
  вместо действий.
- SDK не найден -> действия прошивки скрыты, доступна установка SDK.

## Встроенные скрипты (дополнение 2026-06-11)

VSIX несёт копии четырёх скриптов проекта в `scripts/`: `run_make.ps1`,
`run_openocd.ps1`, `boot.py`, `osdp_filetransfer.py`. Правило приоритета:
скрипт из workspace (`tools/`, `bootloader/`) — источник правды; нет в
workspace — используется встроенная копия. Пути резолвятся при чтении
конфига (чистая функция `resolveScripts(wsRoot, extRoot, exists)`),
ToolsConfig получает готовые пути: `runMakePs1`, `runOpenocdPs1`, `bootPy`,
`osdpFtPy`.

Индикация в панели (строка статуса «Скрипты»): `workspace` / `встроенные` /
`смешанные`; если workspace-скрипт отличается по содержимому от встроенного —
пометка «отличаются от встроенных» (сигнал обновить VSIX при изменении
скриптов в репе прошивки). Без всплывающих окон.

Создание workproject-настроек: ключи зарегистрированы в манифесте
(contributes.configuration, секция workproject) — без этого VS Code
запрещает запись через API.

## Создание проекта и встроенный загрузчик (дополнение 2026-06-11, №2)

VSIX несёт `templates/`:
- `skeleton/` — минимальный рабочий проект: `makefile` (копия проверенного
  vg015/makefile: wildcard-исходники, дефайны SYSCLK/RETARGET, mkdir для
  Windows, линк под загрузчик `k1921vg015_flash_bl.ld`), `main.c`
  (SystemInit + пустой цикл), `device/` и `plib/` (чиповый слой из репы
  прошивки — связка с загрузчиком и ldscript проверена);
- `bootloader.elf` — собранный загрузчик для JTAG-прошивки чистого чипа.

Действия в панели:
- «Создать проект» (доступно всегда): имя через inputBox (латиница, цифры,
  -_), папка `<workspace>/<имя>` (отказ, если существует), копирование
  skeleton, установка vg015-tools.appDir/appName = имя, дозапись
  workproject-дефолтов при отсутствии, refresh.
- «Прошить встроенный загрузчик» (требует SDK): ensureOpenOcd + gdb batch
  load `templates/bootloader.elf` — оживление чистого чипа без сборки.

## Вне объёма (потом)

Прогресс-бар OSDP-заливки, UART-монитор, публикация в Marketplace,
внешний вид/полировка панели.

## Проверка

1. F5 (Extension Development Host) на WORKPROJECT: все действия, переключение
   настроек, статус SDK.
2. `vsce package` -> установка VSIX -> повтор сценариев.
3. Установка SDK: переименовать `~/.niiet_aspect` -> кнопка -> скачивание,
   распаковка, env, статус «установлен» -> вернуть.
4. Сборка и прошивка реального железа — пользователь.
