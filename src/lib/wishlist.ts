// Add the playing game to the user's Steam wishlist without leaving the
// screensaver.
//
// Steam has no plugin-facing wishlist call, and the store's web endpoint needs
// a session id the client won't hand out (GetWebSessionID returns ""). What
// works (verified on the Deck 2026-11-29 by adding then removing Hades) is
// Steam's own service method over the client's shared connection:
//   packet = u32 LE (151 | 0x80000000)   ServiceMethodCallFromClient, protobuf
//          + u32 LE header length
//          + header: field 12 target_job_name = "Wishlist.AddToWishlist#1"
//          + body:   field 1 appid (varint)
// The reply uses the same framing; header field 13 is the EResult (1 = OK,
// 2 = already on the wishlist) and body field 1 is the new wishlist count.

const EMSG_SERVICE_METHOD = 151;
const PROTO_FLAG = 0x80000000;
const HDR_TARGET_JOB_NAME = 12;
const HDR_ERESULT = 13;
const ERESULT_OK = 1;
const ERESULT_FAIL = 2; // what AddToWishlist returns for a game already on the list

export type WishlistResult =
  | { ok: true; count: number | null }
  | { ok: false; alreadyWishlisted: boolean; eresult: number | null; error: string };

function varint(n: number): number[] {
  let v = BigInt(n);
  const out: number[] = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return out;
}

function readVarint(buf: Uint8Array, i: number): [number, number] {
  let r = 0n;
  let s = 0n;
  let b: number;
  do {
    if (i >= buf.length) throw new Error("truncated varint");
    b = buf[i++];
    r |= BigInt(b & 0x7f) << s;
    s += 7n;
  } while (b & 0x80);
  return [Number(r), i];
}

/** Varint fields of one protobuf message (other wire types are skipped). */
export function readVarintFields(buf: Uint8Array): Record<number, number> {
  const out: Record<number, number> = {};
  let i = 0;
  while (i < buf.length) {
    const [tag, j] = readVarint(buf, i);
    i = j;
    const field = Math.floor(tag / 8);
    const wire = tag & 7;
    if (wire === 0) {
      const [v, k] = readVarint(buf, i);
      i = k;
      out[field] = v;
    } else if (wire === 2) {
      const [len, k] = readVarint(buf, i);
      i = k + len;
    } else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else throw new Error(`unsupported wire type ${wire}`);
  }
  return out;
}

/** The raw service-call packet for `method` with a body of `appid` (field 1). */
export function buildAppidServicePacket(method: string, appid: number): Uint8Array {
  const name = new TextEncoder().encode(method);
  const header = [(HDR_TARGET_JOB_NAME << 3) | 2, ...varint(name.length), ...name];
  const body = [(1 << 3) | 0, ...varint(appid)];
  const pkt = new Uint8Array(8 + header.length + body.length);
  const dv = new DataView(pkt.buffer);
  dv.setUint32(0, (EMSG_SERVICE_METHOD | PROTO_FLAG) >>> 0, true);
  dv.setUint32(4, header.length, true);
  pkt.set(header, 8);
  pkt.set(body, 8 + header.length);
  return pkt;
}

/** Split a reply into header + body varint fields. */
export function parseServiceReply(bytes: Uint8Array): { header: Record<number, number>; body: Record<number, number> } {
  if (bytes.length < 8) throw new Error(`reply too short (${bytes.length} bytes)`);
  const hlen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true);
  if (8 + hlen > bytes.length) throw new Error("reply header overruns the packet");
  return {
    header: readVarintFields(bytes.subarray(8, 8 + hlen)),
    body: readVarintFields(bytes.subarray(8 + hlen)),
  };
}

/** Map a parsed AddToWishlist reply to a result. */
export function wishlistResultFrom(reply: { header: Record<number, number>; body: Record<number, number> }): WishlistResult {
  const eresult = reply.header[HDR_ERESULT] ?? null;
  if (eresult === ERESULT_OK) return { ok: true, count: reply.body[1] ?? null };
  return {
    ok: false,
    alreadyWishlisted: eresult === ERESULT_FAIL,
    eresult,
    error: eresult === ERESULT_FAIL ? "already on your wishlist" : `Steam returned eresult ${eresult}`,
  };
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

type WishlistMethod = "Wishlist.AddToWishlist#1" | "Wishlist.RemoveFromWishlist#1";

/** Add `appid` to the signed-in user's wishlist. Never throws. */
export function addToWishlist(appid: number): Promise<WishlistResult> {
  return callWishlist("Wishlist.AddToWishlist#1", appid);
}

/** Remove `appid` from the wishlist (same packet shape, verified with Hades). */
export function removeFromWishlist(appid: number): Promise<WishlistResult> {
  return callWishlist("Wishlist.RemoveFromWishlist#1", appid);
}

async function callWishlist(method: WishlistMethod, appid: number): Promise<WishlistResult> {
  try {
    const cm = (window as any).g_FriendsUIApp?.m_CMInterface;
    const shared = (window as any).SteamClient?.SharedConnection;
    if (!cm?.m_hSharedConnection || typeof shared?.SendMsgAndAwaitBinaryResponse !== "function") {
      return { ok: false, alreadyWishlisted: false, eresult: null, error: "Steam connection unavailable" };
    }
    // Must be called as a method: detached, the native binding throws
    // "Unknown method" (Deck log 2026-11-29).
    const raw = await shared.SendMsgAndAwaitBinaryResponse(
      cm.m_hSharedConnection,
      toBase64(buildAppidServicePacket(method, appid)),
    );
    const bytes =
      raw instanceof ArrayBuffer
        ? new Uint8Array(raw)
        : typeof raw === "string"
          ? Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))
          : new Uint8Array(raw);
    return wishlistResultFrom(parseServiceReply(bytes));
  } catch (e) {
    return { ok: false, alreadyWishlisted: false, eresult: null, error: String(e) };
  }
}

/**
 * Whether `appid` is on the wishlist, from the store's logged-in userdata.
 * Null when it can't be read (offline, logged out).
 */
export async function isOnWishlist(appid: number): Promise<boolean | null> {
  try {
    const res = await fetch(`https://store.steampowered.com/dynamicstore/userdata/?t=${Date.now()}`, {
      credentials: "include",
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.rgWishlist) ? data.rgWishlist.includes(appid) : null;
  } catch {
    return null;
  }
}

// The store's owned-apps list (dynamicstore/userdata rgOwnedApps), which,
// unlike Steam's library collection, includes DLC. Cached for a few minutes
// so a playlist load doesn't fetch it per clip.
const OWNED_CACHE_MS = 5 * 60 * 1000;
let ownedCache: { at: number; apps: Set<number> } | null = null;

/** Apps (games and DLC) the account owns, or null when the store can't be read. */
export async function getStoreOwnedApps(now = Date.now()): Promise<Set<number> | null> {
  if (ownedCache && now - ownedCache.at < OWNED_CACHE_MS) return ownedCache.apps;
  try {
    const res = await fetch(`https://store.steampowered.com/dynamicstore/userdata/?t=${now}`, {
      credentials: "include",
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data?.rgOwnedApps)) return null;
    ownedCache = { at: now, apps: new Set<number>(data.rgOwnedApps.filter((a: unknown) => typeof a === "number")) };
    return ownedCache.apps;
  } catch {
    return null;
  }
}

/** For tests. */
export function clearStoreOwnedCache(): void {
  ownedCache = null;
}
