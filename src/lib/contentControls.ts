// Settings > Content controls: Steam's content descriptors (ids and wording
// as the store uses them) and the adult user tags. Mirrors lib/content_policy.py.

export const DESCRIPTORS: { id: number; label: string }[] = [
  { id: 1, label: "Some Nudity or Sexual Content" },
  { id: 2, label: "Frequent Violence or Gore" },
  { id: 3, label: "Adult Only Sexual Content" },
  { id: 4, label: "Frequent Nudity or Sexual Content" },
  { id: 5, label: "General Mature Content" },
];

export const DEFAULT_BLOCKED_DESCRIPTORS = [1, 3, 4];

// Verified against Steam's popular tag list (2026-11-29).
export const ADULT_TAGS: { tagid: number; name: string }[] = [
  { tagid: 12095, name: "Sexual Content" },
  { tagid: 6650, name: "Nudity" },
  { tagid: 9130, name: "Hentai" },
];
export const ADULT_TAG_IDS = new Set(ADULT_TAGS.map((t) => t.tagid));

/** The descriptor ids that end up blocked (family-friendly blocks them all). */
export function effectiveDescriptors(familyFriendly: boolean, blocked: number[]): number[] {
  return familyFriendly ? DESCRIPTORS.map((d) => d.id) : [...new Set(blocked)].sort((a, b) => a - b);
}

/** Toggle one descriptor in the stored list. */
export function toggleDescriptor(blocked: number[], id: number, on: boolean): number[] {
  const next = new Set(blocked);
  if (on) next.add(id);
  else next.delete(id);
  return [...next].sort((a, b) => a - b);
}

/**
 * Tags offered in the picker: adult tags are hidden while they're blocked,
 * except ones already picked, so they can still be unticked.
 */
export function pickerTags<T extends { tagid: number }>(tags: T[], blockAdultTags: boolean, picked: number[]): T[] {
  if (!blockAdultTags) return tags;
  return tags.filter((t) => !ADULT_TAG_IDS.has(t.tagid) || picked.includes(t.tagid));
}
