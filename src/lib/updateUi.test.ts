import { describe, expect, it } from "vitest";
import { compareVersions, extractDevBuildSha, isSameDevBuild, updateView } from "./updateUi";
import type { UpdateCheckResult, UpdateStatus } from "./backend";

const check = (over: Partial<UpdateCheckResult> = {}): UpdateCheckResult => ({
  success: true,
  current_version: "0.7.0",
  latest_version: "0.8.0",
  has_update: true,
  release_notes: "notes",
  ...over,
});
const status = (state: UpdateStatus["state"]): UpdateStatus =>
  ({ state, stage: null, downloaded_bytes: null } as unknown as UpdateStatus);

describe("extractDevBuildSha / isSameDevBuild", () => {
  it("reads both dev label shapes", () => {
    expect(extractDevBuildSha("Developer build (a80b95e)")).toBe("a80b95e");
    expect(extractDevBuildSha("Developer build (v1.7.5-9860F30)")).toBe("9860f30");
    expect(extractDevBuildSha("0.8.0")).toBeNull();
  });

  it("matches the installed commit only on the developer channel", () => {
    const dev = check({ latest_version: "Developer build (a80b95e)" });
    expect(isSameDevBuild("developer", dev, "a80b95e")).toBe(true);
    expect(isSameDevBuild("developer", dev, "a80b95e+uncommitted")).toBe(true);
    expect(isSameDevBuild("developer", dev, "b6ec832")).toBe(false);
    expect(isSameDevBuild("release", dev, "a80b95e")).toBe(false);
    expect(isSameDevBuild("developer", dev, "")).toBe(false);
  });
});

describe("compareVersions", () => {
  it("compares numerically, not as strings", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBe(1);
    expect(compareVersions("v1.2", "1.2.0")).toBe(0);
    expect(compareVersions("0.7.0", "0.8.0")).toBe(-1);
    expect(compareVersions("Developer build (x)", "0.8.0")).toBeNull();
  });
});

describe("updateView", () => {
  it("starts on Check with no notice", () => {
    expect(updateView("release", null, null, "")).toEqual({ action: "check", notice: null, showReleaseNotesButton: false });
  });

  it("offers Update + release notes when newer", () => {
    expect(updateView("release", check(), null, "")).toEqual({ action: "update", notice: "available", showReleaseNotesButton: true });
  });

  it("says up to date when the dev build is the installed one", () => {
    const v = updateView("developer", check({ latest_version: "Developer build (a80b95e)" }), null, "a80b95e");
    expect(v.action).toBe("check");
    expect(v.notice).toBe("up-to-date");
  });

  it("offers a downgrade when the channel's latest is older", () => {
    const v = updateView("release", check({ current_version: "0.9.0", latest_version: "0.8.0", has_update: false }), null, "");
    expect(v.action).toBe("downgrade");
  });

  it("walks installing then restart", () => {
    expect(updateView("release", check(), status("running"), "")).toMatchObject({ action: "installing", notice: "progress" });
    expect(updateView("release", check(), status("success"), "")).toMatchObject({ action: "restart", notice: "installed", showReleaseNotesButton: false });
  });

  it("reports check and install failures, and lets you check again", () => {
    expect(updateView("release", check({ success: false, error: "x" }), null, "")).toMatchObject({ action: "check", notice: "error-check" });
    expect(updateView("release", check(), status("error"), "")).toMatchObject({ action: "update", notice: "error-update" });
  });
});
