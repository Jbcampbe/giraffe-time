import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'dist-e2e/', 'dev-dist/', 'node_modules/', 'test-results/', 'playwright-report/', '.claude/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Game logic and world data must stay pure TypeScript: no Phaser in state/, world/ or tuning.
    files: ['src/state/**/*.ts', 'src/world/**/*.ts', 'src/tuning.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [{ name: 'phaser', message: 'Game logic must not import Phaser.' }] }],
    },
  },
  {
    // The sound synth renders plain sample arrays: no Phaser, and no WebAudio (runs in unit tests).
    files: ['src/audio/synth/**/*.ts', 'src/audio/sounds.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [{ name: 'phaser', message: 'The synth must not import Phaser.' }] }],
      'no-restricted-globals': [
        'error',
        ...['AudioContext', 'OfflineAudioContext', 'AudioBuffer', 'window', 'document'].map((name) => ({
          name,
          message: 'The synth is pure: render samples, let synthBank.ts make AudioBuffers.',
        })),
      ],
    },
  },
  {
    files: ['scripts/**', 'tests/**', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node } },
  },
);
