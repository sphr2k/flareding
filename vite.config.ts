import { workerApp } from "@sphr2k/app-kit/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  ...workerApp(),
  lint: {
    ignorePatterns: ["dist/**", ".cloudflare/**", "drizzle/migrations/**", "node_modules/**"],
    options: { typeAware: false, typeCheck: false },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
