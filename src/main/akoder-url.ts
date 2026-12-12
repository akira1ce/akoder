/** `akoder://task/<task id>` is what a Vibe Island jump rule opens. */
const scheme = "akoder:"
const taskIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function taskIdFromUrl(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== scheme) return null
    // Host is "task" for akoder://task/<id>; a leading slash covers akoder:///task/<id>.
    const segments = [url.hostname, ...url.pathname.split("/")].filter(Boolean)
    if (segments.length !== 2 || segments[0] !== "task") return null
    return taskIdPattern.test(segments[1]) ? segments[1] : null
  } catch {
    return null
  }
}
