export function ensurePreview(root: string, source: string, id: string): Promise<string>;
export function buildPreviews(root: string, data: Awaited<ReturnType<typeof import('./archive-data.mjs').loadArchiveData>>): Promise<void>;
