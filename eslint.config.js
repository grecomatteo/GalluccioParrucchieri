// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');
const globals = require('globals');

const { configurazioneDesign } = require('./scripts/eslint-design');

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  ...configurazioneDesign,
  {
    files: ['scripts/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/__tests__/**', '**/*.test.{js,jsx,ts,tsx}'],
    languageOptions: { globals: globals.jest },
  },
  {
    ignores: [
      'dist/*',
      'dist-schermate/*',
      'schermate/*',
      '.expo/*',
      'coverage/*',
      'prove-locali/*',
      '.claude/skills/*',
      '.agents/*',
      'servizi/*',
    ],
  },
]);
