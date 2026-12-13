import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** Fast unit tests (no server, no database). Run: npm test */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
