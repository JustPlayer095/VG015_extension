import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { copyDirSync, isValidProjectName, scaffoldProject } from "./scaffold";

const tmp = path.join(os.tmpdir(), `vg015-scaffold-test-${process.pid}`);

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("scaffold", () => {
  it("валидация имени", () => {
    expect(isValidProjectName("my_proj-1")).toBe(true);
    expect(isValidProjectName("плохое имя")).toBe(false);
    expect(isValidProjectName("a b")).toBe(false);
    expect(isValidProjectName("")).toBe(false);
    expect(isValidProjectName("CON")).toBe(false);
    expect(isValidProjectName("com3")).toBe(false);
    expect(isValidProjectName("console")).toBe(true);
  });

  it("копирует дерево рекурсивно", () => {
    const src = path.join(tmp, "src");
    fs.mkdirSync(path.join(src, "sub"), { recursive: true });
    fs.writeFileSync(path.join(src, "a.txt"), "A");
    fs.writeFileSync(path.join(src, "sub", "b.txt"), "B");
    const dest = path.join(tmp, "dest");
    copyDirSync(src, dest);
    expect(fs.readFileSync(path.join(dest, "sub", "b.txt"), "utf8")).toBe("B");
  });

  it("scaffoldProject отказывает по занятой папке", () => {
    const ext = path.join(tmp, "ext");
    fs.mkdirSync(path.join(ext, "templates", "skeleton"), { recursive: true });
    fs.writeFileSync(path.join(ext, "templates", "skeleton", "makefile"), "all:");
    const ws = path.join(tmp, "ws");
    fs.mkdirSync(path.join(ws, "busy"), { recursive: true });
    expect(() => scaffoldProject(ext, ws, "busy")).toThrow();
    const made = scaffoldProject(ext, ws, "fresh");
    expect(fs.existsSync(path.join(made, "makefile"))).toBe(true);
  });
});
