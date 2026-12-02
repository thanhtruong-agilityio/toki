import { defineConfig } from "vitest/config";

// Only the files under tests/ are Vitest files: the test of
// scripts/intl-expected.ts is a node:test file beside its script (CLAUDE.md,
// Running tests) and runs from the root `pnpm test`.
export default defineConfig({
  test: { include: ["tests/**/*.test.{ts,tsx}"] },
});
