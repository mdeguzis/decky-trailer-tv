// What the Updates section shows, decided in one pure place so it can be
// tested. Mirrors decky-proton-pulse's GeneralSettingsTab update block: one
// status line, then a channel dropdown beside a single action button that
// walks Check -> Update to X -> Installing -> Restart plugin.

import type { UpdateCheckResult, UpdateStatus } from "./backend";
import type { UpdateChannel } from "./types";

/** "Developer build (9860f30)" or "Developer build (v1.7.5-9860f30)" -> "9860f30". */
export function extractDevBuildSha(raw: string | null | undefined): string | null {
  const m = /([0-9a-f]{6,40})(?:\+uncommitted)?\)/i.exec(raw ?? "");
  return m ? m[1].toLowerCase() : null;
}

/**
 * The developer channel always reports has_update=true (rolling tag), so
 * compare the sha in its label with the installed .build-commit.
 */
export function isSameDevBuild(
  channel: UpdateChannel,
  check: UpdateCheckResult | null,
  buildCommit: string,
): boolean {
  if (!check?.success || channel !== "developer") return false;
  const remote = extractDevBuildSha(check.latest_version);
  const local = (buildCommit || "").split("+")[0].toLowerCase();
  return !!remote && local !== "" && local === remote;
}

/** -1 / 0 / 1 for dotted numeric versions; null when either is not numeric. */
export function compareVersions(a: string | undefined, b: string | undefined): number | null {
  const parse = (v?: string) => (/^v?\d+(\.\d+)*$/.test(v ?? "") ? v!.replace(/^v/, "").split(".").map(Number) : null);
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

export type UpdateAction = "restart" | "installing" | "update" | "downgrade" | "check";
export type UpdateNotice = "error-check" | "error-update" | "up-to-date" | "available" | "progress" | "installed" | null;

export interface UpdateView {
  action: UpdateAction;
  notice: UpdateNotice;
  showReleaseNotesButton: boolean;
}

export function updateView(
  channel: UpdateChannel,
  check: UpdateCheckResult | null,
  status: UpdateStatus | null,
  buildCommit: string,
): UpdateView {
  const updating = status?.state === "running";
  const applied = status?.state === "success";
  const hasUpdate = !!check?.has_update && !isSameDevBuild(channel, check, buildCommit);
  // Pre-release -> release can be a step back; offer it as a downgrade.
  const older = !!check?.success && !hasUpdate && compareVersions(check.current_version, check.latest_version) === 1;

  const action: UpdateAction = applied
    ? "restart"
    : updating
      ? "installing"
      : check?.success && hasUpdate
        ? "update"
        : older
          ? "downgrade"
          : "check";

  let notice: UpdateNotice = null;
  if (applied) notice = "installed";
  else if (updating) notice = "progress";
  else if (status?.state === "error") notice = "error-update";
  else if (check && !check.success) notice = "error-check";
  else if (check?.success && hasUpdate) notice = "available";
  else if (check?.success) notice = "up-to-date";

  return {
    action,
    notice,
    showReleaseNotesButton: !!check?.success && hasUpdate && !updating && !applied && !!check.release_notes,
  };
}
