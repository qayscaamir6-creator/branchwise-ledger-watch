// Web Push (RFC 8291 aes128gcm payloads + RFC 8292 VAPID) on Web Crypto, so it runs on the Worker runtime.
import { p256 } from "@noble/curves/p256";

const encoder = new TextEncoder();

export type VapidKeys = { privateKey: Uint8Array; publicKey: Uint8Array };
export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export function b64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const source = (bytes: Uint8Array) => bytes as unknown as BufferSource;

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", source(bytes)));
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", source(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: source(salt), info: source(info) },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

/** The signing key is derived from the stored secret, so the public key never has to be stored separately. */
export async function vapidKeysFromSecret(secret: string): Promise<VapidKeys> {
  const privateKey = await sha256(encoder.encode(secret));
  return { privateKey, publicKey: p256.getPublicKey(privateKey, false) };
}

export async function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = b64urlEncode(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(
    encoder.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSec + 12 * 3600, sub: subject })),
  );
  const unsigned = `${header}.${claims}`;
  const signature = p256.sign(await sha256(encoder.encode(unsigned)), keys.privateKey).toCompactRawBytes();
  return `vapid t=${unsigned}.${b64urlEncode(signature)}, k=${b64urlEncode(keys.publicKey)}`;
}

/** One aes128gcm record; the plaintext must stay under about 3.9 KB. */
export async function encryptPushPayload(
  plaintext: Uint8Array,
  target: Pick<PushTarget, "p256dh" | "auth">,
): Promise<Uint8Array> {
  const clientPublic = b64urlDecode(target.p256dh);
  const authSecret = b64urlDecode(target.auth);
  const serverPrivate = p256.utils.randomPrivateKey();
  const serverPublic = p256.getPublicKey(serverPrivate, false);
  const shared = p256.getSharedSecret(serverPrivate, clientPublic, true).slice(1);
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const ikm = await hkdf(authSecret, shared, concat(encoder.encode("WebPush: info\0"), clientPublic, serverPublic), 32);
  const contentKey = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);

  const aesKey = await crypto.subtle.importKey("raw", source(contentKey), "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: source(nonce) },
      aesKey,
      source(concat(plaintext, new Uint8Array([2]))),
    ),
  );
  const recordSize = new Uint8Array([0, 0, 16, 0]);
  return concat(salt, recordSize, new Uint8Array([serverPublic.length]), serverPublic, ciphertext);
}

/** Returns the push service's HTTP status; 404 and 410 mean the device's subscription is gone. */
export async function sendWebPush(
  target: PushTarget,
  payload: string,
  keys: VapidKeys,
  subject: string,
): Promise<number> {
  const body = await encryptPushPayload(encoder.encode(payload), target);
  const response = await fetch(target.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, keys, subject),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "high",
    },
    body: source(body),
  });
  return response.status;
}
