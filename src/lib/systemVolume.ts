// Steam's system (output device) volume, for the "Volume controls system
// volume" setting. With it on, the player's volume slider drives this instead
// of the video element's own volume.
//
// Verified on the Steam client 2026-12-05 (Bazzite, Vite build):
// SteamClient.System.Audio.GetDevices() resolves to { activeOutputDeviceId,
// vecDevices: [{ id, bHasOutput, bIsDefaultOutputDevice, flOutputVolume }] },
// SetDeviceVolume(deviceId, direction, 0..1) is what Steam's own audio store
// calls, and direction is Steam's enum { Input = 0, Output = 1 }.
// RegisterForDeviceVolumeChanged calls back with (deviceId, direction, volume).

import { clampVolume } from "./volume";

export const AUDIO_DIRECTION_OUTPUT = 1;

interface AudioDevice {
  id: number;
  bHasOutput?: boolean;
  bIsDefaultOutputDevice?: boolean;
  flOutputVolume?: number;
}

interface AudioDevices {
  activeOutputDeviceId?: number;
  vecDevices?: AudioDevice[];
}

export interface SteamAudio {
  GetDevices(): Promise<AudioDevices>;
  SetDeviceVolume(deviceId: number, direction: number, volume: number): Promise<unknown> | void;
  RegisterForDeviceVolumeChanged(
    cb: (deviceId: number, direction: number, volume: number) => void,
  ): { unregister: () => void } | undefined;
}

export interface SystemVolume {
  deviceId: number;
  /** 0-100, like the player's own volume. */
  volume: number;
  /** Device name source, for the log. */
  source: "activeOutputDeviceId" | "bIsDefaultOutputDevice";
}

function steamAudio(): SteamAudio | null {
  return (globalThis as { SteamClient?: { System?: { Audio?: SteamAudio } } }).SteamClient?.System?.Audio ?? null;
}

/** Steam's 0..1 (it can go a little over 1 with boost) as a whole percent. */
export function toPercent(fl: unknown): number {
  return clampVolume(typeof fl === "number" ? fl * 100 : NaN);
}

/** The output device Steam is playing through, and its volume. Throws when there isn't one. */
export async function getSystemVolume(audio: SteamAudio | null = steamAudio()): Promise<SystemVolume> {
  if (!audio) throw new Error("SteamClient.System.Audio is not available");
  const devices = await audio.GetDevices();
  const list = devices?.vecDevices ?? [];
  let source: SystemVolume["source"] = "activeOutputDeviceId";
  let device = list.find((d) => d.id === devices?.activeOutputDeviceId && d.bHasOutput !== false);
  if (!device) {
    source = "bIsDefaultOutputDevice";
    device = list.find((d) => d.bIsDefaultOutputDevice && d.bHasOutput !== false);
  }
  if (!device) {
    throw new Error(`no active output device (activeOutputDeviceId ${devices?.activeOutputDeviceId}, ${list.length} devices)`);
  }
  if (typeof device.flOutputVolume !== "number") {
    throw new Error(`output device ${device.id} has no flOutputVolume`);
  }
  return { deviceId: device.id, volume: toPercent(device.flOutputVolume), source };
}

export async function setSystemVolume(
  deviceId: number,
  volume: number,
  audio: SteamAudio | null = steamAudio(),
): Promise<void> {
  if (!audio) throw new Error("SteamClient.System.Audio is not available");
  await audio.SetDeviceVolume(deviceId, AUDIO_DIRECTION_OUTPUT, clampVolume(volume) / 100);
}

/**
 * Calls onChange (0-100) whenever the device's output volume changes, from
 * the Deck's volume buttons, the QAM slider or our own setSystemVolume.
 * Returns the unsubscribe.
 */
export function watchSystemVolume(
  deviceId: number,
  onChange: (volume: number) => void,
  audio: SteamAudio | null = steamAudio(),
): () => void {
  if (!audio) throw new Error("SteamClient.System.Audio is not available");
  const reg = audio.RegisterForDeviceVolumeChanged((id, direction, volume) => {
    if (id === deviceId && direction === AUDIO_DIRECTION_OUTPUT) onChange(toPercent(volume));
  });
  return () => reg?.unregister();
}
