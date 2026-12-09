import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BALANCE_LOW_KIND, type MessageRow } from "@/lib/messages";
import { isAllowedPushEndpoint, parsePushOpen, pushPayloadFor, PUSH_VIBRATION, type PushViewer } from "@/lib/push";
import { b64urlDecode, b64urlEncode, encryptPushPayload, vapidAuthorization, vapidKeysFromSecret } from "@/lib/web-push.server";

const BUUNDO = "b1111111-1111-4111-8111-111111111111";
const WINWIN = "b2222222-2222-4222-8222-222222222222";
const names = (id: string) => (id === BUUNDO ? "Buundo" : id === WINWIN ? "WinWin" : undefined);

const admin: PushViewer = { userId: "admin-user", isAdmin: true, branchId: null };
const buundo: PushViewer = { userId: "buundo-user", isAdmin: false, branchId: BUUNDO };
const winwin: PushViewer = { userId: "winwin-user", isAdmin: false, branchId: WINWIN };

function row(overrides: Partial<MessageRow>): MessageRow {
  return {
    id: "m1",
    kind: "message",
    sender_user_id: "admin-user",
    sender_branch_id: null,
    recipient_branch_id: null,
    is_broadcast: false,
    body: "Salaan",
    attachment_path: null,
    attachment_name: null,
    entry_id: null,
    created_at: "2026-12-08T10:00:00Z",
    voice_note_path: null,
    voice_note_duration_sec: null,
    sender_label: "Admin Guud",
    ...overrides,
  };
}

describe("who gets a phone notification", () => {
  it("sends a broadcast to every branch but not back to the Admin who wrote it", () => {
    const message = row({ is_broadcast: true });
    expect(pushPayloadFor(message, buundo, names)?.title).toContain("Madasha Guud");
    expect(pushPayloadFor(message, winwin, names)).not.toBeNull();
    expect(pushPayloadFor(message, admin, names)).toBeNull();
  });

  it("sends a direct message only to the branch it is addressed to", () => {
    const message = row({ recipient_branch_id: BUUNDO });
    const payload = pushPayloadFor(message, buundo, names);
    expect(payload?.body).toBe("Salaan");
    expect(payload?.alarm).toBe(false);
    expect(parsePushOpen(payload?.url ?? "")).toBe("admin");
    expect(pushPayloadFor(message, winwin, names)).toBeNull();
  });

  it("sends the low-balance alarm to the Admin and that branch, opening that branch's conversation", () => {
    const message = row({
      kind: BALANCE_LOW_KIND,
      sender_user_id: "00000000-0000-0000-0000-000000000000",
      recipient_branch_id: BUUNDO,
      body: "🚨 DIGNIIN: Xisaabtaadu way ka yaraatay xadkii laga rabay!",
    });
    const forAdmin = pushPayloadFor(message, admin, names);
    expect(forAdmin?.alarm).toBe(true);
    expect(parsePushOpen(forAdmin?.url ?? "")).toBe(BUUNDO);
    expect(pushPayloadFor(message, buundo, names)?.alarm).toBe(true);
    expect(pushPayloadFor(message, winwin, names)).toBeNull();
  });

  it("sends a branch's new transaction to the Admin, naming the branch, and to nobody else", () => {
    const message = row({ kind: "transaction", sender_user_id: "buundo-user", sender_branch_id: BUUNDO, sender_label: null, body: "Xisaabta xidhitaanka — $201.00" });
    const forAdmin = pushPayloadFor(message, admin, names);
    expect(forAdmin?.title).toBe("💰 Buundo • Xisaab cusub");
    expect(forAdmin?.body).toBe("Xisaabta xidhitaanka — $201.00");
    expect(forAdmin?.alarm).toBe(false);
    expect(parsePushOpen(forAdmin?.url ?? "")).toBe(BUUNDO);
    expect(pushPayloadFor(message, buundo, names)).toBeNull();
    expect(pushPayloadFor(message, winwin, names)).toBeNull();
    // An Admin who entered the figure for a branch is not notified about their own action.
    expect(pushPayloadFor({ ...message, sender_user_id: admin.userId }, admin, names)).toBeNull();
  });

  it("vibrates the phone with the 300-100-300 pattern in the notification worker", () => {
    expect(PUSH_VIBRATION).toEqual([300, 100, 300]);
    expect(readFileSync("public/push-sw.js", "utf8")).toContain("[300, 100, 300]");
  });

  it("stays silent for accounts with no branch", () => {
    expect(
      pushPayloadFor(row({ is_broadcast: true }), { userId: "x", isAdmin: false, branchId: null }, names),
    ).toBeNull();
  });
});

describe("push addresses", () => {
  it("accepts real push services and refuses anything else", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isAllowedPushEndpoint("https://evil.example.com/fcm.googleapis.com")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.io/x")).toBe(false);
    expect(isAllowedPushEndpoint("not a url")).toBe(false);
  });

  it("ignores links that are not a notification link", () => {
    expect(parsePushOpen("/?open=messages&thread=broadcast")).toBe("broadcast");
    expect(parsePushOpen("?open=ledger&thread=broadcast")).toBeNull();
    expect(parsePushOpen("")).toBeNull();
  });
});

const bytes = (u: Uint8Array) => u as unknown as BufferSource;

describe("web push encryption", () => {
  it("signs a VAPID token the push service can verify", async () => {
    const keys = await vapidKeysFromSecret("test-secret");
    const header = await vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, "https://example.com", 1000);
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, head, claims, signature, publicKey] = match as unknown as [string, string, string, string, string];
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(claims)))).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: 1000 + 12 * 3600,
      sub: "https://example.com",
    });
    const verifyKey = await crypto.subtle.importKey(
      "raw",
      bytes(b64urlDecode(publicKey)),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      bytes(b64urlDecode(signature)),
      bytes(new TextEncoder().encode(`${head}.${claims}`)),
    );
    expect(valid).toBe(true);
  });

  it("encrypts a payload that the phone's own keys can decrypt", async () => {
    const device = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const devicePublic = new Uint8Array(await crypto.subtle.exportKey("raw", device.publicKey));
    const authSecret = crypto.getRandomValues(new Uint8Array(16));
    const text = JSON.stringify({ title: "🚨 DIGNIIN", body: "Haraaga Buundo" });

    const record = await encryptPushPayload(new TextEncoder().encode(text), {
      p256dh: b64urlEncode(devicePublic),
      auth: b64urlEncode(authSecret),
    });

    const salt = record.slice(0, 16);
    expect([...record.slice(16, 20)]).toEqual([0, 0, 16, 0]);
    expect(record[20]).toBe(65);
    const serverPublic = record.slice(21, 86);
    const ciphertext = record.slice(86);

    const serverKey = await crypto.subtle.importKey("raw", bytes(serverPublic), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: serverKey }, device.privateKey, 256));
    const derive = async (saltBytes: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) => {
      const key = await crypto.subtle.importKey("raw", bytes(ikm), "HKDF", false, ["deriveBits"]);
      return new Uint8Array(
        await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: bytes(saltBytes), info: bytes(info) }, key, length * 8),
      );
    };
    const enc = new TextEncoder();
    const keyInfo = new Uint8Array([...enc.encode("WebPush: info\0"), ...devicePublic, ...serverPublic]);
    const ikm = await derive(authSecret, shared, keyInfo, 32);
    const contentKey = await derive(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await derive(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
    const aesKey = await crypto.subtle.importKey("raw", bytes(contentKey), "AES-GCM", false, ["decrypt"]);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(nonce) }, aesKey, bytes(ciphertext)));

    expect(plain[plain.length - 1]).toBe(2);
    expect(new TextDecoder().decode(plain.slice(0, -1))).toBe(text);
  });
});

describe("Madasha Guud phone notifications", () => {
  it("a branch's message in the shared room reaches the other branches and the Admin, not the branch that wrote it", () => {
    const message = row({ sender_user_id: "writer", sender_branch_id: BUUNDO, is_broadcast: true, sender_label: null });
    expect(pushPayloadFor(message, winwin, names)?.title).toContain("Madasha Guud");
    expect(parsePushOpen(pushPayloadFor(message, admin, names)?.url ?? "")).toBe("broadcast");
    expect(pushPayloadFor(message, { ...buundo, userId: "writer" }, names)).toBeNull();
  });
});
