import { describe, expect, it } from "vitest";
import {
  stableJson,
  sha256,
  hashJson
} from "../src/services/governance.service";

describe("Assessment 10 governance integrity", () => {
  it("sorts object keys consistently", () => {
    const first = { b: 2, a: 1 };
    const second = { a: 1, b: 2 };

    expect(stableJson(first)).toBe(stableJson(second));
  });

  it("preserves array ordering", () => {
    expect(stableJson([1, 2, 3])).not.toBe(stableJson([3, 2, 1]));
  });

  it("generates a SHA-256 digest", () => {
    expect(sha256("agentsphere")).toMatch(/^[a-f0-9]{64}$/);
  });

  it("generates identical hashes for equivalent objects", () => {
    expect(hashJson({ b: 2, a: 1 })).toBe(hashJson({ a: 1, b: 2 }));
  });

  it("generates different hashes for different content", () => {
    expect(hashJson({ prompt: "version one" }))
      .not.toBe(hashJson({ prompt: "version two" }));
  });
});
