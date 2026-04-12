import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      // Only measure coverage for src/ application code, not tests or config
      include: ["src/**/*.ts"],
      // index.ts is the entrypoint that connects to Discord — not unit-testable
      // without a live gateway connection. All logic it delegates to is tested
      // via the handler and config modules.
      exclude: ["src/index.ts"],
    },
  },
});