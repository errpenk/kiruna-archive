// Contract shared by the Express adapter and the browser search module.
export interface Entry {
  heading: string; text: string; pageId: string; sectionId: string; locationLabel: string;
  dataset?: string; sourceType?: string; year?: number; docIdx?: number; eventId?: number; dataKind?: string;
}
export interface Locator extends Partial<Entry> {
  type?: string; matchText?: string; query?: string; highlightText?: string;
}
export interface Source {
  title: string; url: string; domain: string; snippet: string;
  kind?: string; sourceType?: string; locationLabel?: string; locator?: Locator | null;
  pageId?: string; sectionId?: string; heading?: string; answerText?: string;
}
export interface Chunk extends Entry { headingTokens: Set<string>; bodyTokens: Set<string> }
export function tokenize(value: string): string[];
export function extractQuestionYears(value: string): number[];
export function localizeForQuestion(question: string, messages: Record<'zh'|'en'|'it', string>): string;
export function archiveExcerpts(question: string, sources: Source[]): string;
export function archiveSourceFromHit(hit: Entry): Source;
export function isLocatableArchiveSource(source: Source): boolean;
export function createArchiveIndex(entries: Entry[]): Chunk[];
export function searchArchiveIndex(question: string, index: Chunk[], limit: number, options?: {allowFallback?: boolean}): Chunk[];
