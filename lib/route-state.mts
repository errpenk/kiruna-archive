import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public/js/generated/routes.js', import.meta.url), 'utf8');

// Reuse the browser's canonical route rules without initializing any UI.
interface RouteAdapter {
  isKnown(url: URL): boolean;
  parse(url: URL): Record<string, unknown>;
  format(state: Record<string, unknown>): string;
}

export function routeState(baseUrl: string, range: { start: number; end: number; calendarYears: number }): RouteAdapter {
  const context = {
    URL, URLSearchParams,
    window:{KirunaRoutes: undefined as RouteAdapter | undefined, KirunaArchiveData:{RANGE:range},addEventListener(){}},
    document:{baseURI:baseUrl,addEventListener(){}}
  };
  vm.runInNewContext(source, context, {filename:'routes.js',timeout:1000});
  if (!context.window.KirunaRoutes) throw new Error("Route initialization failed.");
  return context.window.KirunaRoutes;
}
