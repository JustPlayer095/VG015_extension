import * as fs from "fs";
import * as path from "path";

/* Генерация проекта из встроенного каркаса. Чистый модуль — без vscode. */

export function isValidProjectName(name: string): boolean {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return false;
  /* зарезервированные имена Windows — папку так назвать нельзя */
  return !/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(name);
}

export function copyDirSync(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

/* Создаёт <wsRoot>/<name> из templates/skeleton. Бросает, если папка занята. */
export function scaffoldProject(extRoot: string, wsRoot: string, name: string): string {
  const target = path.join(wsRoot, name);
  if (fs.existsSync(target)) {
    throw new Error(`Папка ${target} уже существует`);
  }
  copyDirSync(path.join(extRoot, "templates", "skeleton"), target);
  return target;
}
