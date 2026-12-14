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
    // TEMPORARY: `entities/product` has one consumer (`pages/home`) until #5 and #6 add the
    // download features that use it. Remove this override when they land.
    files: ['./src/entities/product/**'],
    rules: {
      'fsd/insignificant-slice': 'off',
    },
  },
]);
