import { describe, expect, it, vi } from "vitest";

vi.mock("@decky/ui", () => ({ findModuleExport: vi.fn() }));
vi.mock("./backend", () => ({ logEvent: vi.fn() }));

import { findNavSoundPlayer, isNavSoundPlayer, muteNavSounds } from "./navSounds";

class Player {
  played: unknown[] = [];
  PlayNavSound(...args: unknown[]) {
    this.played.push(args[0]);
  }
  SuppressImminentNavSound() {}
}

describe("findNavSoundPlayer", () => {
  it("uses findModuleExport when it finds the player", () => {
    const p = new Player();
    const found = findNavSoundPlayer({ findModuleExport: () => p, findVar: () => null });
    expect(found).toEqual({ player: p, source: "findModuleExport" });
  });

  it("falls back to findVar, including when findModuleExport throws", () => {
    const p = new Player();
    const found = findNavSoundPlayer({
      findModuleExport: () => {
        throw new Error("no webpack");
      },
      findVar: (f) => (f(p) ? p : null),
    });
    expect(found?.source).toBe("findVar");
  });

  it("returns null when neither finds it", () => {
    expect(findNavSoundPlayer({ findModuleExport: () => ({}), findVar: undefined })).toBeNull();
  });

  it("only accepts objects with both methods", () => {
    expect(isNavSoundPlayer(new Player())).toBe(true);
    expect(isNavSoundPlayer({ PlayNavSound() {} })).toBe(false);
    expect(isNavSoundPlayer(null)).toBe(false);
  });
});

describe("muteNavSounds", () => {
  it("silences PlayNavSound until restored, then the prototype method is back", () => {
    const p = new Player();
    const restore = muteNavSounds({ player: p, source: "findVar" });
    p.PlayNavSound(1);
    expect(p.played).toEqual([]);
    restore();
    restore(); // twice is harmless
    expect(Object.prototype.hasOwnProperty.call(p, "PlayNavSound")).toBe(false);
    p.PlayNavSound(2);
    expect(p.played).toEqual([2]);
  });

  it("puts back an own-property PlayNavSound", () => {
    const own = vi.fn();
    const p = { PlayNavSound: own, SuppressImminentNavSound() {} };
    muteNavSounds({ player: p, source: "findModuleExport" })();
    expect(p.PlayNavSound).toBe(own);
  });

  it("throws when the player wasn't found", () => {
    expect(() => muteNavSounds(null)).toThrow(/not found/);
  });
});

describe("findNavSoundPlayer defaults", () => {
  it("uses DFL.findVar from the global when no finders are given", () => {
    const p = new Player();
    (globalThis as any).DFL = { findVar: (f: (v: unknown) => boolean) => (f(p) ? p : null) };
    try {
      expect(findNavSoundPlayer()?.source).toBe("findVar");
    } finally {
      delete (globalThis as any).DFL;
    }
  });
});
