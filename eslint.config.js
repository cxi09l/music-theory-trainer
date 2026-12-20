import js from "@eslint/js";
import esX from "eslint-plugin-es-x";
import globals from "globals";

const SHIPPED = ["src/**/*.js", "sw.js"];

/**
 * Flat ESLint config. The app source in `src/` is native ES modules loaded
 * straight by the browser, so it gets browser globals only. `theme-boot.js`
 * is the one classic script (it runs in <head> before first paint). Tests and
 * tooling are ESM running under Node + Vitest.
 */
export default [
  {
    ignores: ["node_modules/**", "coverage/**", "**/*.min.js", "src/vendor/**"],
  },
  js.configs.recommended,
  {
    files: ["src/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: globals.browser,
    },
    rules: {
      "no-unused-vars": ["warn", { args: "none" }],
      "no-undef": "error",
      "no-var": "error",
      "prefer-const": "warn",
      eqeqeq: ["warn", "smart"],
    },
  },
  {
    files: ["src/theme-boot.js"],
    languageOptions: { sourceType: "script" },
  },
  {
    files: ["sw.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: globals.serviceworker,
    },
  },
  // Shipped code runs untranspiled on Safari/iPadOS 15: ES2021 minus regex
  // lookbehind (Safari 16.4+).
  {
    ...esX.configs["flat/restrict-to-es2021"],
    files: SHIPPED,
    rules: {
      ...esX.configs["flat/restrict-to-es2021"].rules,
      "es-x/no-regexp-lookbehind-assertions": "error",
    },
  },
  {
    files: ["test/**/*.js", "e2e/**/*.js", "scripts/**/*.mjs", "*.config.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
        ...globals.vitest,
        ...globals.browser,
      },
    },
    rules: {
      "no-unused-vars": ["warn", { args: "none" }],
    },
  },
];
