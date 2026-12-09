import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";

const clients: Client[] = [];

async function connect(maxTextChars = 20_000) {
  const server = createServer({ model: null, modelUnavailableReason: "no local model configured", config: { maxTextChars, maxFindings: 100 } });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(clientTransport);
  clients.push(client);
  return client;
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
