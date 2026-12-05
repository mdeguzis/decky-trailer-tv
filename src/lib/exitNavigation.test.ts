import { describe, expect, it, vi } from "vitest";
import { EXIT_BACK_CHECK_MS, EXIT_BACK_HOPS, isTrailerTvPath, leaveTrailerTv } from "./exitNavigation";

// A fake router: a history stack, Back pops it, timers run on demand.
function fakeRouter(history: string[]) {
  const stack = [...history];
  const timers: (() => void)[] = [];
  const deps = {
    navigateBack: vi.fn(() => {
      stack.pop();
    }),
    currentPath: () => stack[stack.length - 1] ?? "/",
    schedule: vi.fn((fn: () => void, ms: number) => {
      expect(ms).toBe(EXIT_BACK_CHECK_MS);
      timers.push(fn);
    }),
    onHop: vi.fn(),
    onStuck: vi.fn(),
  };
  const flush = () => {
    while (timers.length) timers.shift()!();
  };
  return { deps, flush, stack };
}

describe("isTrailerTvPath", () => {
  it("matches the player route with or without Steam's prefix", () => {
    expect(isTrailerTvPath("/routes/trailer-tv")).toBe(true);
    expect(isTrailerTvPath("/trailer-tv/")).toBe(true);
    expect(isTrailerTvPath("/routes/trailer-tv-settings")).toBe(false);
    expect(isTrailerTvPath("/routes/library/home")).toBe(false);
  });
});

describe("leaveTrailerTv", () => {
  it("goes back once when that leaves Trailer TV", () => {
    const { deps, flush, stack } = fakeRouter(["/routes/library/home", "/routes/trailer-tv"]);
    leaveTrailerTv(deps);
    flush();
    expect(deps.navigateBack).toHaveBeenCalledTimes(1);
    expect(stack).toEqual(["/routes/library/home"]);
    expect(deps.onHop).not.toHaveBeenCalled();
    expect(deps.onStuck).not.toHaveBeenCalled();
  });

  it("keeps going back past stacked Trailer TV entries", () => {
    const { deps, flush, stack } = fakeRouter([
      "/routes/library/home",
      "/routes/trailer-tv",
      "/routes/trailer-tv",
    ]);
    leaveTrailerTv(deps);
    flush();
    expect(deps.navigateBack).toHaveBeenCalledTimes(2);
    expect(stack).toEqual(["/routes/library/home"]);
    expect(deps.onHop).toHaveBeenCalledWith("/routes/trailer-tv", EXIT_BACK_HOPS - 1);
  });

  it("gives up after a few hops and reports it", () => {
    const { deps, flush } = fakeRouter(Array(10).fill("/routes/trailer-tv"));
    leaveTrailerTv(deps);
    flush();
    expect(deps.navigateBack).toHaveBeenCalledTimes(EXIT_BACK_HOPS);
    expect(deps.onStuck).toHaveBeenCalledWith("/routes/trailer-tv");
  });

  it("works without the optional callbacks", () => {
    const { deps, flush } = fakeRouter(Array(10).fill("/routes/trailer-tv"));
    const bare = { navigateBack: deps.navigateBack, currentPath: deps.currentPath, schedule: deps.schedule };
    leaveTrailerTv(bare);
    expect(() => flush()).not.toThrow();
    expect(deps.navigateBack).toHaveBeenCalledTimes(EXIT_BACK_HOPS);
  });
});
