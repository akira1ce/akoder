import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

type SettingsData = Readonly<Record<string, unknown>>

export class Settings {
  private readonly file: string
  private data: SettingsData
  private pending = Promise.resolve()

  private constructor(file: string, data: SettingsData) {
    this.file = file
    this.data = data
  }

  static async open(directory: string) {
    const file = join(directory, "settings.json")
    try {
      const value: unknown = JSON.parse(await readFile(file, "utf8"))
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("设置必须是 JSON 对象")
      return new Settings(file, value as SettingsData)
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === "ENOENT") return new Settings(file, { providers: [] })
      throw new Error("无法读取设置（settings.json）", { cause })
    }
  }

  get current(): SettingsData {
    return this.data
  }

  update(change: (current: SettingsData) => SettingsData): Promise<void> {
    const save = this.pending.then(async () => {
      const next = change(this.data)
      await this.write(next)
      this.data = next
    })
    this.pending = save.catch(() => {})
    return save
  }

  private async write(data: SettingsData) {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    const temporary = `${this.file}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 })
      await rename(temporary, this.file)
    } catch (cause) {
      await rm(temporary, { force: true })
      throw cause
    }
  }
}
