/**
 * Markdown-aware masking. Parts that are not prose (code, URLs, HTML comments
 * and tags, link targets) are replaced in a copy of the text, keeping every
 * offset unchanged, so later steps can report positions in the original text.
 *
 * - Fenced code blocks, HTML comments, HTML tags, URLs and link targets become spaces
 *   (newlines are kept, so the document structure survives).
 * - Inline code becomes "§" characters: it still counts as one word in a
 *   sentence, but it is never checked as vocabulary.
 */

export type MaskKind = "code_block" | "inline_code" | "html_comment" | "html_tag" | "url" | "link_target";

export interface MaskedRange {
  kind: MaskKind;
  start: number;
  end: number;
}

export interface MaskedText {
  original: string;
  /** Same length as `original`; non-prose replaced. */
  masked: string;
  ranges: MaskedRange[];
}

export const CODE_CHAR = "§";

function fill(chars: string[], start: number, end: number, char: string): void {
  for (let i = start; i < end; i++) {
    if (chars[i] !== "\n") chars[i] = char;
  }
}

function overlaps(ranges: MaskedRange[], start: number, end: number): boolean {
  return ranges.some((r) => start < r.end && end > r.start);
}

/** Fenced code blocks (``` or ~~~), found line by line without regular expressions. */
function findCodeBlocks(text: string): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  let offset = 0;
  let openFence: { marker: string; start: number } | null = null;
  for (const line of text.split("\n")) {
    const trimmed = line.trimStart();
    const fence = trimmed.startsWith("```") ? "```" : trimmed.startsWith("~~~") ? "~~~" : null;
    if (openFence === null && fence) {
      openFence = { marker: fence, start: offset };
    } else if (openFence !== null && fence === openFence.marker && trimmed.replace(/[`~]/g, "").trim() === "") {
      ranges.push({ kind: "code_block", start: openFence.start, end: offset + line.length });
      openFence = null;
    }
    offset += line.length + 1;
  }
  if (openFence !== null) ranges.push({ kind: "code_block", start: openFence.start, end: text.length });
  return ranges;
}

function findHtmlComments(text: string, taken: MaskedRange[]): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  let from = 0;
  while (from < text.length) {
    const start = text.indexOf("<!--", from);
    if (start < 0) break;
    const close = text.indexOf("-->", start + 4);
    const end = close < 0 ? text.length : close + 3;
    if (!overlaps(taken, start, end)) ranges.push({ kind: "html_comment", start, end });
    from = end;
  }
  return ranges;
}

/** Inline code spans: a run of N backticks closed by a run of exactly N backticks on the same line. */
function findInlineCode(text: string, taken: MaskedRange[]): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "`") {
      i++;
      continue;
    }
    let run = 0;
    while (text[i + run] === "`") run++;
    const lineEnd = text.indexOf("\n", i);
    const limit = lineEnd < 0 ? text.length : lineEnd;
    let j = i + run;
    let closed = -1;
    while (j < limit) {
      if (text[j] === "`") {
        let closeRun = 0;
        while (text[j + closeRun] === "`") closeRun++;
        if (closeRun === run) {
          closed = j + closeRun;
          break;
        }
        j += closeRun;
      } else {
        j++;
      }
    }
    if (closed > 0 && !overlaps(taken, i, closed)) {
      ranges.push({ kind: "inline_code", start: i, end: closed });
      i = closed;
    } else {
      i += run;
    }
  }
  return ranges;
}

function findByPattern(text: string, pattern: RegExp, kind: MaskKind, taken: MaskedRange[], group = 0): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  for (const match of text.matchAll(pattern)) {
    const full = match.index ?? 0;
    const part = match[group] ?? match[0];
    const start = group === 0 ? full : full + match[0].indexOf(part);
    const end = start + part.length;
    if (!overlaps(taken, start, end)) ranges.push({ kind, start, end });
  }
  return ranges;
}

export function maskText(original: string): MaskedText {
  const ranges: MaskedRange[] = [];
  ranges.push(...findCodeBlocks(original));
  ranges.push(...findHtmlComments(original, ranges));
  ranges.push(...findInlineCode(original, ranges));
  // Link targets "](...)" of Markdown links and images (bounded length, no nesting).
  ranges.push(...findByPattern(original, /\]\(([^()\s]{1,500})\)/g, "link_target", ranges, 1));
  ranges.push(...findByPattern(original, /\b(?:https?:\/\/|www\.)[^\s<>()"'`]{2,500}/g, "url", ranges));
  ranges.push(...findByPattern(original, /<\/?[A-Za-z][A-Za-z0-9-]{0,30}(?:\s[^<>]{0,300})?\/?>/g, "html_tag", ranges));

  // split("") yields UTF-16 code units, so offsets match JavaScript string indices.
  const units = original.split("");
  for (const range of ranges) {
    fill(units, range.start, range.end, range.kind === "inline_code" ? CODE_CHAR : " ");
  }
  ranges.sort((a, b) => a.start - b.start);
  return { original, masked: units.join(""), ranges };
}

/** Plain text as a reader sees it: code blocks shortened, comments and tags removed. For the model. */
export function readerView(text: MaskedText): string {
  let out = "";
  let last = 0;
  for (const range of text.ranges) {
    if (range.kind === "inline_code" || range.kind === "url" || range.kind === "link_target") continue;
    out += text.original.slice(last, range.start);
    if (range.kind === "code_block") out += "[code example]";
    last = range.end;
  }
  out += text.original.slice(last);
  return out.replace(/\n{3,}/g, "\n\n").trim();
}
