// @skillissue2/core — headless engines (architecture.md §3).
// This package must never import Electron or UI code; it runs identically
// under vitest, the Electron main process, and (later) a CLI harness.

export * from './model.js';
