// Settings tab: the plugin update block, laid out and behaving like
// decky-proton-pulse's (GeneralSettingsTab "Plugin Update"):
//   - header "Check for Updates" with the installed version + commit at right
//   - one colored status line (up to date / available / progress / error)
//   - a channel dropdown beside ONE action button that walks
//     Check for Updates -> Update to X -> Installing... -> Restart plugin
//     (or "Downgrade to X" when the channel's latest is older)
//   - Y opens the release notes anywhere on the tab; a Release Notes button
//     appears while an update is waiting
// Installing stages the files; the user restarts on their own time.

import { useEffect, useRef, useState } from "react";
import { DialogButton, Dropdown, Focusable } from "@decky/ui";
import { toaster } from "@decky/api";
import {
  checkForUpdate,
  applyUpdate,
  getUpdateStatus,
  getSettings,
  setSettings,
  getPluginVersion,
  getBuildCommit,
  logEvent,
} from "../../lib/backend";
import type { UpdateCheckResult, UpdateStatus } from "../../lib/backend";
import type { UpdateChannel } from "../../lib/types";
import { formatVersion } from "../../lib/formatVersion";
import { triggerReload } from "../../lib/updateReload";
import { updateView } from "../../lib/updateUi";
import { showReleaseNotesModal } from "../ReleaseNotesModal";
import { DebugSection } from "../DebugSection";
import { PlayerSettingsSection } from "../PlayerSettingsSection";
import { ContentControlsSection } from "../ContentControlsSection";
import { RestartNeededRow } from "../RestartNeededRow";
import { SteamScreensaverNotice } from "../SteamScreensaverNotice";

const PLUGIN_NAME = "decky-trailer-tv";
const TITLE = "Trailer TV";
const CHECK_TIMEOUT_MS = 20000;

const CHANNEL_OPTIONS: { data: UpdateChannel; label: string }[] = [
  { data: "release", label: "Release" },
  { data: "pre-release", label: "Pre-release" },
  { data: "developer", label: "Developer (rolling)" },
];

// Same section chrome as proton-pulse's sectionStyle().
const sectionStyle: React.CSSProperties = {
  margin: 0,
  padding: "16px 0 18px",
  borderTop: "1px solid rgba(255,255,255,0.07)",
  overflow: "hidden",
};
const noticeStyle = (color: string): React.CSSProperties => ({ fontSize: 11, color, marginBottom: 8 });

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => window.setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms)),
  ]);
}

export function SettingsTab() {
  const [channel, setChannel] = useState<UpdateChannel>("release");
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [reloading, setReloading] = useState(false);
  const [version, setVersion] = useState("...");
  const [buildCommit, setBuildCommit] = useState("");
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    void getSettings().then((s) => {
      if (s.updateChannel) setChannel(s.updateChannel);
    });
    void getPluginVersion().then(setVersion).catch(() => setVersion("?"));
    void getBuildCommit().then(setBuildCommit).catch(() => setBuildCommit(""));
  }, []);

  const stopPoll = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };
  useEffect(() => () => stopPoll(), []);

  const startPoll = () => {
    stopPoll();
    pollRef.current = window.setInterval(() => {
      getUpdateStatus()
        .then((s) => {
          setStatus(s);
          if (s.state === "running") return;
          stopPoll();
          logEvent(s.state === "error" ? "ERROR" : "INFO", "update finished", {
            state: s.state, version: s.version, error: s.error,
          });
          if (s.state === "error") toaster.toast({ title: TITLE, body: `Update failed: ${s.error}` });
        })
        .catch((e) => logEvent("WARNING", "get_update_status poll error", { error: String(e) }));
    }, 2000);
  };

  const selectChannel = (next: UpdateChannel) => {
    setChannel(next);
    setCheckResult(null);
    setStatus(null);
    void setSettings({ updateChannel: next });
    logEvent("INFO", "update channel changed", { channel: next });
  };

  const handleCheck = async () => {
    setChecking(true);
    setCheckResult(null);
    try {
      const result = await withTimeout(checkForUpdate(channel), CHECK_TIMEOUT_MS, "check_for_update");
      setCheckResult(result);
      logEvent("INFO", "check_for_update result", {
        success: result.success, has_update: result.has_update, latest: result.latest_version, channel,
      });
    } catch (e) {
      logEvent("WARNING", "check_for_update failed", { error: String(e), channel });
      setCheckResult({ success: false, current_version: version, error: "Failed to check for updates." });
    } finally {
      setChecking(false);
    }
  };

  const handleInstall = async () => {
    if (!checkResult?.zip_url || !checkResult.latest_version) return;
    logEvent("INFO", "starting plugin update", { version: checkResult.latest_version, zip_url: checkResult.zip_url });
    const result = await applyUpdate(checkResult.zip_url, checkResult.latest_version).catch((e) => ({
      ok: false, error: String(e),
    }));
    if (!result.ok) {
      logEvent("ERROR", "apply_update rejected", { error: result.error });
      toaster.toast({ title: TITLE, body: `Update failed: ${result.error}` });
      return;
    }
    // Show the progress line right away instead of waiting for the first poll.
    setStatus({
      state: "running", stage: "downloading", downloaded_bytes: 0, total_bytes: null,
      progress_fraction: null, version: checkResult.latest_version, error: null,
      started_at: Math.round(Date.now() / 1000), finished_at: null,
    });
    startPoll();
  };

  const handleRestart = async () => {
    setReloading(true);
    const outcome = await triggerReload(PLUGIN_NAME);
    logEvent("INFO", "restart plugin requested", { outcome });
    if (outcome === "failed") {
      setReloading(false);
      toaster.toast({ title: TITLE, body: "Could not auto-restart. Restart Decky Loader or Steam manually." });
    }
  };

  const view = updateView(channel, checkResult, status, buildCommit);
  const pct = status?.progress_fraction != null ? Math.round(status.progress_fraction * 100) : null;
  const latest = formatVersion(checkResult?.latest_version);

  const openReleaseNotes = () => {
    const pending = checkResult?.success && view.action === "update" && checkResult.release_notes;
    showReleaseNotesModal(
      pending
        ? {
            channel,
            initial: {
              version: checkResult!.latest_version ?? "",
              body: checkResult!.release_notes ?? "",
              releaseUrl: checkResult!.release_url,
              publishedAt: checkResult!.published_at,
              isPrerelease: channel === "pre-release",
              isDeveloper: channel === "developer",
            },
          }
        : { channel },
    );
    logEvent("INFO", "release notes opened", { channel, seeded: !!pending });
  };

  const actionButton = (() => {
    switch (view.action) {
      case "restart":
        return (
          <DialogButton onClick={() => void handleRestart()} disabled={reloading} style={{ fontSize: 12, color: "#4caf50" }}>
            {reloading ? "Restarting..." : "Restart plugin"}
          </DialogButton>
        );
      case "installing":
        return <DialogButton disabled style={{ fontSize: 12 }}>Installing...</DialogButton>;
      case "update":
        return <DialogButton onClick={() => void handleInstall()} style={{ fontSize: 12 }}>{`Update to ${latest}`}</DialogButton>;
      case "downgrade":
        return (
          <DialogButton onClick={() => void handleInstall()} style={{ fontSize: 12, color: "#fb923c" }}>
            {`Downgrade to ${latest}`}
          </DialogButton>
        );
      default:
        return (
          <DialogButton onClick={() => void handleCheck()} disabled={checking} style={{ fontSize: 12 }}>
            {checking ? "Checking..." : "Check for Updates"}
          </DialogButton>
        );
    }
  })();

  return (
    <Focusable onOptionsActionDescription="Release Notes" onOptionsButton={openReleaseNotes}>
      <div style={{ ...sectionStyle, borderTop: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#eef7ff" }}>Check for Updates</div>
          <div style={{ fontSize: 11, color: "#7a9bb5", fontFamily: "monospace", textAlign: "right" }}>
            <div>{formatVersion(version)}</div>
            {buildCommit && <div style={{ fontSize: 10, color: "#5a7a8f" }}>{buildCommit}</div>}
          </div>
        </div>

        <RestartNeededRow />
        <SteamScreensaverNotice />
        {view.notice === "error-check" && (
          <div style={noticeStyle("#ef5350")}>{checkResult?.error ?? "Failed to check for updates."}</div>
        )}
        {view.notice === "error-update" && <div style={noticeStyle("#ef5350")}>Update failed: {status?.error}</div>}
        {view.notice === "up-to-date" && (
          <div style={noticeStyle("#4caf50")}>{`Up to date (latest ${channel}: ${latest})`}</div>
        )}
        {view.notice === "available" && (
          <div style={noticeStyle("#ffb74d")}>
            {`Update available: ${formatVersion(checkResult?.current_version)} -> ${latest}`}
          </div>
        )}
        {view.notice === "progress" && (
          <div style={noticeStyle("#7f9bb2")}>
            {status?.stage === "extracting" ? "Extracting..." : `Downloading...${pct != null ? ` ${pct}%` : ""}`}
          </div>
        )}
        {view.notice === "installed" && (
          <div
            style={{
              fontSize: 12, color: "#4caf50", marginBottom: 8, padding: "8px 12px",
              background: "rgba(76,175,80,0.1)", border: "1px solid rgba(76,175,80,0.3)", borderRadius: 4,
            }}
          >
            {formatVersion(status?.version)} installed. Restart the plugin to apply, on your own time.
          </div>
        )}

        <Focusable style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: 10 }} flow-children="horizontal">
          <Dropdown
            rgOptions={CHANNEL_OPTIONS}
            selectedOption={channel}
            onChange={(o) => selectChannel(o.data as UpdateChannel)}
            disabled={view.action === "installing"}
          />
          {actionButton}
        </Focusable>

        {view.showReleaseNotesButton && (
          <Focusable style={{ marginTop: 8 }}>
            <DialogButton onClick={openReleaseNotes} style={{ width: "100%", fontSize: 12 }}>
              Release Notes
            </DialogButton>
          </Focusable>
        )}
      </div>
      <div style={sectionStyle}>
        <PlayerSettingsSection />
      </div>
      <div style={sectionStyle}>
        <ContentControlsSection />
      </div>
      <div style={sectionStyle}>
        <DebugSection />
      </div>
    </Focusable>
  );
}
