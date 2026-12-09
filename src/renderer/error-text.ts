export function errorText(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback
  return error.message.replace(/^Error invoking remote method '[^']+': Error: /, "").trim() || fallback
}
