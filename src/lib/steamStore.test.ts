import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@decky/ui", () => ({ Navigation: { NavigateToSteamWeb: vi.fn(), NavigateBack: vi.fn() } }));
vi.mock("./backend", () => ({ logEvent: vi.fn() }));

import { backOnBlank, isBlankPage, watchBlankBack } from "./steamStore";

const BLANK = "data:text/html,%3Cbody%3E%3C%2Fbody%3E";
const STORE = "https://store.steampowered.com/app/1091500/Cyberpunk_2077/";
// History Steam's web view had after a cold first open (Bazzite, 2026-12-01).
const COLD = [{ url: BLANK }, { url: BLANK }, { url: STORE }];

describe("isBlankPage", () => {
  it("matches Steam's blank web view page only", () => {
    expect(isBlankPage(BLANK)).toBe(true);
    expect(isBlankPage(STORE)).toBe(false);
    expect(isBlankPage(undefined)).toBe(false);
  });
});

describe("backOnBlank", () => {
  it("is true once B steps back onto a blank entry", () => {
    expect(backOnBlank(BLANK, { index: 1, entries: COLD })).toBe(true);
  });
  it("is false on the store page, or while the newest entry is still loading blank", () => {
    expect(backOnBlank(STORE, { index: 2, entries: COLD })).toBe(false);
    expect(backOnBlank(BLANK, { index: 1, entries: [{ url: BLANK }, { url: BLANK }] })).toBe(false);
    expect(backOnBlank(BLANK, undefined)).toBe(false);
  });
});

describe("watchBlankBack", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as any).window = globalThis;
  });
  afterEach(() => vi.useRealTimers());

  it("closes the web view when the user goes back onto the blank page", () => {
    const view = { URL: STORE, m_history: { index: 2, entries: COLD } };
    const close = vi.fn();
    watchBlankBack(() => view, () => true, close, 100);
    vi.advanceTimersByTime(300);
    expect(close).not.toHaveBeenCalled();
    view.URL = BLANK;
    view.m_history.index = 1;
    vi.advanceTimersByTime(100);
    expect(close).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect(close).toHaveBeenCalledOnce();
  });

  it("stops once the web view route closes", () => {
    let open = true;
    const view = { URL: STORE, m_history: { index: 2, entries: COLD } };
    const close = vi.fn();
    watchBlankBack(() => view, () => open, close, 100);
    open = false;
    vi.advanceTimersByTime(100);
    view.URL = BLANK;
    view.m_history.index = 1;
    vi.advanceTimersByTime(500);
    expect(close).not.toHaveBeenCalled();
  });

  it("gives up after the time limit", () => {
    const view = { URL: STORE, m_history: { index: 2, entries: COLD } };
    const close = vi.fn();
    watchBlankBack(() => view, () => true, close, 100, 250);
    vi.advanceTimersByTime(400);
    view.URL = BLANK;
    view.m_history.index = 1;
    vi.advanceTimersByTime(500);
    expect(close).not.toHaveBeenCalled();
  });
});
