import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll } from "vitest";
import { initI18n } from "../src/i18n/index.js";

// jsdom lacks the layout APIs React Flow and Radix probe for.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(globalThis, { ResizeObserver: globalThis.ResizeObserver ?? ResizeObserverStub });
if (!window.matchMedia) {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }),
  });
}
if (!("DOMMatrixReadOnly" in window)) {
  class DOMMatrixReadOnlyStub {
    m22 = 1;
  }
  Object.assign(window, { DOMMatrixReadOnly: DOMMatrixReadOnlyStub });
}

beforeAll(() => {
  initI18n("en");
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});
