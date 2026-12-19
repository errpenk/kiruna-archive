import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Run a view's functions in the existing isolated DOM fixtures. Transpile the
// TypeScript source without bundling or changing the identifiers used by spies.
export async function section(view, name) {
  const viewSource = await readFile(new URL('../src/site/' + view + '.ts', import.meta.url), 'utf8');
  const source = viewSource.split('// #region ' + name + '\n')[1]?.split('// #endregion')[0];
  if (!source) throw new Error('Missing view section ' + view + '/' + name);
  return ts.transpile(source, {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None});
}

// The chart fixtures supply the browser globals and stop before mounting Vue.
export async function discourseController() {
  const source = await readFile(new URL('../src/site/discourse.ts', import.meta.url),'utf8');
  return ts.transpile(source.slice(source.indexOf('function initDiscourse(')), {target:ts.ScriptTarget.ES2022});
}
