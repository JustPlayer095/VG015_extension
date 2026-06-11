import { describe, expect, it } from "vitest";
import { expandVars } from "./expand";

describe("expandVars", () => {
  it("разворачивает ${env:X}", () => {
    expect(expandVars("${env:MY_X}/bin", { MY_X: "C:\\sdk" }, "C:\\ws"))
      .toBe("C:\\sdk/bin");
  });

  it("разворачивает ${workspaceFolder}", () => {
    expect(expandVars("${workspaceFolder}/tools", {}, "C:\\ws"))
      .toBe("C:\\ws/tools");
  });

  it("неизвестная env -> пустая строка", () => {
    expect(expandVars("${env:NOPE}", {}, "C:\\ws")).toBe("");
  });

  it("строка без шаблонов не меняется", () => {
    expect(expandVars("auto", {}, "C:\\ws")).toBe("auto");
  });
});
