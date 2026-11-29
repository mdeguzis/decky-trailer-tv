import { restartPluginLoader } from "./backend";
import { logEvent } from "./backend";

// Apply an installed update. Order matters:
//   1. Restart the plugin_loader service (backend, root flag). This is the only
//      path that relaunches the Python backend with the new files.
//   2. Fall back to DeckyPluginLoader.reloadPlugin. That reloads the FRONTEND
//      only: on Bazzite (2026-11-29) it left a new UI talking to the old backend,
//      which silently dropped every setting the old code didn't know.
//   3. Last resort: restart the Steam client.
export async function triggerReload(pluginName: string): Promise<"reloaded" | "restarting" | "failed"> {
  try {
    const r = await restartPluginLoader();
    if (r?.ok) {
      logEvent("INFO", "update reload: restarting plugin_loader", { pluginName });
      return "restarting";
    }
    logEvent("WARNING", "update reload: restart_plugin_loader returned not ok", { pluginName });
  } catch (e) {
    logEvent("WARNING", "update reload: restart_plugin_loader failed", { pluginName, error: String(e) });
  }
  try {
    const loader = (window as any).DeckyPluginLoader;
    if (typeof loader?.reloadPlugin === "function") {
      await loader.reloadPlugin(pluginName);
      // Frontend only; the stale-backend banner will say if a restart is still due.
      logEvent("WARNING", "update reload: hot-reloaded frontend only", { pluginName });
      return "reloaded";
    }
  } catch (e) {
    logEvent("WARNING", "update reload: hot reload failed", { pluginName, error: String(e) });
  }
  try {
    (window as any).SteamClient?.System?.RestartSteamClient?.();
    return "restarting";
  } catch {
    logEvent("ERROR", "update reload: all reload strategies failed", { pluginName });
    return "failed";
  }
}
