/**
 * The bundled Agent Skill (skills/write-for-reader/SKILL.md), served to MCP
 * clients through the Skills extension (SEP-2640), so that clients which
 * support it get the skill together with the tools.
 *
 * Only this package's own skills folder is read. Its location is fixed when
 * the server starts; clients can only ask for the files the catalog lists, and
 * the SDK's file adapter refuses symbolic links and paths that leave the folder.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";

const PACKAGE_NAME = "text-quality-guard-mcp";

/**
 * The skills folder of this package: next to the nearest package.json above
 * this module, if that package.json is this package's. Never a folder of
 * another project.
 */
export function bundledSkillsDir(): string | null {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    const manifest = join(dir, "package.json");
    if (existsSync(manifest)) {
      let name: unknown;
      try {
        name = (JSON.parse(readFileSync(manifest, "utf8")) as { name?: unknown }).name;
      } catch {
        return null;
      }
      const skills = join(dir, "skills");
      return name === PACKAGE_NAME && existsSync(skills) ? skills : null;
    }
    dir = dirname(dir);
  }
  return null;
}

export interface SkillLoadOptions {
  /** Treat skill problems as errors instead of warnings (used by the tests). */
  strict?: boolean;
  /** Where problems with a skill are reported. */
  onWarning?: (message: string) => void;
}

/** Loads the bundled skills; `null` when the package has no skills folder. */
export async function loadBundledSkills(options: SkillLoadOptions = {}): Promise<SkillCatalog | null> {
  const dir = bundledSkillsDir();
  if (!dir) return null;
  const report = options.onWarning ?? (() => {});
  return loadSkills(dir, {
    strict: options.strict ?? false,
    onWarning: (warning) => report(`${warning.path}: ${warning.message}`),
  });
}
