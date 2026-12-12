import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

// Evaluate only the URL forms used by the static app. Never execute release code.
function imports(file, source, version) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const constants = new Map([
    ['encodeURIComponent(APP_VERSION)', 'v' + version],
    ["APP_VERSION.replace(/^v/, '')", version]
  ]);
  const urls = [];
  function value(node) {
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isTemplateExpression(node)) {
      return (
        node.head.text + node.templateSpans.map((span) => value(span.expression) + span.literal.text).join('')
      );
    }
    const key = node.getText(tree);
    assert.ok(constants.has(key), 'Unsupported asset URL expression in ' + file + ': ' + key);
    return constants.get(key);
  }
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isStringLiteralLike(node.initializer)) {
      constants.set(node.name.getText(tree), node.initializer.text);
    }
    if (ts.isImportDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier)) {
      urls.push(value(node.moduleSpecifier));
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      urls.push(value(node.arguments[0]));
    } else if (ts.isNewExpression(node) && node.expression.getText(tree) === 'Worker') {
      urls.push(value(node.arguments[0]));
    } else if (
      file === 'main.js' &&
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      node.left.getText(tree) === 'script.src'
    ) {
      urls.push(value(node.right));
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return urls;
}

export function checkRelease(root) {
  const read = (file) => readFileSync(join(root, file), 'utf8');
  const version = read('main.js').match(/const APP_VERSION = 'v(\d+\.\d+\.\d+)'/)?.[1];
  assert.ok(version, 'Missing APP_VERSION');
  const pending = new Set(['worker.js']);
  function check(file, url) {
    const [path, token] = url.split(/\?(.*)/s);
    assert.ok(
      token === 'v=' + version || token === 'v=v' + version,
      'Invalid release token in ' + file + ': ' + url
    );
    const target = relative(root, resolve(root, dirname(file), path));
    assert.ok(
      !target.startsWith('..') && statSync(join(root, target), { throwIfNoEntry: false })?.isFile(),
      'Missing release target in ' + file + ': ' + path
    );
    if (target.endsWith('.js')) pending.add(target);
    return target;
  }
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  for (const [, url] of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    if (/\.(?:js|css)\b/i.test(url) && !/^https?:/.test(url)) check('index.html', url);
  }
  assert.ok(pending.has('main.js'), 'Missing main.js entry');
  const worker = join('modules', 'engine', 'task-worker.js');
  // Set iteration includes newly discovered targets, even in cyclic graphs.
  for (const file of pending) {
    const targets = imports(file, read(file), version).map((url) => check(file, url));
    if (file === 'main.js') assert.ok(targets.includes(worker), 'Missing task worker');
    if (file === worker || file === 'worker.js')
      assert.ok(targets.length, 'Missing worker imports in ' + file);
  }
  return { version, files: pending.size };
}

if (import.meta.main) {
  const { version, files } = checkRelease(process.cwd());
  console.log('Verified release', version, 'across', files, 'scripts and index.html');
}
