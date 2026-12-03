// POST /api/subscribe  ->  one row in Neon public.subscribers (the weekly list, no word request)
// Body (JSON): { name, email, source?, company? (honeypot) }
// Used by /word (first-Thursday "comment DECEMBER" flow). Subscribers get the hour-before email every Thursday
// (sendReminders in lib/email.mjs reads signups + subscribers, minus unsubscribes).
import { neon } from "@neondatabase/serverless";

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  let b;
  try { b = await req.json(); } catch { return json(400, { error: "That didn't go through. Try again." }); }
  if (clean(b.company, 200)) return json(200, { ok: true });
  const name = clean(b.name, 120), email = clean(b.email, 254).toLowerCase(), source = clean(b.source, 40) || "web";
  if (!name) return json(400, { error: "Add your first name." });
  if (!EMAIL.test(email)) return json(400, { error: "That email doesn't look right." });
  const url = (Netlify.env.get("DATABASE_URL") || "").trim();
  if (!/^postgres(ql)?:\/\//.test(url)) return json(500, { error: "Something broke on our end (config)." });
  try {
    const sql = neon(url);
    await sql`INSERT INTO public.subscribers (name, email, source) VALUES (${name}, ${email}, ${source})
              ON CONFLICT (lower(email)) DO NOTHING`;
    // signing up again means they want the emails again
    await sql`DELETE FROM public.unsubscribes WHERE email = ${email}`;
    return json(200, { ok: true });
  } catch (e) {
    console.error("subscribe failed", e && (e.code || e.name), e && e.message);
    return json(500, { error: "Something broke on our end. Try again in a minute." });
  }
};

export const config = { path: "/api/subscribe" };
