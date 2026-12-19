export type Counts = Record<string, number>;
export interface Summary {
  total: number;
  scored: number;
  sentiment: Counts;
  languages: Counts;
  relevance: Counts;
  topics: Counts;
  keywords: Counts;
}
export interface Study { id: number; title: string; created: string; summary: Summary }
export interface Result {
  summary: Summary;
  rows: Record<string, string | number | null>[];
  id?: number;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/workspace/" + path, {
    ...init,
    headers: {"X-Kiruna-Workspace": "1", ...init?.headers}
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed. Please try again.");
  return result;
}

export function download(name: string, data: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], {type}));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
