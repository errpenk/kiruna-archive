import type { Source } from '../../../lib/archive-search.mts';

export type Page = 'home' | 'archive' | 'timeline2' | 'gallery' | 'discourse' | 'chat';
export type SearchResult = {
  key: string; year: number | null; title: string; meta: string; sourceLabel: string; color: string;
} & ({source: 'inside'; id: number} | {source: 'outside'; docIdx: number});

export interface GalleryItem {
  id: string;
  year: number;
  title: string;
  meta: string;
  imgUrl: string;
  color?: string;
}
export interface GalleryGroup {
  year: string;
  label: string;
  items: Array<GalleryItem & {previewUrl: string; gradient: string}>;
}

export interface ChatSource extends Source {
  language?: string;
  seendate?: string;
  jumpLabel?: string;
}
export interface ChatAction {
  kind: string;
  label: string;
  style?: string;
  external?: boolean;
  disabled?: boolean;
  value?: string;
}
export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  pending?: boolean;
  sources?: ChatSource[];
  actions?: ChatAction[];
}

export interface Comparison {
  desc: string;
  sections: Array<{
    label: string; type?: string; max?: number; tone?: import('../discourse/keyword-phrasing').KeywordTone;
    rows?: Array<{name: string; val: string; color: string; n: number; noBar?: boolean}>;
    sets?: Array<{name: string; color: string; words: Array<{w: string; c: number}>}>;
  }>;
}
