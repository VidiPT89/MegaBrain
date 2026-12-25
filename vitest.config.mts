import { defineConfig } from "vitest/config";

// A `web/` tem a sua própria suite e configuração.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"] } });
