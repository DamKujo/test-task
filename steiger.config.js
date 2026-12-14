import fsd from '@feature-sliced/steiger-plugin';
import { defineConfig } from 'steiger';

export default defineConfig([
  ...fsd.configs.recommended,
  {
    // `providers` is the conventional segment for app-wide providers on the app layer.
    files: ['./src/app/providers/**'],
    rules: {
      'fsd/segments-by-purpose': 'off',
    },
  },
  {
    // The app has one page, so every feature (Photo ZIP, Video) has one consumer. They stay
    // features anyway: each is a user action with its own model, not part of the page (see README).
    // Steiger ignores references from files with this rule off, so `entities/product`, used by
    // the page and the features, needs it off too.
    files: ['./src/features/**', './src/entities/product/**'],
    rules: {
      'fsd/insignificant-slice': 'off',
    },
  },
]);
