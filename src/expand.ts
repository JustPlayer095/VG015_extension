/* Разворачивание ${env:X} и ${workspaceFolder} — чистая функция,
 * без зависимости от vscode. Тестируется напрямую через vitest. */
export function expandVars(
  value: string,
  env: Record<string, string | undefined>,
  workspaceFolder: string
): string {
  return value
    .replace(/\$\{workspaceFolder\}/g, workspaceFolder)
    .replace(/\$\{env:([^}]+)\}/g, (_m, name: string) => env[name] ?? "");
}
