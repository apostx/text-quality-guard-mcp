import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { SKILLS_EXTENSION_ID, SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import type { SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { afterEach, describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";
import { bundledSkillsDir, loadBundledSkills } from "../src/skills.js";

const clients: Client[] = [];

async function connect(maxTextChars = 20_000, skills: SkillsExtension | null = null) {
  const server = createServer({
    model: null,
    modelUnavailableReason: "no local model configured",
    config: { maxTextChars, maxFindings: 100 },
    skills,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(clientTransport);
  clients.push(client);
  return client;
}

/** A client that sends raw JSON-RPC, like a client without the SDK (or a hostile one) would. */
async function rawSession(skills: SkillsExtension | null, protocolVersion: string) {
  const server = createServer({ model: null, config: { maxTextChars: 20_000, maxFindings: 100 }, skills });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const responses = new Map<number, { result?: Record<string, unknown>; error?: { message: string } }>();
  clientSide.onmessage = (message) => {
    const m = message as { id?: number; result?: Record<string, unknown>; error?: { message: string } };
    if (typeof m.id === "number") responses.set(m.id, m);
  };
  await clientSide.start();
  let nextId = 1;
  const send = async (method: string, params: Record<string, unknown> = {}) => {
    const id = nextId++;
    await clientSide.send({ jsonrpc: "2.0", id, method, params });
    for (let i = 0; i < 200 && !responses.has(id); i++) await new Promise((r) => setTimeout(r, 5));
    const response = responses.get(id);
    if (!response) throw new Error(`no answer to ${method}`);
    return response;
  };
  const init = await send("initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "raw-client", version: "1.0.0" } });
  await clientSide.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  const close = async () => {
    await clientSide.close();
    await server.close();
  };
  return { init, send, close };
}

afterEach(async () => {
  while (clients.length > 0) await clients.pop()!.close();
});

describe("MCP server", () => {
  it("offers exactly three read-only tools without file or command parameters", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["compare_texts", "get_writing_guidelines", "validate_text"]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.openWorldHint).toBe(false);
      const schema = JSON.stringify(tool.inputSchema).toLowerCase();
      expect(schema).not.toMatch(/"(?:path|file|filename|url|command)"/);
    }
  });

  it("validates a text and returns structured findings", async () => {
    const client = await connect();
    const text = "Deploy the API behind an ALB and use IAM roles instead of static keys.";
    const result = await client.callTool({
      name: "validate_text",
      arguments: { text, audience: { subjectLevel: "none", languageLevel: "B1", subject: "cloud hosting" } },
    });
    expect(result.isError).toBeFalsy();
    const data = result.structuredContent as { verdict: string; findings: Array<{ start: number; end: number; quote: string }> };
    expect(data.verdict).toBe("needs_revision");
    expect(data.findings.length).toBeGreaterThan(0);
    for (const f of data.findings) expect(text.slice(f.start, f.end)).toContain(f.quote.split(" ... ")[0]);
    const content = result.content as Array<{ type: string; text: string }>;
    expect(content[0]!.text).toMatch(/^Verdict: needs_revision/);
    expect(content[0]!.text).toContain("Suggestion:");
  });

  it("compares a revision with its source", async () => {
    const client = await connect();
    const source = "Passwords must have at least 12 characters. Only admins can reset them.";
    const revision = "Passwords should have 12 characters. Admins can reset them.";
    const result = await client.callTool({ name: "compare_texts", arguments: { source, revision } });
    expect(result.isError).toBeFalsy();
    const data = result.structuredContent as {
      verdict: string;
      findings: Array<{ category: string; change: string; source: { start: number; end: number; quote: string } | null; revision: { start: number; end: number; quote: string } | null }>;
    };
    expect(data.verdict).toBe("check_changes");
    expect(data.findings.map((f) => `${f.category}:${f.change}`)).toEqual(
      expect.arrayContaining(["modality:weakened", "number:changed", "scope:lost"]),
    );
    for (const f of data.findings) {
      if (f.source) expect(source.slice(f.source.start, f.source.end)).toBe(f.source.quote);
      if (f.revision) expect(revision.slice(f.revision.start, f.revision.end)).toBe(f.revision.quote);
    }
    expect((result.content as Array<{ text: string }>)[0]!.text).toMatch(/^Verdict: check_changes/);
    const same = await client.callTool({ name: "compare_texts", arguments: { source, revision: source } });
    expect((same.structuredContent as { verdict: string; findings: unknown[] }).findings).toEqual([]);
    expect((same.structuredContent as { verdict: string }).verdict).toBe("no_changes_found");
  });

  it("rejects oversized and invalid input", async () => {
    const client = await connect(100);
    const tooLong = await client.callTool({ name: "validate_text", arguments: { text: "a ".repeat(200) } });
    expect(tooLong.isError).toBe(true);
    const badLevel = await client.callTool({
      name: "validate_text",
      arguments: { text: "Hello world.", audience: { subjectLevel: "guru" } },
    });
    expect(badLevel.isError).toBe(true);
    const conflict = await client.callTool({
      name: "validate_text",
      arguments: { text: "Hello world.", audience: { knownConcepts: ["cache"], unknownConcepts: ["Caches"] } },
    });
    expect(conflict.isError).toBe(true);
    expect(JSON.stringify(conflict.content)).toContain("both known and unknown");
    const longRevision = await client.callTool({ name: "compare_texts", arguments: { source: "Hello.", revision: "a ".repeat(200) } });
    expect(longRevision.isError).toBe(true);
    const missingSource = await client.callTool({ name: "compare_texts", arguments: { revision: "Hello." } });
    expect(missingSource.isError).toBe(true);
  });

  it("returns writing guidelines and a prompt for a reader", async () => {
    const client = await connect();
    const guidelines = await client.callTool({
      name: "get_writing_guidelines",
      arguments: { audience: { subjectLevel: "none", languageLevel: "A2", detailLevel: "brief", subject: "investing" } },
    });
    const text = (guidelines.content as Array<{ text: string }>)[0]!.text;
    expect(text).toContain("knows nothing about \"investing\"");
    expect(text).toContain("under about 14 words");
    const unknown = await client.callTool({
      name: "get_writing_guidelines",
      arguments: { audience: { subjectLevel: "expert", unknownConcepts: ["vector clock"] } },
    });
    expect((unknown.content as Array<{ text: string }>)[0]!.text).toMatch(/does not know these terms.*vector clock/);
    const prompts = await client.listPrompts();
    expect(prompts.prompts.map((p) => p.name)).toEqual(["write-for-reader"]);
    const prompt = await client.getPrompt({ name: "write-for-reader", arguments: { subjectLevel: "expert", languageLevel: "C2" } });
    expect(JSON.stringify(prompt.messages)).toContain("colleague");
  });
});

describe("Agent Skill over MCP", () => {
  const skillFile = new URL("../skills/write-for-reader/SKILL.md", import.meta.url);

  it("finds the package's own skills folder", () => {
    const dir = bundledSkillsDir();
    expect(dir).not.toBeNull();
    expect(readFileSync(join(dir!, "write-for-reader", "SKILL.md"), "utf8")).toBe(readFileSync(skillFile, "utf8"));
  });

  it("serves the bundled skill to clients that support the Skills extension", async () => {
    const warnings: string[] = [];
    const skills = await loadBundledSkills({ strict: true, onWarning: (w) => warnings.push(w) });
    expect(warnings).toEqual([]);
    const client = await connect(20_000, skills);
    expect(client.getServerCapabilities()?.extensions?.[SKILLS_EXTENSION_ID]).toBeDefined();
    const skillsClient = new SkillsClient(client);
    expect(skillsClient.supported).toBe(true);
    const listing = await skillsClient.list();
    expect(listing.skills.map((s) => [s.uri, s.frontmatter.name])).toEqual([["skill://write-for-reader/SKILL.md", "write-for-reader"]]);
    expect(listing.skills[0]!.frontmatter.description).toMatch(/^Write and check explanations/);
    const file = await skillsClient.read(listing.skills[0]!);
    expect(file.verified).toBe(true);
    expect(file.text).toBe(readFileSync(skillFile, "utf8"));
  });

  it("serves no other file than the skill's own", async () => {
    const session = await rawSession(await loadBundledSkills({ strict: true }), "2025-11-25");
    try {
      const ok = await session.send("resources/read", { uri: "skill://write-for-reader/SKILL.md" });
      expect(JSON.stringify(ok.result)).toContain("# Writing for a reader");
      for (const uri of [
        "skill://write-for-reader/../../package.json",
        "skill://write-for-reader/%2e%2e/%2e%2e/package.json",
        "skill://write-for-reader/..%2f..%2fpackage.json",
        "skill://write-for-reader/../../src/server.ts",
        "skill://write-for-reader/README.md",
        "skill://package.json",
        "skill://../package.json",
        "file:///etc/passwd",
      ]) {
        const response = await session.send("resources/read", { uri });
        expect(response.result, uri).toBeUndefined();
        expect(response.error, uri).toBeDefined();
      }
    } finally {
      await session.close();
    }
  });

  it("offers no skills without a catalog", async () => {
    const client = await connect();
    expect(client.getServerCapabilities()?.extensions?.[SKILLS_EXTENSION_ID]).toBeUndefined();
    expect((await new SkillsClient(client).list()).skills).toEqual([]);
  });

  it("still answers clients that speak an older protocol version", async () => {
    for (const version of ["2025-11-25", "2025-06-18", "2025-03-26"]) {
      const session = await rawSession(await loadBundledSkills(), version);
      try {
        expect(session.init.result?.protocolVersion, version).toBe(version);
        const tools = await session.send("tools/list");
        expect((tools.result?.tools as Array<{ name: string }>).map((t) => t.name).sort()).toEqual([
          "compare_texts",
          "get_writing_guidelines",
          "validate_text",
        ]);
        const call = await session.send("tools/call", {
          name: "validate_text",
          arguments: { text: "Use an ALB.", audience: { subjectLevel: "none" } },
        });
        expect((call.result?.structuredContent as { verdict: string }).verdict).toBe("needs_revision");
      } finally {
        await session.close();
      }
    }
  });
});
