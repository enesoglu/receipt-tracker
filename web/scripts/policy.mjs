import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import assert from 'node:assert/strict';

const motionUtilities = /\b(?:transition|animate|duration|delay|ease)(?:-|\b)/;
const motionCSS =
  /(?:^|[;{\s])(?:-\w+-)?(?:transition|animation|scroll-behavior)[\w-]*\s*:|@(?:-\w+-)?keyframes\b|::view-transition/i;
const motionAPI = /\.\s*(?:animate|startViewTransition)\s*\(|\bscroll-smooth\b/;
const sharedMotionCSS = join('src', 'styles', 'motion.css');
const sharedThemeMotion = join('src', 'styles', 'theme-motion.ts');

function hasStrayMotion(path, source) {
  if (path.endsWith('.css'))
    return path !== sharedMotionCSS && motionCSS.test(source);
  return (
    (path.endsWith('.tsx') && motionUtilities.test(source)) ||
    (/\.[jt]sx?$/.test(path) &&
      path !== sharedThemeMotion &&
      motionAPI.test(source))
  );
}

assert.equal(hasStrayMotion('Button.tsx', 'className="motion-press"'), false);
assert.equal(
  hasStrayMotion('Button.tsx', 'className="hover:transition-all"'),
  true,
);
assert.equal(
  hasStrayMotion('screen.css', '.row { animation: slide 1s }'),
  true,
);
assert.equal(hasStrayMotion('screen.ts', 'row.animate(frames)'), true);
assert.equal(
  hasStrayMotion(sharedMotionCSS, '.row { transition: scale 120ms }'),
  false,
);

function* walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const failures = [];
for (const path of walk('src')) {
  const source = readFileSync(path, 'utf8');
  if (path.endsWith('.tsx')) {
    if (!path.endsWith('.test.tsx')) {
      const file = ts.createSourceFile(
        path,
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const components = file.statements.filter(
        (statement) =>
          ts.isFunctionDeclaration(statement) &&
          statement.name &&
          /^[A-Z]/.test(statement.name.text),
      );
      if (components.length > 1)
        failures.push(
          `${path}: each React component needs its own file (${components.map((component) => component.name.text).join(', ')})`,
        );
    }
    if (/#[\da-f]{3,8}\b/i.test(source))
      failures.push(`${path}: hex colours must come from tokens`);
    if (/\b[\w-]+-\[[^\]]+\]|\[[\w-]+:[^\]]+\]|\b[\w-]+-\([^)]*\)/.test(source))
      failures.push(
        `${path}: Tailwind arbitrary values/properties are forbidden`,
      );
  }
  if (hasStrayMotion(path, source))
    failures.push(`${path}: use shared motion presets`);
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else console.log('UI token and shared-motion policy passed.');
