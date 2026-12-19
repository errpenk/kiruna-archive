interface Entry {
  id: number;
  date: string;
  title: string;
  description: string;
}

export interface InsideRecord extends Entry {
  kind: 'event' | 'document';
  category: 'mine' | 'urban' | 'infra' | 'social' | 'env';
  era: 'industrial' | 'growth' | 'relocation';
  featured: boolean;
  latitude: number;
  longitude: number;
  location: string;
  tags: string[];
  stakeholders: string[];
  sources: { title: string; url: string }[];
  emoji?: string;
}

export interface OutsideRecord extends Entry {
  actor: string;
  field: string;
  label: string;
  hasImage: boolean;
}

export type Fields = Record<string, { cls: string; color: string }>;
export interface Chart {
  labels: (string | string[])[];
  datasets: { label?: string; data: number[] }[];
  measure?: string;
}
export interface Keyword { word: string; count: number }
interface Sentiment { total: number; positive: number; negative: number; neutral: number }
export interface Discourse {
  coverage?: Record<string, number>;
  charts: Record<string, Chart>;
  words: Record<string, Keyword[]>;
  keywords: Record<string, Record<string, Keyword[]>>;
  tables: {
    xrTagCounts: { topic: string; count: number }[];
    xrViewTag: { topic: string; views: number }[];
    rpSubData: { subreddit: string; count: number }[];
    xrTagSent: (Sentiment & { topic: string })[];
    rrTopicData: Record<string, Sentiment & { compound: number; records?: number }>;
  };
}

export interface Collections {
  inside: { records: InsideRecord[]; nextId: number };
  outside: { records: OutsideRecord[]; nextId: number; fields: Fields };
  discourse: Discourse;
}
