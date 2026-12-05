import { describe, expect, it, vi } from "vitest";
import {
  AUDIO_DIRECTION_OUTPUT,
  getSystemVolume,
  setSystemVolume,
  toPercent,
  watchSystemVolume,
  type SteamAudio,
} from "./systemVolume";

function fakeAudio(devices: unknown): SteamAudio & { cb?: (id: number, dir: number, v: number) => void } {
  const audio: SteamAudio & { cb?: (id: number, dir: number, v: number) => void } = {
    GetDevices: vi.fn(async () => devices as never),
    SetDeviceVolume: vi.fn(async () => undefined),
    RegisterForDeviceVolumeChanged: vi.fn((cb) => {
      audio.cb = cb;
      return { unregister: vi.fn() };
    }),
  };
  return audio;
}

const HDMI = { id: 4502, bHasOutput: true, bIsDefaultOutputDevice: true, flOutputVolume: 0.42 };
const BUILTIN = { id: 4503, bHasOutput: true, bIsDefaultOutputDevice: false, flOutputVolume: 1 };

describe("toPercent", () => {
  it("turns Steam's 0..1 into a whole percent, capped at 100", () => {
    expect(toPercent(0.42)).toBe(42);
    expect(toPercent(1.3)).toBe(100);
    expect(toPercent(0)).toBe(0);
  });
});

describe("getSystemVolume", () => {
  it("reads the active output device", async () => {
    const audio = fakeAudio({ activeOutputDeviceId: 4502, vecDevices: [BUILTIN, HDMI] });
    expect(await getSystemVolume(audio)).toEqual({ deviceId: 4502, volume: 42, source: "activeOutputDeviceId" });
  });

  it("falls back to the default output device", async () => {
    const audio = fakeAudio({ activeOutputDeviceId: -1, vecDevices: [BUILTIN, HDMI] });
    expect(await getSystemVolume(audio)).toMatchObject({ deviceId: 4502, source: "bIsDefaultOutputDevice" });
  });

  it("throws when there is no output device or no Steam audio", async () => {
    await expect(getSystemVolume(fakeAudio({ activeOutputDeviceId: 9, vecDevices: [] }))).rejects.toThrow(/no active output/);
    await expect(getSystemVolume(null)).rejects.toThrow(/not available/);
  });

  it("throws when the device has no volume", async () => {
    const audio = fakeAudio({ activeOutputDeviceId: 1, vecDevices: [{ id: 1, bHasOutput: true }] });
    await expect(getSystemVolume(audio)).rejects.toThrow(/flOutputVolume/);
  });
});

describe("setSystemVolume", () => {
  it("sets the output direction as 0..1", async () => {
    const audio = fakeAudio({});
    await setSystemVolume(4502, 70, audio);
    expect(audio.SetDeviceVolume).toHaveBeenCalledWith(4502, AUDIO_DIRECTION_OUTPUT, 0.7);
  });

  it("throws without Steam audio", async () => {
    await expect(setSystemVolume(1, 50, null)).rejects.toThrow(/not available/);
  });
});

describe("watchSystemVolume", () => {
  it("reports output changes for its device only", () => {
    const audio = fakeAudio({});
    const seen: number[] = [];
    const stop = watchSystemVolume(4502, (v) => seen.push(v), audio);
    audio.cb!(4502, AUDIO_DIRECTION_OUTPUT, 0.3);
    audio.cb!(4502, 0, 0.9); // input (mic)
    audio.cb!(4503, AUDIO_DIRECTION_OUTPUT, 0.9); // another device
    expect(seen).toEqual([30]);
    stop();
  });
});

describe("Steam's own audio API (no injected fake)", () => {
  it("reads SteamClient.System.Audio when it's there", async () => {
    const devices = { activeOutputDeviceId: 7, vecDevices: [{ id: 7, bHasOutput: true, flOutputVolume: 0.5 }] };
    (globalThis as any).SteamClient = { System: { Audio: fakeAudio(devices) } };
    try {
      expect(await getSystemVolume()).toMatchObject({ deviceId: 7, volume: 50 });
    } finally {
      delete (globalThis as any).SteamClient;
    }
  });
  it("throws when Steam has no audio API", async () => {
    await expect(getSystemVolume()).rejects.toThrow(/not available/);
  });
});
