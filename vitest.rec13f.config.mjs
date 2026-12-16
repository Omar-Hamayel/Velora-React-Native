// Optional read-only dependency reuse for the isolated worktree; npm ci also works in a fresh checkout.
import { resolve } from 'node:path';
const dependencyRoot = process.env.REC13F_NODE_MODULES;
export default {
  tsconfig: 'tsconfig.rec13f.json',
  cacheDir: '.qa/rec13f/vite-cache',
  resolve: dependencyRoot ? { alias: { vitest: resolve(dependencyRoot, 'vitest/dist/index.js') } } : {},
  test: { environment: 'node', include: ['tests/rec13f-catalog.test.ts'], fileParallelism: false },
};
