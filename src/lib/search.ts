// The search box on the Trailer Playlist, Trailer History and Skipped Games
// tabs. Case and accents don't matter, trademark signs are ignored, and every
// word typed must appear somewhere in the name ("fin fant" finds FINAL
// FANTASY). Pure so it can be tested.

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[™®©]/g, "")
    .toLowerCase();
}

export function matchesSearch(name: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = fold(name);
  return words.every((w) => haystack.includes(w));
}

export function filterBySearch<T extends { name: string }>(items: T[], query: string): T[] {
  return query.trim() ? items.filter((it) => matchesSearch(it.name, query)) : items;
}
