/**
 * Writing guidelines for a given reader: short instructions that an AI writer
 * (or a person) can follow before the text is validated. They are derived from
 * the same audience profiles that the validator uses, so a text written by
 * these guidelines is what the validator expects.
 */
import { LANGUAGE_PROFILES, SUBJECT_PROFILES, describeAudience } from "./audience.js";
import type { Audience } from "./types.js";

export interface GuidelineSection {
  title: string;
  rules: string[];
}

export interface WritingGuidelines {
  audience: Audience;
  readerDescription: string;
  sections: GuidelineSection[];
}

function termRules(audience: Audience): string[] {
  const subject = audience.subject ? `"${audience.subject}"` : "the subject";
  switch (audience.subjectLevel) {
    case "none":
      return [
        `Assume the reader knows nothing about ${subject}: explain every term of the field at its first use, even basic ones.`,
        "Prefer an everyday description to a term when the reader does not need the term itself.",
      ];
    case "beginner":
      return [
        `Assume the reader knows only the most basic ideas of ${subject}: explain every term beyond those at its first use.`,
        "Prefer an everyday description to a term when the reader does not need the term itself.",
      ];
    case "intermediate":
      return [
        `Use the common terms of ${subject} freely; explain specialist terms at their first use.`,
        "Write out every acronym the first time, unless it is common in the field.",
      ];
    case "advanced":
      return [`Use the terminology of ${subject} without definitions; explain only rare, new or ambiguous terms.`];
    case "expert":
      return [
        `Write as for a colleague in ${subject}: no definitions of standard terms and no basic background.`,
      ];
  }
}

function explanationRules(audience: Audience): string[] {
  const opening =
    'Name the topic in the first sentence. Do not start with "This" or "It" for something the text has not named yet.';
  if (audience.subjectLevel === "advanced" || audience.subjectLevel === "expert") return [opening];
  const rules = [
    opening,
    "Explain a term with words the reader already knows. Never explain a term with another term that the reader does not know.",
    "Put the explanation where the term first appears (in the same sentence or the next one), not later.",
    "For an acronym, write out what it stands for and say in plain words what the thing is or does.",
  ];
  if (audience.detailLevel !== "brief") {
    rules.push("Give a concrete example or an everyday comparison for each key idea.");
  }
  return rules;
}

function reasoningRules(audience: Audience): string[] {
  if (audience.subjectLevel === "advanced" || audience.subjectLevel === "expert") {
    return ["Keep the reasoning explicit where the conclusion is not standard in the field."];
  }
  return [
    "When something follows from something else, say why (\"because ...\", \"so ...\"). Do not skip steps that are obvious only to experts.",
    "Give the background a step depends on before the step itself.",
    "Do not write \"obviously\", \"simply\" or \"clearly\": what is obvious to you may not be obvious to the reader.",
  ];
}

function languageRules(audience: Audience): string[] {
  const profile = LANGUAGE_PROFILES[audience.languageLevel];
  const rules = [`Keep sentences under about ${profile.maxSentenceWords} words, with one main idea each.`];
  switch (audience.languageLevel) {
    case "A1":
    case "A2":
      rules.push(
        "Use only very common, everyday words. Avoid idioms, phrasal verbs and figurative language.",
        "Use simple sentence structures: subject, verb, object. Avoid the passive voice.",
      );
      break;
    case "B1":
    case "B2":
      rules.push(
        "Prefer common words to formal or rare ones (\"use\", not \"utilize\"; \"help\", not \"facilitate\").",
        "Avoid idioms; say things literally.",
      );
      break;
    case "C1":
      rules.push("Prefer plain words to formal ones; avoid rare idioms.");
      break;
    case "C2":
      rules.push("Any vocabulary is fine, but plain words are still easier to read.");
      break;
  }
  rules.push("Prefer verbs to abstract nouns (\"we measure\", not \"the measurement of\").");
  return rules;
}

function densityAndLengthRules(audience: Audience): string[] {
  const maxNew = SUBJECT_PROFILES[audience.subjectLevel].maxNewTermsPerSentence;
  const rules: string[] = [];
  if (Number.isFinite(maxNew)) rules.push(`Introduce at most ${maxNew} new terms in one sentence.`);
  switch (audience.detailLevel) {
    case "brief":
      rules.push("Keep it short: only what the reader needs. No background sections, no repetition, no closing summary.");
      break;
    case "standard":
      rules.push("Cover the main points with short explanations. Do not repeat what was already said.");
      break;
    case "detailed":
      rules.push("Explain step by step and give examples, but do not repeat the same point in other words.");
      break;
  }
  rules.push(
    "Leave out filler (\"It is important to note that\", \"In today's fast-paced world\") and vague words (\"holistic\", \"seamless\", \"landscape\").",
  );
  return rules;
}

function readerKnowledgeRules(audience: Audience): string[] {
  const rules: string[] = [];
  if (audience.knownConcepts.length > 0) {
    rules.push(`The reader already knows these terms; do not explain them: ${audience.knownConcepts.slice(0, 40).join(", ")}.`);
  }
  if (audience.unknownConcepts.length > 0) {
    rules.push(
      `The reader does not know these terms, whatever their level: explain each at its first use, or avoid it: ${audience.unknownConcepts.slice(0, 40).join(", ")}.`,
    );
  }
  for (const area of audience.otherKnowledge.slice(0, 10)) {
    if (area.level === "none" || area.level === "beginner") continue;
    rules.push(`The reader knows ${area.subject} (${area.level}); comparisons from that area can help.`);
  }
  return rules;
}

export function writingGuidelines(audience: Audience): WritingGuidelines {
  const sections: GuidelineSection[] = [
    { title: "Terms", rules: termRules(audience) },
    { title: "Explanations", rules: explanationRules(audience) },
    { title: "Reasoning", rules: reasoningRules(audience) },
    { title: "Language", rules: languageRules(audience) },
    { title: "Density and length", rules: densityAndLengthRules(audience) },
    { title: "What the reader knows and does not know", rules: readerKnowledgeRules(audience) },
  ].filter((section) => section.rules.length > 0);
  return { audience, readerDescription: describeAudience(audience), sections };
}

export function formatGuidelines(guidelines: WritingGuidelines): string {
  const lines = [`Write for this reader: ${guidelines.readerDescription}`, ""];
  for (const section of guidelines.sections) {
    lines.push(`${section.title}:`);
    for (const rule of section.rules) lines.push(`- ${rule}`);
    lines.push("");
  }
  lines.push(
    "After writing, check the text with the validate_text tool, using the same audience.",
    "If you rewrote an existing text, also check the revision against the original with compare_texts.",
  );
  return lines.join("\n");
}
