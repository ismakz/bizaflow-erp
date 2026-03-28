import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "scripts/**",
  ]),
  {
    rules: {
      // The codebase uses `any` heavily with Firestore documents.
      // Disabling this rule prevents hundreds of non-runtime-blocking lint errors.
      "@typescript-eslint/no-explicit-any": "off",

      // This rule is purely about HTML escaping in JSX text and can generate
      // many false positives/noise in French UI strings.
      "react/no-unescaped-entities": "off",

      // The project sets state in effects after async operations/initial checks.
      // Disabling this rule avoids noisy performance-only findings while we focus
      // on real runtime correctness issues.
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);

export default eslintConfig;
