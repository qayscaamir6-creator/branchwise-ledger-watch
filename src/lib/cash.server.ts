import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import type { RefreshReading } from "./cash";

const UNREADABLE = "Sawirka lama akhrin karin. Mar kale soo geli sawir cad oo managment.io ah.";

const INSTRUCTIONS = `You read a screenshot of the managment.io cashier page (a Mobcash cashier account) taken right after the user pressed REFRESH.
Find two things:
- The cashier's Mobcash ID: the account or cashier number, often written after "#" or next to "ID".
- The cashier's current total Balance in US dollars, exactly as displayed.
Rules:
- Copy the ID exactly as written, without "#". Read it one character at a time from left to right and keep every digit, including digits that repeat ("7777777" has seven 7s); never shorten, round or correct it.
- Copy the balance exactly. A comma is a thousands separator ("1,250.50" is 1250.5). Never estimate, add, subtract or convert.
- If several amounts are shown, take the cashier's main current balance, not a transaction amount, limit or total of operations.
- If the image is not such a page, or the ID or the balance is not clearly readable, set found to false, mobcash_id to "" and balance to 0.`;

/** Reads the Mobcash ID and the exact balance from a managment.io refresh screenshot. Throws a Somali message the employee can act on. */
export async function readRefreshScreenshot(imageDataUrl: string): Promise<RefreshReading> {
  let text = "";
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: INSTRUCTIONS,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: "Read the Mobcash ID and the current balance from this screenshot." },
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
            required: ["found", "mobcash_id", "balance"],
            properties: { found: { type: "boolean" }, mobcash_id: { type: "string" }, balance: { type: "number" } },
          },
        },
      },
    });
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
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
  const value = parsed as { found?: unknown; mobcash_id?: unknown; balance?: unknown } | null;
  return {
    found: value?.found === true,
    mobcashId: typeof value?.mobcash_id === "string" ? value.mobcash_id.trim().slice(0, 40) : "",
    balance: typeof value?.balance === "number" ? value.balance : Number.NaN,
  };
}

/** Bytes of a "data:image/jpeg;base64,…" URL. */
export function dataUrlBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
