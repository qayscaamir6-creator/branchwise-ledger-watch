import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import { parseSlshAmount, MAX_WITHDRAWAL_ROWS } from "./slsh";

export type ExtractedRow = { name: string; amount: number };

const INSTRUCTIONS = `You read screenshots of WhatsApp messages that list cash withdrawals for a Somaliland business.
Each line has an account or branch name followed by a cash amount in Somaliland Shillings (SLSH).
Extract every name with its amount, in the order shown.
Rules:
- Copy each name exactly as written.
- Amounts are SLSH exactly as written. A comma is a thousands separator ("1,833" is 1833). Never convert, scale or change currency.
- Skip lines that are totals, dates, phone numbers, times or chat metadata.
- If the image has no such list or cannot be read, return an empty rows array.`;

/** Reads branch names and SLSH amounts from a screenshot. Throws a Somali message the Admin can act on. */
export async function extractWithdrawalRows(imageDataUrl: string): Promise<ExtractedRow[]> {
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
            { type: "input_text", text: "Extract the names and SLSH amounts from this screenshot." },
            { type: "input_image", image_url: imageDataUrl, detail: "high" },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "withdrawal_rows",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["rows"],
            properties: {
              rows: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["name", "amount"],
                  properties: { name: { type: "string" }, amount: { type: "number" } },
                },
              },
            },
          },
        },
      },
    });
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
      if (event.type === "response.completed") completed = true;
      if (event.type === "response.refusal.delta") throw new Error("Sawirka lama akhrin karin.");
    }
  } catch (err) {
    if (err instanceof GatewayError) {
      console.error("SLSH screenshot read failed:", JSON.stringify(err.toJSON()));
      if (err.code === "payment_required") throw new Error("AI-ga lama isticmaali karo: credit-ka ayaa dhammaaday.");
      if (err.code === "rate_limited") throw new Error("AI-gu hadda wuu mashquulsan yahay. Daqiiqad kadib isku day.");
      throw new Error("Sawirka lama akhrin karin. Mar kale isku day ama gacanta ku geli.");
    }
    throw err;
  }

  if (!completed) throw new Error("Sawirka lama akhrin karin. Mar kale isku day ama gacanta ku geli.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Sawirka lama akhrin karin. Mar kale isku day ama gacanta ku geli.");
  }
  const rows = (parsed as { rows?: unknown })?.rows;
  if (!Array.isArray(rows)) return [];
  const result: ExtractedRow[] = [];
  for (const row of rows.slice(0, MAX_WITHDRAWAL_ROWS)) {
    const name = typeof (row as { name?: unknown })?.name === "string" ? (row as { name: string }).name.trim().slice(0, 120) : "";
    const amount = parseSlshAmount((row as { amount?: number })?.amount);
    if (name && amount !== null) result.push({ name, amount });
  }
  return result;
}
