/**
 * The MCP server: tools, a prompt and the bundled Agent Skill. The tools only
 * analyze the text they receive. They never read files, run commands or contact
 * other services, and nothing is stored between calls. The only files the
 * server reads are its own skill files (see skills.ts).
 */
import { McpServer } from "@modelcontextprotocol/server";
import type { SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { z } from "zod";
import { conflictingConcepts, normalizeAudience, type AudienceInput } from "./audience.js";
import { CHANGE_KINDS, COMPARISON_CATEGORIES, compareTexts, type ComparisonResult } from "./compare.js";
import type { ServerConfig } from "./config.js";
import { formatGuidelines, writingGuidelines } from "./guidelines.js";
import {
  CATEGORIES,
  DETAIL_LEVELS,
  GROUPS,
  LANGUAGE_LEVELS,
  SUBJECT_LEVELS,
  type Category,
  type DetailLevel,
  type LanguageLevel,
  type SubjectLevel,
  type ValidationResult,
} from "./types.js";
import { validateText, type ValidatorDeps } from "./validate.js";

export const SERVER_NAME = "text-quality-guard";
export const SERVER_VERSION = "0.1.0";

const LABEL_MAX = 120;

const audienceSchema = z
  .object({
    subjectLevel: z
      .enum(SUBJECT_LEVELS)
      .optional()
      .describe('Knowledge of the text\'s subject: "none" (never studied it) to "expert". Default "beginner".'),
    languageLevel: z
      .enum(LANGUAGE_LEVELS)
      .optional()
      .describe('English level on the CEFR scale, independent of subject knowledge. Default "B2".'),
    detailLevel: z
      .enum(DETAIL_LEVELS)
      .optional()
      .describe('How much detail the reader wants. Default "standard".'),
    subject: z.string().max(LABEL_MAX).optional().describe('The subject of the text, e.g. "computer networking".'),
    knownConcepts: z
      .array(z.string().max(LABEL_MAX))
      .max(200)
      .optional()
      .describe("Terms the reader already knows; they are never reported as unexplained."),
    unknownConcepts: z
      .array(z.string().max(LABEL_MAX))
      .max(200)
      .optional()
      .describe(
        "Terms the reader does not know, whatever their level; each use must be explained. Matched literally (case and plural -s ignored).",
      ),
    otherKnowledge: z
      .array(z.object({ subject: z.string().max(LABEL_MAX), level: z.enum(SUBJECT_LEVELS) }))
      .max(20)
      .optional()
      .describe(
        "Knowledge in other subjects, e.g. a web developer reading about Rust. With the local model, terms the reader knows from these subjects are not reported.",
      ),
  })
  .superRefine((audience, ctx) => {
    const both = conflictingConcepts(audience.knownConcepts, audience.unknownConcepts);
    if (both.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["unknownConcepts"],
        message: `A term cannot be both known and unknown to the reader: ${both.slice(0, 5).join(", ")}.`,
      });
    }
  })
  .describe("The reader the text is written for. Every field is optional.");

const level3 = z.enum(["high", "medium", "low"]);

const findingSchema = z.object({
  id: z.string(),
  category: z.enum(CATEGORIES as [Category, ...Category[]]),
  group: z.enum(GROUPS),
  severity: level3,
  confidence: level3,
  source: z.enum(["rules", "model", "rules+model"]),
  start: z.number().int(),
  end: z.number().int(),
  quote: z.string(),
  message: z.string(),
  suggestion: z.string(),
  terms: z.array(z.string()).optional(),
});

const validationOutputSchema = z.object({
  verdict: z.enum(["pass", "needs_revision"]),
  summary: z.string(),
  audience: z.object({
    subjectLevel: z.enum(SUBJECT_LEVELS),
    languageLevel: z.enum(LANGUAGE_LEVELS),
    detailLevel: z.enum(DETAIL_LEVELS),
    subject: z.string().optional(),
    knownConcepts: z.array(z.string()),
    unknownConcepts: z.array(z.string()),
    otherKnowledge: z.array(z.object({ subject: z.string(), level: z.enum(SUBJECT_LEVELS) })),
  }),
  findings: z.array(findingSchema),
  omittedFindings: z.number().int(),
  metrics: z.object({
    words: z.number(),
    sentences: z.number(),
    paragraphs: z.number(),
    averageSentenceWords: z.number(),
    longestSentenceWords: z.number(),
    rareWordShare: z.number(),
    termsNeedingExplanation: z.number(),
    unexplainedTerms: z.number(),
    fleschKincaidGrade: z.number(),
    fleschReadingEase: z.number(),
  }),
  reliability: z.object({
    level: level3,
    notes: z.array(z.string()),
    checksSkipped: z.array(z.string()),
    model: z.string().nullable(),
  }),
  durationMs: z.number(),
});

const passageSchema = z.object({ start: z.number().int(), end: z.number().int(), quote: z.string() });

const comparisonOutputSchema = z.object({
  verdict: z.enum(["no_changes_found", "check_changes"]),
  summary: z.string(),
  findings: z.array(
    z.object({
      id: z.string(),
      category: z.enum(COMPARISON_CATEGORIES),
      change: z.enum(CHANGE_KINDS),
      severity: level3,
      confidence: level3,
      source: passageSchema.nullable(),
      revision: passageSchema.nullable(),
      message: z.string(),
      suggestion: z.string(),
    }),
  ),
  omittedFindings: z.number().int(),
  stats: z.object({
    sourceSentences: z.number().int(),
    revisionSentences: z.number().int(),
    matchedSourceSentences: z.number().int(),
    unmatchedSourceSentences: z.number().int(),
  }),
  durationMs: z.number(),
});

const guidelinesOutputSchema = z.object({
  readerDescription: z.string(),
  sections: z.array(z.object({ title: z.string(), rules: z.array(z.string()) })),
});

const VALIDATE_DESCRIPTION = `Checks whether an English text is understandable for a given reader, and reports where and why it is not.

Use it on explanations, documentation, analyses and answers before showing them to the reader. Describe the reader with "audience": subject knowledge (none to expert), English level (A1 to C2) and wanted detail level, set independently.

Reports unexplained terms and acronyms, terms explained with other unknown terms, missing background, missing reasoning steps, vague or over-complex wording, difficult words and sentences, too many new ideas at once, and unnecessary explanations or repetition. Each finding has the exact passage (with character offsets), why it is a problem for this reader, a suggestion, a severity and a confidence.

The verdict and findings are advice: it is up to you whether and how to revise the text. The check runs locally; the text is not stored or sent anywhere.`;

const COMPARE_DESCRIPTION = `Compares a revised text with its source and reports facts that the rewrite may have lost or changed.

Use it after simplifying or rewriting a text for a reader (for example after validate_text), to check that the revision still says the same thing. It reports: numbers and units that are missing, added or changed, including limits ("at least 12" -> "12"); inline code, code blocks and links that are missing, added or changed; a lost or added negation; requirements that were weakened or strengthened ("must" -> "should", "must not" -> "do not have to", "may" -> "must"); lost conditions ("if", "unless"); changed scope ("all" -> "some", a dropped "only"); and source sentences with no counterpart in the revision. Each finding points at the passage in the source and/or the revision (character offsets), with a severity and a confidence.

It is rule-based and cannot judge paraphrases: a finding means "check this", and no finding does not prove that the meaning is the same. The check runs locally; the texts are not stored or sent anywhere.`;

const GUIDELINES_DESCRIPTION = `Returns short writing instructions for a given reader (subject knowledge, English level, detail level): how to handle terms, explanations, reasoning, language and length. Use it before writing a text for that reader; afterwards check the text with validate_text using the same audience.`;

function formatFinding(result: ValidationResult, index: number): string {
  const f = result.findings[index]!;
  return [
    `${f.id} [${f.severity} severity, ${f.confidence} confidence] ${f.group}/${f.category} at ${f.start}-${f.end}: "${f.quote}"`,
    `   Problem: ${f.message}`,
    `   Suggestion: ${f.suggestion}`,
  ].join("\n");
}

/** Readable comparison report for clients that do not use structured content. */
export function formatComparison(result: ComparisonResult): string {
  const lines = [`Verdict: ${result.verdict}. ${result.summary}`];
  if (result.findings.length > 0) {
    lines.push("", "Possible changes (most important first):");
    for (const f of result.findings) {
      lines.push(`${f.id} [${f.severity} severity, ${f.confidence} confidence] ${f.category}: ${f.change}`);
      if (f.source) lines.push(`   Source ${f.source.start}-${f.source.end}: "${f.source.quote}"`);
      if (f.revision) lines.push(`   Revision ${f.revision.start}-${f.revision.end}: "${f.revision.quote}"`);
      lines.push(`   Problem: ${f.message}`, `   Suggestion: ${f.suggestion}`);
    }
  }
  if (result.omittedFindings > 0) lines.push(`(${result.omittedFindings} less important finding(s) not shown.)`);
  return lines.join("\n");
}

/** Readable report for clients that do not use structured content. */
export function formatValidation(result: ValidationResult): string {
  const lines = [`Verdict: ${result.verdict}. ${result.summary}`];
  if (result.findings.length > 0) {
    lines.push("", "Findings (most important first):");
    for (let i = 0; i < result.findings.length; i++) lines.push(formatFinding(result, i));
  }
  if (result.omittedFindings > 0) lines.push(`(${result.omittedFindings} less important finding(s) not shown.)`);
  lines.push(
    "",
    `Reliability: ${result.reliability.level}${result.reliability.model ? ` (local model: ${result.reliability.model})` : " (rules only)"}.`,
  );
  for (const note of result.reliability.notes) lines.push(`- ${note}`);
  return lines.join("\n");
}

export interface ServerDeps extends ValidatorDeps {
  config: Pick<ServerConfig, "maxTextChars" | "maxFindings">;
  /** Agent Skills served through the MCP Skills extension (the bundled skill; see skills.ts). */
  skills?: SkillsExtension | null;
}

export function createServer(deps: ServerDeps): McpServer {
  const { config } = deps;
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "Validates whether English texts are understandable for a described reader (subject knowledge, English level, detail level). " +
        "Call get_writing_guidelines before writing for a reader, and validate_text on the finished text. " +
        "After rewriting a text, compare_texts checks that the revision kept the facts of the source. Results are advice; the caller decides what to change.",
    },
  );

  server.registerTool(
    "validate_text",
    {
      title: "Validate text for a reader",
      description: VALIDATE_DESCRIPTION,
      inputSchema: z.object({
        text: z.string().min(1).max(config.maxTextChars).describe(`The English text to check (plain text or Markdown, at most ${config.maxTextChars} characters).`),
        audience: audienceSchema.optional(),
        useModel: z
          .enum(["auto", "never"])
          .optional()
          .describe('"auto" (default): use the local model if the server has one. "never": fast rule-based check only.'),
        maxFindings: z
          .number()
          .int()
          .min(1)
          .max(config.maxFindings)
          .optional()
          .describe("Maximum number of findings to return, most important first. Default 20."),
      }),
      outputSchema: validationOutputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ text, audience, useModel, maxFindings }, ctx) => {
      const result = await validateText(text, audience as AudienceInput | undefined, deps, {
        useModel: useModel ?? "auto",
        maxFindings: maxFindings ?? Math.min(20, config.maxFindings),
        signal: ctx.mcpReq.signal,
      });
      return {
        content: [{ type: "text", text: formatValidation(result) }],
        structuredContent: result as unknown as Record<string, unknown>,
      };
    },
  );

  server.registerTool(
    "compare_texts",
    {
      title: "Compare a revision with its source",
      description: COMPARE_DESCRIPTION,
      inputSchema: z.object({
        source: z.string().min(1).max(config.maxTextChars).describe(`The original text (at most ${config.maxTextChars} characters).`),
        revision: z
          .string()
          .min(1)
          .max(config.maxTextChars)
          .describe(`The rewritten text to check against the source (at most ${config.maxTextChars} characters).`),
        maxFindings: z
          .number()
          .int()
          .min(1)
          .max(config.maxFindings)
          .optional()
          .describe("Maximum number of findings to return, most important first. Default 20."),
      }),
      outputSchema: comparisonOutputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ source, revision, maxFindings }) => {
      const result = compareTexts(source, revision, { maxFindings: maxFindings ?? Math.min(20, config.maxFindings) });
      return {
        content: [{ type: "text", text: formatComparison(result) }],
        structuredContent: result as unknown as Record<string, unknown>,
      };
    },
  );

  server.registerTool(
    "get_writing_guidelines",
    {
      title: "Writing guidelines for a reader",
      description: GUIDELINES_DESCRIPTION,
      inputSchema: z.object({ audience: audienceSchema.optional() }),
      outputSchema: guidelinesOutputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ audience }) => {
      const guidelines = writingGuidelines(normalizeAudience(audience as AudienceInput | undefined));
      return {
        content: [{ type: "text", text: formatGuidelines(guidelines) }],
        structuredContent: { readerDescription: guidelines.readerDescription, sections: guidelines.sections },
      };
    },
  );

  server.registerPrompt(
    "write-for-reader",
    {
      title: "Write for a reader",
      description: "Writing instructions for a reader, to use before asking for an explanation or a document.",
      argsSchema: z.object({
        subject: z.string().max(LABEL_MAX).optional().describe("The subject, e.g. computer networking."),
        subjectLevel: z.string().max(20).optional().describe(`Subject knowledge: ${SUBJECT_LEVELS.join(", ")}.`),
        languageLevel: z.string().max(5).optional().describe(`English level: ${LANGUAGE_LEVELS.join(", ")}.`),
        detailLevel: z.string().max(20).optional().describe(`Detail: ${DETAIL_LEVELS.join(", ")}.`),
      }),
    },
    ({ subject, subjectLevel, languageLevel, detailLevel }) => {
      const pick = <T extends string>(value: string | undefined, allowed: readonly T[], name: string): T | undefined => {
        if (value === undefined || value.trim() === "") return undefined;
        const found = allowed.find((a) => a.toLowerCase() === value.trim().toLowerCase());
        if (!found) throw new Error(`Unknown ${name} "${value}". Use one of: ${allowed.join(", ")}.`);
        return found;
      };
      const audience = normalizeAudience({
        subject,
        subjectLevel: pick<SubjectLevel>(subjectLevel, SUBJECT_LEVELS, "subjectLevel"),
        languageLevel: pick<LanguageLevel>(languageLevel, LANGUAGE_LEVELS, "languageLevel"),
        detailLevel: pick<DetailLevel>(detailLevel, DETAIL_LEVELS, "detailLevel"),
      });
      return {
        messages: [{ role: "user", content: { type: "text", text: formatGuidelines(writingGuidelines(audience)) } }],
      };
    },
  );

  // Must run before the server connects to a transport.
  deps.skills?.attach(server);

  return server;
}
