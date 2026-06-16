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
