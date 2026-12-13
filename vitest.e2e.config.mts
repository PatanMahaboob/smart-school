import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * End-to-end suite: resets the TEST database (.env.test), seeds demo data, starts the production
 * build on APP_URL and drives it over HTTP like a browser would (cookies, Origin header, multipart).
 * Requires `npm run build` first. Run: npm run test:e2e
 */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/e2e/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/e2e/global-setup.ts"],
    fileParallelism: false, // one shared database; files run one after another
    testTimeout: 60_000,
    hookTimeout: 240_000,
  },
});
