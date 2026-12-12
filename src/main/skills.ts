import { homedir } from "node:os"
import { join } from "node:path"
import { loadSkills } from "@earendil-works/pi-coding-agent"
import type { SkillSummary, SkillsView } from "../shared/workbench.ts"

/** The shared skill directory every local agent reads; the only source this app loads. */
export const skillsDirectory = join(homedir(), ".agents", "skills")

/**
 * The same loader the session uses, so a skill that shows up here is exactly what the agent sees.
 * A broken `SKILL.md` becomes a problem line instead of disappearing.
 */
export function listSkills(): SkillsView {
  const loaded = loadSkills({
    cwd: skillsDirectory,
    // Nothing from the agent directory is loaded: `skillPaths` is the whole list.
    agentDir: join(skillsDirectory, ".unused"),
    skillPaths: [skillsDirectory],
    includeDefaults: false,
  })
  const skills: SkillSummary[] = loaded.skills
    .map((skill) => ({
      name: skill.name,
      description: skill.description,
      path: skill.filePath,
      baseDir: skill.baseDir,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return {
    directory: skillsDirectory,
    skills,
    problems: loaded.diagnostics.map((diagnostic) => `${diagnostic.path ?? ""} ${diagnostic.message}`.trim()),
  }
}
