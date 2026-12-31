import { readSmsBalance, smsEventIdentity, smsSyncInput } from "./sms-balance";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const reply = (status: number, body: object) => Response.json(body, { status, headers });

/** Shop-specific bearer capability, rechecked inside the atomic SQL writer. Never logs SMS, keys or balances. */
export async function handleSmsBalanceSync(request: Request): Promise<Response> {
  const url = new URL(request.url);
  let input: unknown;
  if (request.method === "POST") {
    if (Number(request.headers.get("content-length") ?? "0") > 4096) return reply(413, { ok: false, message: "Fariintu aad bay u dheer tahay." });
    const text = await request.text();
    if (text.length > 4096) return reply(413, { ok: false, message: "Fariintu aad bay u dheer tahay." });
    try { input = JSON.parse(text); } catch { return reply(400, { ok: false, message: "Fariinta JSON sax ma aha." }); }
  } else {
    input = Object.fromEntries(url.searchParams);
  }
  const parsed = smsSyncInput.safeParse(input);
  if (!parsed.success) return reply(400, { ok: false, message: "Geli meherad, sms iyo key sax ah." });
  const data = parsed.data;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: link, error: authError } = await supabaseAdmin.from("branch_sms_links").select("branch_id, branches(name, hidden)").eq("token", data.key).maybeSingle();
  if (authError) return reply(503, { ok: false, message: "Mar kale isku day." });
  if (!link || !link.branches || link.branches.hidden || link.branches.name.trim().toLowerCase() !== data.meherad.toLowerCase()) return reply(401, { ok: false, message: "Link-ga meheradda lama oggola." });
  const reading = readSmsBalance(data.sms);
  if (!reading) return reply(422, { ok: false, message: "Hadhaaga ZAAD/eDahab iyo lacagtiisa lagama akhrin karin SMS-ka." });
  let eventAt = reading.eventAt;
  if (data.timestamp) {
    // MacroDroid may supply the ORIGINAL SMS arrival time in epoch milliseconds, seconds, or ISO with timezone.
    const stamp = /^\d{10}(?:\d{3})?$/.test(data.timestamp) ? Number(data.timestamp) * (data.timestamp.length === 10 ? 1000 : 1) : (/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(data.timestamp) ? Date.parse(data.timestamp) : NaN);
    if (!Number.isFinite(stamp)) return reply(422, { ok: false, message: "Waqtiga SMS-ka sax ma aha." });
    // Provider timestamp takes precedence over phone forwarding time, to avoid replaying an old dated SMS.
    eventAt = eventAt ?? new Date(stamp).toISOString();
  }
  if (eventAt && Date.parse(eventAt) > Date.now() + 300_000) return reply(422, { ok: false, message: "Waqtiga SMS-ku wuxuu ku jiraa mustaqbalka." });
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(smsEventIdentity(data.sms, reading)));
  const eventKey = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  const { data: result, error } = await supabaseAdmin.rpc("apply_sms_balance_sync", { _token: data.key, _shop: data.meherad, _wallet: reading.wallet, _currency: reading.currency, _balance: reading.balance, _event_key: eventKey, ...(eventAt ? { _event_at: eventAt } : {}) });
  if (error) return reply(503, { ok: false, message: "Hadhaaga lama kaydin karin. Mar kale isku day." });
  if (result === "unauthorized") return reply(401, { ok: false, message: "Link-ga meheradda lama oggola." });
  if (!["updated", "duplicate", "stale"].includes(result ?? "")) return reply(503, { ok: false, message: "Mar kale isku day." });
  return reply(200, { ok: true, status: result, message: result === "updated" ? "Hadhaaga waa la cusboonaysiiyay ✅" : result === "duplicate" ? "SMS-kan hore ayaa loo kaydiyay." : "SMS-kan waa ka horeeyaa hadhaaga hadda; waxba lama beddelin." });
}