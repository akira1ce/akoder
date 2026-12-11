import { realpathSync } from "node:fs"
import { join, sep } from "node:path"

const brewPrefixes = ["/opt/homebrew", "/usr/local"]
const developerPaths = ["/Library/Developer/CommandLineTools", "/Applications/Xcode.app/Contents/Developer"]

/**
 * The real Git binary. `/usr/bin/git` is an Xcode stub that starts another executable and prints
 * DVT noise on stderr, so prefer the toolchain or Homebrew build when one is installed.
 */
export function gitBinary() {
  const paths = [...developerPaths.map((path) => join(path, "usr/bin/git")), ...brewPrefixes.map((path) => join(path, "bin/git"))]
  for (const path of paths) {
    try {
      const git = realpathSync(path)
      if (git === path || brewPrefixes.some((prefix) => git.startsWith(join(prefix, "Cellar/git") + sep))) return git
    } catch {
      // /usr/bin/git is an Xcode shim and needs to start another executable.
    }
  }
}
