// Reads player names and jersey numbers from a roster photo for Courtside.
// Same setup as the schedule photo import: signed-in caller, Lovable AI Gateway,
// no stored image. The photo is used for this one request and is never saved or logged.
import { createClient } from "npm:@supabase/supabase-js@2";
import { GatewayError, generateChatCompletion, PaymentRequiredError, RateLimitError } from "npm:@lovable.dev/ai-gateway@0.3.6";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { z } from "npm:zod@3";
import { getCorsHeaders } from "../_shared/cors.ts";

const Body = z.object({
  imageBase64: z.string().min(100).max(8_000_000).regex(/^[A-Za-z0-9+/=]+$/),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  // The team being edited; left out while a first team is still being set up.
  team: z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/).nullish(),
});
const Found = z.object({
  players: z.array(z.object({ name: z.string(), number: z.string(), legible: z.boolean() }).partial()).max(400),
});

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return reply(401, { error: "Unauthorized" });
    const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claims, error: claimsError } = await client.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (claimsError || !claims?.claims?.sub) return reply(401, { error: "Unauthorized" });

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply(400, { error: "Invalid request", fields: parsed.error.flatten().fieldErrors });
    const { imageBase64, mimeType, team } = parsed.data;

    // Courtside decides who may use this: a verified, unblocked account, and for an
    // existing team only its owner. Viewers and other teams' owners are refused
    // before the photo goes anywhere.
    const { data: access, error: denied } = await client.rpc("hj_courtside", { action: "read", arg: {} });
    if (denied || !access) return reply(403, { error: "Courtside isn’t available for this account." });
    if (team) {
      const teams: Array<{ id?: string }> = access.owner?.book?.teams ?? [];
      if (!teams.some((t) => t.id === team)) return reply(403, { error: "Only this team’s staff can import its roster." });
    }

    const result = await generateChatCompletion({
      model: "google/gemini-3.8-flash",
      messages: [
        {
          role: "system",
          content:
            "You read a photo of a basketball team roster. Return one entry per roster line, in the order shown, with only the player's name and jersey number exactly as written. Never guess, complete, correct or invent a name or number. If any part of a line is not clearly legible, return what you can read exactly, leave the unreadable field empty, and set legible to false. Ignore coaches, staff, positions, heights, grades and everything else. If the image is not a roster, return no entries.",
        },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
            { type: "text", text: "List the players on this roster with the list_players tool." },
          ],
        },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "list_players",
            description: "The roster lines found in the photo.",
            parameters: {
              type: "object",
              properties: {
                players: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string", description: "Player name as written, or empty if it cannot be read" },
                      number: { type: "string", description: "Jersey number digits as written, or empty if it cannot be read" },
                      legible: { type: "boolean", description: "False if any part of this line was unclear" },
                    },
                    required: ["name", "number", "legible"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["players"],
              additionalProperties: false,
            },
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "list_players" } },
    });

    const args = result.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    let found: z.infer<typeof Found> = { players: [] };
    if (args) {
      const checked = Found.safeParse(JSON.parse(args));
      if (!checked.success) return reply(502, { error: "The photo couldn’t be read. Try a clearer photo." });
      found = checked.data;
    }
    // Only a name and a number leave this function; anything not a plain 1–3 digit
    // number is returned empty and marked unclear rather than tidied up.
    const players = found.players.slice(0, 100).map((p) => {
      const name = (p.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
      const raw = (p.number ?? "").trim().replace(/^#/, "");
      const number = /^\d{1,3}$/.test(raw) ? raw : "";
      return { name, number, unclear: p.legible === false || !name || !number };
    });
    return reply(200, { players });
  } catch (error) {
    // Never log request content: the body holds a photo of minors' names.
    if (error instanceof RateLimitError) return reply(429, { error: "Too many photos at once. Try again in a moment." });
    if (error instanceof PaymentRequiredError) return reply(402, { error: "Photo reading is unavailable right now (AI usage limit reached)." });
    if (error instanceof GatewayError) {
      console.error("parse-roster-image gateway error:", error.code, error.httpStatus);
      return reply(502, { error: "The photo couldn’t be read right now. Type the players in instead, or try again." });
    }
    console.error("parse-roster-image error:", error instanceof Error ? error.name : "unknown");
    return reply(500, { error: "The photo couldn’t be read right now. Type the players in instead, or try again." });
  }
});
