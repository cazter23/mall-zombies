// Smoke test for TypeScript compatibility: verifies Node executes .test.ts directly with erasable types,
// imports existing .js modules cleanly, and tsconfig.json keeps JS+TS coexistence enabled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bossRush } from '../src/config/bossRush.js';

interface TsConfigShape {
  compilerOptions: {
    allowJs: boolean;
    noEmit: boolean;
    strict: boolean;
    erasableSyntaxOnly: boolean;
    allowImportingTsExtensions: boolean;
  };
}

test('TypeScript test files run natively in Node and import src/ JS modules', () => {
  const order: readonly string[] = bossRush.rules.bossOrder;
  assert.ok(order.length >= 5, 'bossOrder should list the Boss Rush roster');
});

test('tsconfig.json preserves gradual JS+TS coexistence and native Node type stripping', () => {
  const cfg = JSON.parse(readFileSync('tsconfig.json', 'utf8')) as TsConfigShape;
  assert.equal(cfg.compilerOptions.allowJs, true);
  assert.equal(cfg.compilerOptions.noEmit, true);
  assert.equal(cfg.compilerOptions.strict, true);
  assert.equal(cfg.compilerOptions.erasableSyntaxOnly, true);
  assert.equal(cfg.compilerOptions.allowImportingTsExtensions, true);
});
