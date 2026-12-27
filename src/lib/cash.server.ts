import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import type { CashScreenshotRow } from "./cash";

const UNREADABLE = "Sawirka lama akhrin karin. Mar kale soo geli sawir cad oo managment.io ah.";

const INSTRUCTIONS = `Read every cashier row in a refreshed managment.io page, including standalone cashiers and cashiers nested under a Masteragent.
Return each row's exact name, Mobcash #ID and its own USD Balance. Mark rows explicitly labelled Masteragent as is_masteragent=true; never use a parent balance for a child.
Preserve all ID digits, including repeated digits. Join wrapped lines belonging to the same row. Yellow annotations do not change the underlying ID or balance.
A comma separates thousands. Never calculate, convert, guess obscured numbers or combine balances. Skip unreadable rows, transaction amounts, totals and limits. Return an empty rows array for unrelated images.`;

/** Reads the Mobcash ID and the exact balance from a managment.io refresh screenshot. Throws a Somali message the employee can act on. */
export async function readRefreshScreenshot(imageDataUrl: string): Promise<CashScreenshotRow[]> {
  let text = "";
  let completed = false;
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: INSTRUCTIONS,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: "Return JSON containing every cashier row with its own ID and balance, marking parent Masteragent rows." },
            { type: "input_image", image_url: imageDataUrl, detail: "high" },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "cashier_refresh",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["rows"],
            properties: { rows: { type: "array", items: { type: "object", additionalProperties: false,
              required: ["name", "mobcash_id", "balance", "is_masteragent"],
              properties: { name: { type: "string" }, mobcash_id: { type: "string" }, balance: { type: "number" }, is_masteragent: { type: "boolean" } } } } },
          },
        },
      },
    });
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
      if (event.type === "response.completed") completed = true;
      if (event.type === "response.refusal.delta") throw new Error(UNREADABLE);
    }
  } catch (err) {
    if (err instanceof GatewayError) {
      console.error("Cashier refresh screenshot read failed:", JSON.stringify(err.toJSON()));
      if (err.code === "payment_required") throw new Error("AI-ga lama isticmaali karo: credit-ka ayaa dhammaaday.");
      if (err.code === "rate_limited") throw new Error("AI-gu hadda wuu mashquulsan yahay. Daqiiqad kadib isku day.");
      throw new Error(UNREADABLE);
    }
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(UNREADABLE);
  }
  if (!completed) throw new Error(UNREADABLE);
  const value = z.object({ rows: z.array(z.object({ name: z.string().max(200), mobcash_id: z.string().max(40), balance: z.number().finite().min(0).max(10_000_000), is_masteragent: z.boolean() })).max(100) }).safeParse(parsed);
  if (!value.success) throw new Error(UNREADABLE);
  return value.data.rows.map(row => ({ name: row.name, mobcashId: row.mobcash_id, balance: row.balance, isMasteragent: row.is_masteragent }));
}

/** Bytes of a "data:image/jpeg;base64,…" URL. */
export function dataUrlBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
