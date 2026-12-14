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
    // Each download (`download-photos`, `download-video` next) is its own feature slice on
    // purpose, though the one page is its only consumer: it is a user action with its own model,
    // not part of the page (see README). Other features still get the rule.
    // `entities/product` has two consumers (`pages/home`, `features/download-photos`), but Steiger
    // ignores references from files with this rule off, so it sees only one and needs it off too.
    files: ['./src/features/download-*/**', './src/entities/product/**'],
    rules: {
      'fsd/insignificant-slice': 'off',
    },
  },
]);
