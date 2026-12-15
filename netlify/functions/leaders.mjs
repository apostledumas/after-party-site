// POST /api/leaders  ->  registration for Private Prophetic Ministry, a private Zoom for senior leaders (free). One row in public.signups with track 'leaders'.
// Body (JSON): { name, email, phone, church, role, city, leader ("on"), company? (honeypot) }
// The show comes from PRIVATE_SHOWS in lib/email.mjs, never from the page.
// The Zoom link goes out about an hour before (reminder.mjs). Anyone who registers after that window gets it right away.
import { neon } from "@neondatabase/serverless";
import { nextPrivateShow, leadersRegisteredEmail, sendOne } from "../lib/email.mjs";

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ROLES = ["Senior Pastor", "Lead Pastor", "Apostolic Leader / Overseer", "Founder / Executive Director", "Other senior leader"];

export default async (req) => {
  if (req.method === "GET") {
    const s = nextPrivateShow("leaders");
    return json(200, s ? { open: true, start: new Date(s.start).toISOString() } : { open: false });
  }
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  let b;
  try { b = await req.json(); } catch { return json(400, { error: "That didn't go through. Try again." }); }
  if (clean(b.company, 200)) return json(200, { ok: true });

  const show = nextPrivateShow("leaders");
  if (!show) return json(410, { error: "Registration for this night is closed." });

  const name = clean(b.name, 120), email = clean(b.email, 254).toLowerCase(), phone = clean(b.phone, 32);
  const church = clean(b.church, 160), city = clean(b.city, 120), role = ROLES.includes(b.role) ? b.role : "";
  if (!name) return json(400, { error: "Add your name." });
  if (!EMAIL.test(email)) return json(400, { error: "That email doesn't look right." });
  if (phone.replace(/\D/g, "").length < 7) return json(400, { error: "Add a phone number we can reach." });
  if (!church) return json(400, { error: "Add your church or ministry." });
  if (!role) return json(400, { error: "Pick the role that fits you best." });
  if (b.leader !== "on" && b.leader !== true) return json(400, { error: "Check the box to confirm you serve as a senior leader." });

  const url = (Netlify.env.get("DATABASE_URL") || "").trim();
  if (!/^postgres(ql)?:\/\//.test(url)) { console.error("leaders config"); return json(500, { error: "Something broke on our end (config). Try again in a minute." }); }
  const showIso = new Date(show.start).toISOString();
  try {
    const sql = neon(url);
    const rows = await sql`
      INSERT INTO public.signups (name, email, phone, show_at, track, church, role, city)
      VALUES (${name}, ${email}, ${phone}, ${showIso}, 'leaders', ${church}, ${role}, ${city || null})
      ON CONFLICT (lower(email), show_at) DO NOTHING
      RETURNING id, name, email`;
    if (!rows[0]) return json(200, { ok: true, again: true });
    // inside the last ~45 minutes the hour-before run has already gone: send the link now, logged as that night's 'reminder'
    const mins = (show.start - Date.now()) / 6e4;
    const zoom = (Netlify.env.get("LEADERS_ZOOM_LINK") || Netlify.env.get("ZOOM_LINK") || "").trim();
    const late = mins < 47 && /^https:\/\//.test(zoom);
    try {
      const id = await sendOne(email, leadersRegisteredEmail(rows[0], show, late ? zoom : null));
      await sql`INSERT INTO public.email_log (kind, email, signup_id, show_at, resend_id) VALUES ('request', ${email}, ${rows[0].id}, ${showIso}, ${id})`;
      if (late) await sql`INSERT INTO public.email_log (kind, email, signup_id, show_at, resend_id) VALUES ('reminder', ${email}, ${rows[0].id}, ${showIso}, ${id}) ON CONFLICT DO NOTHING`;
    } catch (e) {
      console.error("leaders email", e.message);
      await sql`INSERT INTO public.email_log (kind, email, signup_id, show_at, status) VALUES ('request', ${email}, ${rows[0].id}, ${showIso}, 'failed')`.catch(() => {});
    }
    return json(200, { ok: true });
  } catch (e) {
    const code = String((e && (e.code || e.name)) || "unknown").replace(/[^\w-]/g, "").slice(0, 24);
    console.error("leaders insert failed", code, e && e.message);
    return json(500, { error: `Something broke on our end (db-${code}). Try again in a minute.` });
  }
};

export const config = { path: "/api/leaders" };
