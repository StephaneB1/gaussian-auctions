import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // Not source — never lint build output, deps, or generated/vendored content.
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "content/**",
      "internal/**",
      ".realesrgan/**",
      ".rembg-venv/**",
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Repo-wide rule tweaks.
  {
    rules: {
      // `_`-prefixed args/vars are intentional throwaways (e.g. `_req`, `_res`).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },

  // Server + shared: Node runtime.
  {
    files: ["server/**/*.ts", "shared/**/*.ts"],
    languageOptions: { globals: { ...globals.node } },
  },

  // Client: browser runtime + React (hooks rules + Fast Refresh for Vite).
  {
    files: ["client/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks, "react-refresh": reactRefresh },
    rules: {
      ...reactHooks.configs["recommended-latest"].rules,
      ...reactRefresh.configs.vite.rules,
      // Newer React-Compiler-era hooks lint: surface as warnings during adoption
      // rather than failing lint on existing, working, tested components.
      // Promote to "error" once the flagged effects are refactored.
      "react-hooks/set-state-in-effect": "warn",
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },

  // Build/tooling config files run under Node.
  {
    files: ["**/*.config.{js,ts}"],
    languageOptions: { globals: { ...globals.node } },
  },

  // Must be last: turn off stylistic rules that conflict with Prettier.
  eslintConfigPrettier,
);
