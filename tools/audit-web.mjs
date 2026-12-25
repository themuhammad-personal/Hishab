import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import ts from 'typescript';

const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const inputs = ['README.md', 'RESEARCH_NOTES.md', ...walk('docs'), ...walk('src'), ...walk('public')];
const inventory = [];
const controls = ['# Source Control Trace', '', 'Generated from the unchanged web source. An inventory is not a runtime parity claim.', ''];
for (const name of inputs) {
  const bytes = fs.readFileSync(name);
  const text = /\.(tsx?|css|md|js|json|html|svg|webmanifest)$/.test(name) ? bytes.toString('utf8') : null;
  inventory.push({ path: name, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), lines: text?.split('\n').length ?? null });
  if (!name.startsWith('src/') || !/\.tsx?$/.test(name)) continue;
  const ast = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const rows = [];
  const visit = node => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const attrs = node.attributes.properties.filter(p => ts.isJsxAttribute(p)).map(p => p.getText(ast));
      if (attrs.some(a => /^(onClick|onSubmit|onChange|aria-label|label|title)=/.test(a))) {
        const line = ast.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        rows.push(`- L${line} \`${node.tagName.getText(ast)}\`: ${attrs.filter(a => /^(onClick|onSubmit|onChange|aria-label|label|title|disabled|role)=/.test(a)).join(' ').replace(/\s+/g, ' ').slice(0, 900)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  if (rows.length) controls.push(`## ${name}`, '', ...rows, '');
}
fs.mkdirSync('docs/android', { recursive: true });
fs.writeFileSync('docs/android/source-inventory.json', JSON.stringify(inventory, null, 2) + '\n');
fs.writeFileSync('docs/android/controls.md', controls.join('\n') + '\n');
console.log(`Read ${inventory.length} source/doc/public assets; extracted control trace.`);