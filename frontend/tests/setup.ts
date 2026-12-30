import "@testing-library/jest-dom/vitest";
// jsdom has no IndexedDB: a polyfill, so that assetStorage.ts operates in the
// tests as in a real browser.
import "fake-indexeddb/auto";
