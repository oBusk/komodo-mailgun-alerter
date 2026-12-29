import { defineConfig } from "oxlint";
// oxlint has no presets of its own yet: https://github.com/oxc-project/oxc/issues/20758
import eslint from "oxlint-config-presets/@eslint/recommended.json" with { type: "json" };
import typescript from "oxlint-config-presets/@typescript-eslint/recommended-type-checked.json" with { type: "json" };

export default defineConfig({
  extends: [eslint, typescript],
  options: {
    // Finds promises that nobody awaits, which could lose an alert
    typeAware: true,
    // Nobody reads the warnings of a run that passes
    maxWarnings: 0,
  },
  rules: {
    // Without "await", a "try" doesn't catch the error of a returned promise
    "typescript/return-await": ["error", "error-handling-correctness-only"],
    // In src, Komodo's enums are only types, to not load its client at runtime
    "typescript/no-unsafe-enum-comparison": "off",
    // Values that Komodo adds later are logged after "satisfies never"
    "typescript/restrict-template-expressions": ["error", { allowNever: true }],
  },
});
