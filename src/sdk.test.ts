import { describe, expect, it } from "vitest";
import { sdkZipUrl, SDK_COMPONENTS, sdkEnvVars } from "./sdk";

describe("sdk pure helpers", () => {
  it("zip url для репозитория", () => {
    expect(sdkZipUrl("riscv_gcc_windows")).toBe(
      "https://gitflic.ru/project/niiet/riscv_gcc_windows/file/downloadAll?branch=master&format=zip"
    );
  });

  it("три компонента SDK: тулчейн — ветки vscode_toolkit", () => {
    expect(SDK_COMPONENTS.map((c) => c.dir)).toEqual([
      "riscv_gcc_windows",
      "riscv_kit_windows",
      "k1921vg015_sdk",
    ]);
    expect(SDK_COMPONENTS[0].repo).toBe("vscode_toolkit");
    expect(SDK_COMPONENTS[0].branch).toBe("riscv_gcc_windows");
    expect(SDK_COMPONENTS[2].repo).toBe("k1921vg015_sdk");
    expect(SDK_COMPONENTS[2].branch).toBe("master");
  });

  it("env-переменные указывают внутрь sdkRoot", () => {
    const vars = sdkEnvVars("C:\\Users\\u\\.niiet_aspect");
    expect(vars.MAKE_EXE).toContain("riscv_kit_windows");
    expect(vars.GDB_EXE).toContain("riscv_gcc_windows");
    expect(Object.keys(vars)).toHaveLength(6);
  });
});
