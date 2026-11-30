import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Vitest runs with `globals` off, so Testing Library registers neither its
// cleanup nor the act flag by itself (R27).
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// The tree is unmounted first and the globals are restored after it: unmounting runs the effects
// that are still waiting, and those may need a stub (`IntersectionObserver` does not exist in
// jsdom). A test file does not call `vi.unstubAllGlobals()` in its own `afterEach`, because that
// hook runs before this one.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// jsdom has no scrolling; the router asks for it on every navigation.
if (typeof window !== "undefined") window.scrollTo = () => {};
