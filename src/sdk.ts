import * as fs from "fs";
import * as https from "https";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import AdmZip = require("adm-zip");

/* Установка SDK НИИЭТ: качаем zip-срезы реп с gitflic потоком на диск,
 * распаковываем, прописываем User env. URL как у вендорского niiet-aspect.
 * Прогресс/отмена и нотификации — у вызывающего (extension.ts). */

export interface SdkComponent {
  repo: string;    /* репозиторий gitflic */
  branch: string;  /* ветка со срезом компонента */
  dir: string;     /* папка в ~/.niiet_aspect */
  /* файл, существование которого означает "компонент установлен" */
  probe: string;
}

export const SDK_COMPONENTS: SdkComponent[] = [
  { repo: "vscode_toolkit", branch: "riscv_gcc_windows", dir: "riscv_gcc_windows", probe: "bin/riscv64-unknown-elf-gdb.exe" },
  { repo: "vscode_toolkit", branch: "riscv_kit_windows", dir: "riscv_kit_windows", probe: "bin/make.exe" },
  { repo: "k1921vg015_sdk", branch: "master", dir: "k1921vg015_sdk", probe: "tools/svd/K1921VG015.svd" },
];

export function sdkZipUrl(repo: string, branch = "master"): string {
  return `https://gitflic.ru/project/niiet/${repo}/file/downloadAll?branch=${branch}&format=zip`;
}

export function sdkRoot(): string {
  return path.join(os.homedir(), ".niiet_aspect");
}

export function sdkEnvVars(root: string): Record<string, string> {
  /* Форвард-слэши: пути уходят в makefile через busybox sh, который
   * съедает '\' как escape. gcc/make/openocd/cpptools понимают '/'. */
  const fwd = (p: string) => p.replace(/\\/g, "/");
  const kit = path.join(root, "riscv_kit_windows");
  const gcc = path.join(root, "riscv_gcc_windows");
  return {
    MAKE_EXE: fwd(path.join(kit, "bin", "make.exe")),
    COMPILER_PATH: fwd(path.join(gcc, "bin")),
    OPENOCD_EXE: fwd(path.join(kit, "bin", "openocd.exe")),
    OPENOCD_SCRIPTS_ROOT: fwd(kit),
    GDB_EXE: fwd(path.join(gcc, "bin", "riscv64-unknown-elf-gdb.exe")),
    OBJCOPY_EXE: fwd(path.join(gcc, "bin", "riscv64-unknown-elf-objcopy.exe")),
  };
}

export function sdkInstalled(root = sdkRoot()): boolean {
  return SDK_COMPONENTS.every((c) =>
    fs.existsSync(path.join(root, c.dir, c.probe))
  );
}

/* Скачивание потоком на диск с поддержкой redirect (gitflic отдаёт 302). */
export function downloadToFile(
  url: string,
  dest: string,
  onBytes?: (n: number) => void,
  redirectsLeft = 5
): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    /* закрыть хендл ДО удаления файла — иначе на Windows ловим EBUSY */
    const discard = (after: () => void) => {
      file.close(() => {
        fs.rmSync(dest, { force: true });
        after();
      });
    };
    https
      /* gitflic отвечает 401 на запросы без User-Agent */
      .get(url, { headers: { "User-Agent": "vg015-tools" } }, (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          const loc = res.headers.location;
          res.resume();
          if (redirectsLeft === 0) {
            return discard(() => reject(new Error("Too many redirects")));
          }
          return discard(() =>
            resolve(downloadToFile(loc, dest, onBytes, redirectsLeft - 1))
          );
        }
        if (res.statusCode !== 200) {
          res.resume();
          return discard(() => reject(new Error(`HTTP ${res.statusCode} for ${url}`)));
        }
        res.on("data", (chunk: Buffer) => onBytes?.(chunk.length));
        file.on("error", (err) => discard(() => reject(err)));
        res.pipe(file);
        file.on("finish", () => file.close(() => resolve()));
      })
      .on("error", (err) => {
        discard(() => reject(err));
      });
  });
}

export function unzipTo(zipFile: string, targetDir: string): void {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });
  new AdmZip(zipFile).extractAllTo(targetDir, true);
  /* gitflic может обернуть содержимое в одну корневую папку — поднимаем */
  const entries = fs.readdirSync(targetDir);
  if (entries.length === 1) {
    const onlyDir = path.join(targetDir, entries[0]);
    if (fs.statSync(onlyDir).isDirectory()) {
      for (const name of fs.readdirSync(onlyDir)) {
        fs.renameSync(path.join(onlyDir, name), path.join(targetDir, name));
      }
      fs.rmdirSync(onlyDir);
    }
  }
}

/* User-scope env через PowerShell — переживает перезапуск. */
export function persistEnvVars(vars: Record<string, string>): void {
  const esc = (s: string) => s.replace(/'/g, "''");
  const cmds = Object.entries(vars)
    .map(([k, v]) => `[Environment]::SetEnvironmentVariable('${esc(k)}','${esc(v)}','User')`)
    .join("; ");
  const r = spawnSync("powershell", ["-NoProfile", "-Command", cmds], {
    encoding: "utf8",
  });
  if (r.status !== 0) {
    throw new Error(`Не удалось прописать переменные окружения: ${r.stderr}`);
  }
}

export interface InstallProgress {
  report(msg: string): void;
  cancelled(): boolean;
}

export async function installSdk(p: InstallProgress): Promise<void> {
  const root = sdkRoot();
  fs.mkdirSync(root, { recursive: true });

  for (const comp of SDK_COMPONENTS) {
    if (p.cancelled()) throw new Error("Отменено");
    const zipPath = path.join(os.tmpdir(), `${comp.dir}.zip`);
    let mb = 0;
    p.report(`Скачивание ${comp.dir}...`);
    try {
      await downloadToFile(sdkZipUrl(comp.repo, comp.branch), zipPath, (n) => {
        mb += n;
        p.report(`Скачивание ${comp.dir}: ${(mb / 1048576).toFixed(1)} МБ`);
      });
      p.report(`Распаковка ${comp.dir}...`);
      unzipTo(zipPath, path.join(root, comp.dir));
    } finally {
      fs.rmSync(zipPath, { force: true });
    }
    const probe = path.join(root, comp.dir, comp.probe);
    if (!fs.existsSync(probe)) {
      throw new Error(
        `${comp.dir}: после распаковки нет ${comp.probe} — проверь URL/ветку`
      );
    }
  }

  p.report("Запись переменных окружения...");
  persistEnvVars(sdkEnvVars(root));
}
