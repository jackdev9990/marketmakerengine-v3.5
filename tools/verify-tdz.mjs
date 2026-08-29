/* Using a `const` before the line that declares it, in the same scope.
 *
 * JavaScript calls this the temporal dead zone: the name exists, so nothing is "undefined" - the
 * reference THROWS. Inside a try/catch that guards a renderer, the throw is swallowed and the
 * feature is simply absent, with no error and no gap on screen to notice. That is exactly what
 * happened to the TPO pane: `legendH` moved into the overlay section, TPO reads it a hundred and
 * eighty lines earlier, and the pane was dead for a day before anyone looked for it.
 *
 * A nested function is NOT flagged: `function f() { return x; } const x = 1;` is legal and normal,
 * because f runs after the declaration. Only a reference that executes in the same run of the same
 * block, textually before the declaration, is a real dead-zone hit.
 */

import ts from 'typescript';
import { readFileSync, readdirSync } from 'node:fs';

const FILES = [
  'web/app.js', 'web/shell.js',
  ...readdirSync('web/lib').filter((f) => f.endsWith('.js')).map((f) => `web/lib/${f}`),
];

let hits = 0;

for (const file of FILES) {
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);

  /** Walk one scope: collect its let/const names, then look for earlier references. */
  const walkScope = (scopeNode, statements) => {
    const declared = new Map();   // name -> position of its declaration
    for (const st of statements) {
      if (!ts.isVariableStatement(st)) continue;
      const flags = st.declarationList.flags;
      if (!(flags & ts.NodeFlags.Let) && !(flags & ts.NodeFlags.Const)) continue;
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && !declared.has(d.name.text)) declared.set(d.name.text, d.name.pos);
      }
    }
    if (!declared.size) return;

    /* References that execute in THIS run of the scope.
     *
     * Two things must not be flagged. A nested FUNCTION legitimately refers forward, because it
     * runs after the declaration - those subtrees are skipped entirely. And a nested BLOCK that
     * declares the same name again is a DIFFERENT variable that merely shares a spelling; without
     * tracking that, every `const s` inside an if-block reads as a dead-zone hit against an
     * unrelated `const s` further down. Shadowed names are dropped for that subtree only. */
    const visit = (node, shadowed) => {
      if (node !== scopeNode
        && (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node)
          || ts.isArrowFunction(node) || ts.isMethodDeclaration(node)
          || ts.isClassDeclaration(node) || ts.isClassExpression(node))) return;

      if (node !== scopeNode && ts.isBlock(node)) {
        const inner = new Set(shadowed);
        for (const st of node.statements) {
          if (!ts.isVariableStatement(st)) continue;
          for (const d of st.declarationList.declarations) {
            if (ts.isIdentifier(d.name)) inner.add(d.name.text);
          }
        }
        ts.forEachChild(node, (c) => visit(c, inner));
        return;
      }

      if (ts.isIdentifier(node) && !shadowed.has(node.text)) {
        const at = declared.get(node.text);
        const parent = node.parent;
        const isDeclName = parent && ts.isVariableDeclaration(parent) && parent.name === node;
        const isProperty = parent && ts.isPropertyAccessExpression(parent) && parent.name === node;
        const isKey = parent && ts.isPropertyAssignment(parent) && parent.name === node;
        /* An IMPORT or EXPORT clause is never a dead-zone reference, in either half. Import
           bindings are hoisted, so the local name is live before the first statement runs; and in
           `import { A as B }` the token `A` names the OTHER module's export and creates no local
           binding at all - so a module that imports someone else's `A` while exporting its own
           read as using its own `A` sixty lines early. It compiles, it runs, and the gate cried
           wolf, which is worse than silence: a red anyone has learned to wave through stops
           carrying information. */
        const isModuleClause = parent && (ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)
          || ts.isImportClause(parent) || ts.isNamespaceImport(parent));
        if (at !== undefined && node.pos < at && !isDeclName && !isProperty && !isKey && !isModuleClause) {
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          const dline = sf.getLineAndCharacterOfPosition(at).line + 1;
          console.error(`  ${file}:${line}  '${node.text}' is used before its declaration on line ${dline}`);
          hits++;
        }
      }
      ts.forEachChild(node, (c) => visit(c, shadowed));
    };
    ts.forEachChild(scopeNode, (c) => visit(c, new Set()));
  };

  const scan = (node) => {
    if (ts.isSourceFile(node)) walkScope(node, node.statements);
    else if (ts.isBlock(node)) walkScope(node, node.statements);
    ts.forEachChild(node, scan);
  };
  scan(sf);
}

console.log(`temporal dead zone hits: ${hits}`);
process.exitCode = hits ? 1 : 0;
