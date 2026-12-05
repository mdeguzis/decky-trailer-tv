import { describe, expect, it } from "vitest";
import { filterBySearch, matchesSearch } from "./search";

describe("matchesSearch", () => {
  it("ignores case, accents and trademark signs", () => {
    expect(matchesSearch("PixelJunk™ Shooter", "pixeljunk shooter")).toBe(true);
    expect(matchesSearch("Pokémon-like", "pokemon")).toBe(true);
    expect(matchesSearch("NieR:Automata®", "nier")).toBe(true);
  });
  it("needs every word, in any order", () => {
    expect(matchesSearch("FINAL FANTASY X/X-2 HD Remaster", "fant fin")).toBe(true);
    expect(matchesSearch("FINAL FANTASY X/X-2 HD Remaster", "final doom")).toBe(false);
  });
  it("matches everything for an empty or blank query", () => {
    expect(matchesSearch("Anything", "")).toBe(true);
    expect(matchesSearch("Anything", "   ")).toBe(true);
  });
});

describe("filterBySearch", () => {
  const items = [{ name: "Hades" }, { name: "Hades II" }, { name: "Celeste" }];
  it("keeps the matching items in order", () => {
    expect(filterBySearch(items, "hades")).toEqual([{ name: "Hades" }, { name: "Hades II" }]);
  });
  it("returns the same list for a blank query", () => {
    expect(filterBySearch(items, " ")).toBe(items);
  });
});
