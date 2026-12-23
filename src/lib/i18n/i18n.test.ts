import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { EN } from './en';
import { translate } from './index';

const holes = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();

test('every English line keeps the values of the Swedish one', () => {
  for (const [sv, en] of Object.entries(EN)) assert.equal(holes(en), holes(sv), sv);
});

test('translates, fills in values and falls back to Swedish', () => {
  assert.equal(translate('en', 'Spara'), 'Save');
  assert.equal(translate('sv', 'Spara'), 'Spara');
  assert.equal(translate('en', '{0} klipp klara', 3), '3 clips ready');
  assert.equal(translate('sv', '{0} klipp klara', 3), '3 klipp klara');
  assert.equal(translate('en', 'Finns inte i ordlistan'), 'Finns inte i ordlistan');
});

test('translates finished server messages, also one inside another', () => {
  assert.equal(translate('en', 'Laddar ner YouTube: 40 %'), 'Downloading YouTube: 40 %');
  assert.equal(translate('en', 'Inget klipp kunde renderas. Första felet: Klippet finns inte.'), "No clip could be rendered. First error: That clip doesn't exist.");
  assert.equal(translate('en', 'Klart! 2 av 3 klipp blev klara.'), 'Done! 2 of 3 clips are ready.');
});

test('every text the interface passes to tr() has English', () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const missing: string[] = [];
  for (const file of walk('src')) {
    if (!/\.tsx?$/.test(file) || file.endsWith('.test.ts')) continue;
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && node.expression.getText() === 'tr') {
        const key = node.arguments[0];
        if (key && ts.isStringLiteral(key) && /[a-zåäö]{2}/i.test(key.text) && !(key.text in EN)) missing.push(`${file}: ${key.text}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual(missing, []);
});
