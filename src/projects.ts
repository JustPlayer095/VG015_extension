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
