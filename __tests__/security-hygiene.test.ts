import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertServerContext, logger, redactSecretStrings } from "@/utils";

const PROJECT_ROOT = process.cwd();
const SOURCE_DIRS = ["app", "components", "services", "types", "utils", "webhooks"];

function collectSourceFiles(dirPath: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dirPath)) return results;

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("12. Credential Exposure & Repository Security Hygiene", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("blocks server environment helpers from executing in browser globals", () => {
    vi.stubGlobal("window", {});
    expect(() => assertServerContext()).toThrow(/browser code/i);
  });

  it("redacts sensitive keys, Bearer tokens, and configured env secrets from logs", () => {
    process.env.WHATSAPP_TOKEN = "EAAG_super_secret_token_987654";
    process.env.META_APP_SECRET = "meta_secret_value_654321";

    const logSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    logger.error("Auth failed with Bearer EAAG_super_secret_token_987654", {
      token: "EAAG_super_secret_token_987654",
      nested: {
        authorization: "Bearer abcdef",
        appSecret: "meta_secret_value_654321",
        safeField: "ok",
      },
      rawMessage: "Secret leaked: meta_secret_value_654321",
    });

    expect(logSpy).toHaveBeenCalledTimes(1);
    const loggedString = String(logSpy.mock.calls[0][0]);
    expect(loggedString).not.toContain("EAAG_super_secret_token_987654");
    expect(loggedString).not.toContain("meta_secret_value_654321");
    expect(loggedString).toContain("[REDACTED]");
    expect(redactSecretStrings("Bearer xyz123")).toBe("Bearer [REDACTED]");
    expect(
      redactSecretStrings("mongodb+srv://user:pass@cluster0.mongodb.net/db")
    ).toBe("mongodb://[REDACTED]");
  });

  it("never uses NEXT_PUBLIC_ for secrets and never imports server-only modules in client components", () => {
    const files = SOURCE_DIRS.flatMap((dir) =>
      collectSourceFiles(path.join(PROJECT_ROOT, dir))
    );

    expect(files.length).toBeGreaterThan(0);

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, "utf8");
      expect(content).not.toMatch(/NEXT_PUBLIC_/);

      if (/^["']use client["'];?/m.test(content)) {
        expect(content).not.toMatch(/@\/services\//);
        expect(content).not.toMatch(/@\/webhooks\//);
        expect(content).not.toMatch(/from\s+["']@\/utils["']/);
        expect(content).not.toMatch(/from\s+["']@\/utils\/env["']/);
      }
    }
  });

  it("ensures .gitignore excludes .env.local while allowing .env.example with placeholders", () => {
    const gitignore = fs.readFileSync(
      path.join(PROJECT_ROOT, ".gitignore"),
      "utf8"
    );
    expect(gitignore).toMatch(/^\.env\*/m);
    expect(gitignore).toMatch(/^!\.env\.example/m);

    const envExample = fs.readFileSync(
      path.join(PROJECT_ROOT, ".env.example"),
      "utf8"
    );
    expect(envExample).toContain("WHATSAPP_TOKEN=your_whatsapp_cloud_api_token_here");
    expect(envExample).not.toMatch(/WHATSAPP_TOKEN=EAA/);
  });
});
