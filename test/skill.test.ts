import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANGUAGE_PROFILES, SUBJECT_PROFILES } from "../src/audience.js";
import { LANGUAGE_LEVELS } from "../src/types.js";

const skill = readFileSync(new URL("../skills/text-quality-guard/SKILL.md", import.meta.url), "utf8");

describe("Agent Skill", () => {
  it("has the frontmatter an Agent Skill needs", () => {
    const front = /^---\nname: ([a-z0-9-]+)\ndescription: (.+)\n---\n/.exec(skill);
    expect(front).not.toBeNull();
    expect(front![1]).toBe("text-quality-guard");
    expect(front![2]!.length).toBeLessThanOrEqual(1024);
  });

  it("names the tools the server offers", () => {
    for (const tool of ["get_writing_guidelines", "validate_text", "compare_texts"]) expect(skill).toContain(`\`${tool}\``);
  });

  it("gives the same sentence lengths and term limits as the validator", () => {
    for (const level of LANGUAGE_LEVELS) {
      expect(skill).toContain(`| ${level} | under about ${LANGUAGE_PROFILES[level].maxSentenceWords} words |`);
    }
    expect(skill).toContain(
      `at most ${SUBJECT_PROFILES.none.maxNewTermsPerSentence} new terms in one sentence for \`none\` and \`beginner\` readers, ${SUBJECT_PROFILES.intermediate.maxNewTermsPerSentence} for \`intermediate\``,
    );
    expect(SUBJECT_PROFILES.beginner.maxNewTermsPerSentence).toBe(SUBJECT_PROFILES.none.maxNewTermsPerSentence);
  });
});
