import path from "node:path";
import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/** Testy prípadov použitia v poradí UC.01 → UC.10 (prehľadnejší výstup). */
class ByFileName extends BaseSequencer {
  async sort(files: TestSpecification[]) {
    return [...files].sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  }
}

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // Značka „iba pre server“ – v testoch beží všetko na serveri.
  "server-only": path.resolve(import.meta.dirname, "tests/support/empty.ts"),
};

export default defineConfig({
  resolve: { alias },
  test: {
    sequence: { sequencer: ByFileName },
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
        },
      },
      {
        // Testy prípadov použitia: volajú serverové akcie a logiku nad skutočnou
        // databázou SQLite, bez prehliadača a grafického rozhrania.
        resolve: { alias },
        test: {
          name: "uc",
          include: ["tests/uc/**/*.test.ts"],
          setupFiles: ["tests/support/setup.ts"],
        },
      },
    ],
  },
});
