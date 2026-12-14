import type { BookmarkView, HistoryVisitView } from "$shared/ipc/bindings";

export function addressMatches(bookmarks: BookmarkView[], history: HistoryVisitView[]) {
  const results: { title: string; url: string }[] = [];
  const seen = new Set<string>();
  for (const row of [...bookmarks.slice(0, 12), ...history.slice(0, 12)]) {
    if (!row.url || row.url.length > 8192) continue;
    try {
      const url = new URL(row.url);
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      if (url.username || url.password || seen.has(url.href)) continue;
      seen.add(url.href);
      results.push({ url: url.href, title: row.title.slice(0, 160) });
      if (results.length === 6) break;
    } catch {
      // Ignore malformed stored addresses.
    }
  }
  return results;
}
