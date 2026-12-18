// POST /api/intel  ->  an inquiry for Prophetic Intel Sessions (Sherman comes to a church, network, ministry or business). One row in public.inquiries.
// Body (JSON): { name, email, phone, org, org_type, role, location, wants (string | string[]), size, timeframe, company? (honeypot) }
// Emails: a thank-you to the person, and a notice to Sherman's assistant with Sherman cc'd (override with INQUIRY_TO / INQUIRY_CC, comma-separated).
// No price anywhere: the team follows up personally.
import { neon } from "@neondatabase/serverless";
import { intelReceivedEmail, intelNotifyEmail, sendOne } from "../lib/email.mjs";

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const TYPES = ["Church", "Network of churches", "Ministry", "Business"];
const WANTS = ["A service for our congregation", "Our staff or leadership team", "The senior pastors in our network", "Our business leadership team"];
const SIZES = ["1 to 10", "11 to 25", "26 to 50", "More than 50"];

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  let b;
  try { b = await req.json(); } catch { return json(400, { error: "That didn't go through. Try again." }); }
  if (clean(b.company, 200)) return json(200, { ok: true });

  const name = clean(b.name, 120), email = clean(b.email, 254).toLowerCase(), phone = clean(b.phone, 32);
  const org = clean(b.org, 160), org_type = TYPES.includes(b.org_type) ? b.org_type : "";
  const role = clean(b.role, 120), location = clean(b.location, 160), timeframe = clean(b.timeframe, 160);
  const message = ""; // no free-text box on purpose: Sherman doesn't want to be told about the house before he comes
  const size = SIZES.includes(b.size) ? b.size : null;
  const wants = [].concat(b.wants || []).filter((w) => WANTS.includes(w));
  if (!name) return json(400, { error: "Add your name." });
  if (!EMAIL.test(email)) return json(400, { error: "That email doesn't look right." });
  if (phone.replace(/\D/g, "").length < 7) return json(400, { error: "Add a phone number we can reach." });
  if (!org) return json(400, { error: "Add your church, network, ministry or business." });
  if (!org_type) return json(400, { error: "Pick what kind of house this is." });
  if (!wants.length) return json(400, { error: "Check at least one thing you'd like me to do." });

  const url = (Netlify.env.get("DATABASE_URL") || "").trim();
  if (!/^postgres(ql)?:\/\//.test(url)) { console.error("intel config"); return json(500, { error: "Something broke on our end (config). Try again in a minute." }); }
  try {
    const sql = neon(url);
    const [row] = await sql`
      INSERT INTO public.inquiries (name, email, phone, org, org_type, role, location, wants, size, timeframe, message)
      VALUES (${name}, ${email}, ${phone}, ${org}, ${org_type}, ${role || null}, ${location || null}, ${wants}, ${size}, ${timeframe || null}, ${message || null})
      RETURNING *`;
    const list = (v) => v.split(",").map((s) => s.trim()).filter((s) => EMAIL.test(s));
    const to = list(Netlify.env.get("INQUIRY_TO") || "swatson@kingdomculture.one");
    const cc = list(Netlify.env.get("INQUIRY_CC") || "sdumas@kingdomculture.one");
    const sends = [sendOne(email, intelReceivedEmail(row)), ...to.map((t, i) => sendOne(t, { ...intelNotifyEmail(row), cc: i === 0 ? cc : [] }))];
    (await Promise.allSettled(sends)).forEach((r) => r.status === "rejected" && console.error("intel email", r.reason && r.reason.message));
    return json(200, { ok: true });
  } catch (e) {
    const code = String((e && (e.code || e.name)) || "unknown").replace(/[^\w-]/g, "").slice(0, 24);
    console.error("intel insert failed", code, e && e.message);
    return json(500, { error: `Something broke on our end (db-${code}). Try again in a minute.` });
  }
};

export const config = { path: "/api/intel" };
