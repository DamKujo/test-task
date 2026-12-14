import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// The first App test in each file renders cold (first React and Mantine render, JIT) while other
// files run in parallel workers, so opening the modal can take ~1 s there against ~0.2 s alone.
// Testing Library's default 1 s for findBy*/waitFor made that first test flaky; 3 s is still
// well under Vitest's 5 s test timeout.
configure({ asyncUtilTimeout: 3000 });

// jsdom lacks these browser APIs, which Mantine relies on.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
window.ResizeObserver = ResizeObserverStub;
