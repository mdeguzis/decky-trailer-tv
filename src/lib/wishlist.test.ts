import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAppidServicePacket,
  clearStoreOwnedCache,
  getStoreOwnedApps,
  parseServiceReply,
  readVarintFields,
  wishlistResultFrom,
} from "./wishlist";

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

describe("buildAppidServicePacket", () => {
  it("frames a ServiceMethodCallFromClient with the job name and appid", () => {
    const pkt = buildAppidServicePacket("Wishlist.AddToWishlist#1", 1145360);
    const dv = new DataView(pkt.buffer);
    expect(dv.getUint32(0, true)).toBe((151 | 0x80000000) >>> 0);
    const hlen = dv.getUint32(4, true);
    const header = pkt.subarray(8, 8 + hlen);
    expect(header[0]).toBe(0x62); // field 12, length-delimited
    expect(new TextDecoder().decode(header.subarray(2))).toBe("Wishlist.AddToWishlist#1");
    // body: field 1 varint 1145360 = 0x08 90 f4 45
    expect(hex(pkt.subarray(8 + hlen))).toBe("0890f445");
  });
});

describe("parseServiceReply + wishlistResultFrom", () => {
  // Reply shape seen on the Deck: emsg 147, header with eresult (13), body field 1 = count.
  const reply = (eresult: number, count?: number) => {
    const header = [0x68, eresult, 0x10, 0x96, 0x01]; // 13=eresult, 2=session id
    const body = count === undefined ? [] : [0x08, ...(count < 128 ? [count] : [(count & 0x7f) | 0x80, count >> 7])];
    const out = new Uint8Array(8 + header.length + body.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, (147 | 0x80000000) >>> 0, true);
    dv.setUint32(4, header.length, true);
    out.set(header, 8);
    out.set(body, 8 + header.length);
    return out;
  };

  it("reads success with the new wishlist count", () => {
    expect(wishlistResultFrom(parseServiceReply(reply(1, 1079)))).toEqual({ ok: true, count: 1079 });
  });

  it("treats eresult 2 as already wishlisted", () => {
    expect(wishlistResultFrom(parseServiceReply(reply(2)))).toMatchObject({ ok: false, alreadyWishlisted: true, eresult: 2 });
  });

  it("reports any other eresult as a failure", () => {
    expect(wishlistResultFrom(parseServiceReply(reply(15)))).toMatchObject({ ok: false, alreadyWishlisted: false, eresult: 15 });
  });

  it("rejects truncated replies", () => {
    expect(() => parseServiceReply(new Uint8Array(4))).toThrow(/too short/);
    const bad = reply(1, 5);
    new DataView(bad.buffer).setUint32(4, 999, true);
    expect(() => parseServiceReply(bad)).toThrow(/overruns/);
  });

  it("skips length-delimited and fixed fields", () => {
    // field 1 fixed64, field 12 string "ab", field 13 varint 1
    const msg = new Uint8Array([0x09, 1, 2, 3, 4, 5, 6, 7, 8, 0x62, 2, 0x61, 0x62, 0x68, 1]);
    expect(readVarintFields(msg)).toEqual({ 13: 1 });
  });
});

describe("remove packet", () => {
  it("uses the same framing with the RemoveFromWishlist job name", () => {
    const pkt = buildAppidServicePacket("Wishlist.RemoveFromWishlist#1", 1145360);
    const hlen = new DataView(pkt.buffer).getUint32(4, true);
    expect(new TextDecoder().decode(pkt.subarray(10, 8 + hlen))).toBe("Wishlist.RemoveFromWishlist#1");
    expect(hex(pkt.subarray(8 + hlen))).toBe("0890f445");
  });
});

describe("getStoreOwnedApps", () => {
  afterEach(() => {
    clearStoreOwnedCache();
    vi.unstubAllGlobals();
  });
  const reply = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));

  it("reads rgOwnedApps (games and DLC) and caches it", async () => {
    const fetch = reply({ rgOwnedApps: [10, 2138330, "x"] });
    vi.stubGlobal("fetch", fetch);
    expect(await getStoreOwnedApps(1000)).toEqual(new Set([10, 2138330]));
    await getStoreOwnedApps(2000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("is null when the store can't be read", async () => {
    vi.stubGlobal("fetch", reply({}, false));
    expect(await getStoreOwnedApps()).toBeNull();
    vi.stubGlobal("fetch", reply({ rgWishlist: [] }));
    expect(await getStoreOwnedApps()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("offline");
    }));
    expect(await getStoreOwnedApps()).toBeNull();
  });
});
