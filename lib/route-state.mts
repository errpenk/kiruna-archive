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

// A static archive can link to a separately hosted workspace. File uploads
// only happen after the visitor opens that site and selects a spreadsheet.
export function withWorkspace(html: string, origin?: string): string {
  let link = '', analysis = '';
  if (origin !== undefined) {
    if (origin && (!/^https?:\/\//.test(origin) || new URL(origin).origin !== origin)) {
      throw new Error('Workspace origin must be an HTTP(S) origin without a path.');
    }
    analysis = `Analyse your own data in <a href="${origin}/workplace">Workplace</a>. `;
    link = `<a href="${origin}/workplace" class="nbadge filled workspace-link" aria-label="Workplace" title="Workplace">
      <span class="brand-action">
        <span class="brand-destination">Workplace</span>
        <img src="images/brand/workplace-mark.svg" alt="">
      </span>
    </a>`;
  }
  return html.replace('<!-- workspace-link -->', link).replace('<!-- workplace-analysis -->', analysis);
}
