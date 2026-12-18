// Shared email + schedule helpers for the functions. Lives outside netlify/functions so it is bundled, not deployed as one.
// Emails are table-based with inline styles (Gmail strips <style> and ignores CSS masks), so the brand comes from:
// a rendered header image (email/header.png: the popper, confetti, stickers), the palette, tilted-feeling colour cards,
// and red pill buttons. Fonts fall back to Arial in clients that block web fonts. No em dashes anywhere (Sherman's rule).
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SITE = "https://theafterparty.tv";
export const YT = "https://www.youtube.com/@doingitwiththedumases";
const C = { ink: "#121110", ink2: "#1d1b19", paper: "#f6f2ea", red: "#e5413d", pink: "#ff9fcf", butter: "#ffe27a", muted: "#6b655e" };
const FONT = "'Inter Tight',Arial,Helvetica,sans-serif";
const MARKER = "'Permanent Marker','Marker Felt',Arial,sans-serif";

/* ---------- schedule (same rules as the site: Oct 31 special, then Thursdays 8 PM Central) ---------- */
export const SHOW = {
  specialStart: Date.UTC(2026, 9, 31, 23, 0), specialEnd: Date.UTC(2026, 10, 1, 2, 0),
  weeklyFirst: Date.UTC(2026, 10, 6, 2, 0), weeklyHour: 20, weeklyLengthMin: 180,
};
const TZ = "America/Chicago";
function chiOffset(ms) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(ms)).reduce((o, x) => ((o[x.type] = x.value), o), {});
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
}
export function chiToUtc(y, m, d, h, min = 0) { const g = Date.UTC(y, m, d, h, min); return g - chiOffset(g - chiOffset(g)); }
export function nextShow(now = Date.now()) {
  if (now < SHOW.specialEnd) return { special: true, start: SHOW.specialStart, end: SHOW.specialEnd };
  const len = SHOW.weeklyLengthMin * 6e4;
  if (now < SHOW.weeklyFirst + len) return { special: false, start: SHOW.weeklyFirst, end: SHOW.weeklyFirst + len };
  const t = new Date(now + chiOffset(now));
  for (let i = 0; i < 9; i++) {
    const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + i));
    if (d.getUTCDay() !== 4) continue;
    const s = chiToUtc(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), SHOW.weeklyHour);
    if (now < s + len) return { special: false, start: s, end: s + len };
  }
  return { special: false, start: SHOW.weeklyFirst, end: SHOW.weeklyFirst + len };
}
export const fmtShow = (ms) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(ms)) + " Central";
/** noon Central on the day after `ms`: when the thank-you goes out */
export function nextDayNoon(ms = Date.now()) {
  const t = new Date(ms + chiOffset(ms));
  return chiToUtc(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1, 12);
}

/* ---------- signed links (unsubscribe, testimony form). Key derived from secrets already in env. ---------- */
const key = () => createHash("sha256").update(`ap-links|${Netlify.env.get("DATABASE_URL") || ""}`).digest();
export const signLink = (v) => createHmac("sha256", key()).update(String(v)).digest("base64url").slice(0, 22);
export const checkLink = (v, t) => { const a = Buffer.from(signLink(v)), b = Buffer.from(String(t || "")); return a.length === b.length && timingSafeEqual(a, b); };
export const unsubUrl = (email) => `${SITE}/api/unsubscribe?e=${encodeURIComponent(email)}&t=${signLink("u:" + email.toLowerCase())}`;
export const testifyUrl = (signupId) => `${SITE}/testify?s=${signupId}&t=${signLink("t:" + signupId)}`;

/* ---------- layout ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "friend";

const button = (label, href, bg = C.red, fg = "#ffffff") =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px"><tr><td style="border-radius:999px;background:${bg}">
  <a href="${esc(href)}" style="display:inline-block;padding:16px 30px;font-family:${FONT};font-size:17px;font-weight:800;color:${fg};text-decoration:none;border-radius:999px">${esc(label)} &rarr;</a></td></tr></table>`;
const sticker = (text, bg = C.butter, rot = -2) =>
  `<span style="display:inline-block;background:${bg};color:${C.ink};font-family:${MARKER};font-size:15px;letter-spacing:.04em;text-transform:uppercase;padding:7px 14px;border-radius:3px;transform:rotate(${rot}deg)">${esc(text)}</span>`;
/** a coloured "card" row: the site's tilted cards, flattened for email */
const card = (bg, title, body, fg = C.ink) =>
  `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${bg};border-radius:18px;padding:16px 20px;font-family:${FONT};color:${fg}">
  <div style="font-size:17px;font-weight:800;line-height:1.25;margin:0 0 3px">${title}</div><div style="font-size:15px;line-height:1.5">${body}</div></td></tr></table></td></tr>`;

/**
 * Full branded email. body is trusted HTML built by the templates below (all user values escaped there).
 */
function layout({ preheader, kicker, title, intro, image, cards = [], cta, cta2, outro, unsub, signoff, footnote }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@500;800&family=Permanent+Marker&display=swap" rel="stylesheet"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.ink}"><tr><td align="center" style="padding:24px 12px 40px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
  <tr><td style="padding:0 0 14px"><a href="${SITE}"><img src="${SITE}/email/header.jpg" width="600" alt="The After Party" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:24px"></a></td></tr>
  <tr><td style="background:${C.paper};border-radius:24px;padding:32px 28px 26px;font-family:${FONT};color:${C.ink}">
    ${kicker ? `<div style="margin:0 0 14px">${kicker}</div>` : ""}
    <h1 style="margin:0 0 12px;font-family:${FONT};font-size:30px;line-height:1.1;font-weight:800;letter-spacing:-.02em;color:${C.ink}">${title}</h1>
    ${intro ? `<div style="font-size:16px;line-height:1.6;margin:0 0 20px">${intro}</div>` : ""}
    ${image ? `<div style="margin:0 0 16px"><a href="${esc(image.href)}"><img src="${esc(image.src)}" width="544" alt="${esc(image.alt)}" style="display:block;width:100%;max-width:544px;height:auto;border:0;border-radius:18px"></a></div>` : ""}
    ${cards.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px">${cards.join("")}</table>` : ""}
    ${cta ? button(cta.label, cta.href, cta.bg, cta.fg) : ""}
    ${cta2 ? `<div style="margin:8px 0 0">${button(cta2.label, cta2.href, C.ink, "#ffffff")}</div>` : ""}
    ${outro ? `<div style="font-size:15px;line-height:1.6;margin:18px 0 0">${outro}</div>` : ""}
    <div style="font-size:15px;line-height:1.5;margin:22px 0 0">${signoff || "See you there,<br><b>Sherman and The After Party team</b>"}</div>
  </td></tr>
  <tr><td style="padding:22px 10px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:#a39d94;text-align:center">
    <a href="${SITE}" style="color:#f6f2ea;text-decoration:none;font-weight:800">theafterparty.tv</a> &nbsp;&middot;&nbsp;
    <a href="${YT}?sub_confirmation=1" style="color:#f6f2ea;text-decoration:none">YouTube</a> &nbsp;&middot;&nbsp;
    <a href="https://instagram.com/shermandumastv" style="color:#f6f2ea;text-decoration:none">@shermandumastv</a><br>
    Live on YouTube every Thursday at 8 PM Central.<br>
    ${footnote || `You're getting this because you requested to come on The After Party.${unsub ? ` <a href="${esc(unsub)}" style="color:#a39d94">Stop show reminders</a>.` : ""}`}
  </td></tr>
</table></td></tr></table></body></html>`;
}

/* ---------- the four emails ---------- */

/** 1. sent the instant someone requests to come on */
export function requestEmail(row, showAt) {
  const first = esc(firstName(row.name));
  const when = esc(fmtShow(showAt));
  return {
    subject: `You're on the list, ${firstName(row.name)}`,
    html: layout({
      preheader: `Your request for ${fmtShow(showAt)} is in. Here's how to be ready.`,
      kicker: sticker("Request received", C.butter, -2),
      title: `You're on the list, ${first}.`,
      intro: `We got your request for <b>${when}</b>.<br><br>Quick heads up: a request isn't a guarantee. Sherman picks people <b>live, during the show</b>. If you're not picked this time, you're not forgotten. Just request again for the next show, because every show starts a fresh list.`,
      cards: [
        card(C.red, "Camera on. No exceptions.", "You have to have your camera on. If we can't see you, we can't bring you up, and we won't prophesy over a black screen.", "#ffffff"),
        card(C.butter, "Lights on, face the light.", "Sit facing a lamp or a window so we can see your face, not your silhouette."),
        card(C.pink, "Get dressed.", "You're on a live show. Wear what you'd want the whole internet to see you in."),
        card("#ffffff", "Watch from the start, keep your email open.", "Sherman might call your name on air. If he does, your Zoom link lands in your inbox right then (check spam and promotions too). Stay till the end. You never know when it's your turn."),
        card(C.ink, "Have something to record with.", "If you get a word, you'll want it word for word. Keep a second phone or a notepad close. Some words make sense right away, some make sense months later. The full show stays on YouTube too.", C.paper),
      ],
      cta: { label: "Subscribe on YouTube", href: `${YT}?sub_confirmation=1` },
      outro: `Subscribing and tapping the bell is the best way to be there when we go live, even if you forget. We'll also send you a reminder an hour before the show.`,
      unsub: unsubUrl(row.email),
    }),
    text: `You're on the list, ${firstName(row.name)}.

We got your request for ${fmtShow(showAt)}.

A request isn't a guarantee. Sherman picks people live, during the show. If you're not picked, request again for the next show.

Be ready:
- Camera on. No camera, no word.
- Lights on, face the light.
- Get dressed. It's a live show.
- Watch from the start and keep your email open. If Sherman calls your name, your Zoom link arrives right then.
- Have something to record with. Some words make sense later, and you'll want them word for word. The show stays on YouTube too.

Subscribe on YouTube so you get the live alert: ${YT}?sub_confirmation=1

Sherman and The After Party team
Stop show reminders: ${unsubUrl(row.email)}`,
  };
}

/** 2. sent the moment Sherman picks someone, during the show */
export function pickEmail(row, zoom) {
  const first = esc(firstName(row.name));
  return {
    subject: `${firstName(row.name)}, you're up! Join The After Party now`,
    html: layout({
      preheader: "Sherman just picked you. Your Zoom link is inside.",
      kicker: sticker("You're up!", C.pink, -3),
      title: `${first}, you're up!`,
      intro: `Sherman just picked you to come on The After Party. Tap the button and you'll land in the waiting room. Hang tight there and we'll bring you in.`,
      cta: { label: "Join the Zoom now", href: zoom },
      cards: [
        card(C.butter, "Before you join", "Camera on, lights on, somewhere you can hear. Mute the YouTube stream so there's no echo. Have a way to record your word."),
      ],
      outro: `<span style="font-size:13px;color:${C.muted}">Button not working? Copy this link: ${esc(zoom)}</span>`,
    }),
    text: `${firstName(row.name)}, you're up!

Sherman just picked you to come on The After Party.

Join now: ${zoom}

You'll land in the waiting room. Camera on, lights on, somewhere you can hear, and mute the YouTube stream so there's no echo. Have a way to record your word.

See you in a minute.
Sherman and The After Party team`,
  };
}

/* Show-specific hour-before emails. Keyed by show start (UTC ISO). When a show is listed here, its hour-before
   email goes out as specialHourEmail: the topic, the banner, and "request to come on" (the Zoom link still only
   goes to people Sherman picks). live = that night's YouTube watch link; falls back to the channel's /live page. */
const SHOW_EMAILS = {
  "2026-11-20T02:00:00.000Z": {
    live: "https://www.youtube.com/live/MXBE4Ii3_z8",
    banner: `${SITE}/email/apostle-banner.jpg`,
    bannerAlt: "It's spelled APOSTLE. The After Party, live tonight at 8 PM Central on YouTube",
    topic: "Tonight I'm answering your questions about apostles: are they still for today, female apostles, teams of apostles, apostolic authority, and the apostolic inheritance of every believer.",
  },
};

function specialHourEmail(email, show, row, o) {
  const first = row ? firstName(row.name) : "";
  const title = first ? `${esc(first)}, we're an hour away.` : "We're an hour away.";
  const live = /^https:\/\//.test(o.live || "") ? o.live : YT + "/live";
  const ask = row
    ? "You already requested a word for tonight. Watch from the start and keep your inbox open. If I call your name, your Zoom link lands right then."
    : `After I finish teaching, I'm going to prophesy over people live. Want a word? Request to come on at <a href="${SITE}/#signup" style="color:#ffffff;font-weight:800">theafterparty.tv</a>. If I call your name, your Zoom link lands in your inbox.`;
  return {
    subject: "We're an hour away. You don't want to miss this one",
    html: layout({
      preheader: "Live at 8 PM Central. After I teach, I'm prophesying over people live.",
      kicker: sticker("Tonight · 8 PM Central", C.butter, -2),
      title,
      intro: `The After Party goes live in an hour, and you don't want to miss this one. ${esc(o.topic)}`,
      image: { src: o.banner, alt: o.bannerAlt, href: live },
      cards: [
        card(C.red, "Then I'm prophesying.", ask, "#ffffff"),
        card(C.butter, "Coming on? Be ready.", "Camera on, face a lamp or a window, and be dressed for the internet. You'll be live on YouTube when you come on."),
        card(C.ink, "Have something to record with.", "A second phone or a notepad. Some words make sense later, and you'll want them word for word.", C.paper),
      ],
      cta: { label: "Watch live on YouTube", href: live },
      ...(row ? {} : { cta2: { label: "Request to come on", href: `${SITE}/#signup` } }),
      outro: "Just want to watch? Join us on YouTube at 8 PM Central and bring your questions to the live chat.",
      unsub: unsubUrl(email),
    }),
    text: `${first ? first + ", we're" : "We're"} an hour away.

The After Party goes live at 8 PM Central, and you don't want to miss this one. ${o.topic}

Watch live: ${live}

After I finish teaching, I'm going to prophesy over people live. ${row ? "You already requested a word for tonight. If I call your name, your Zoom link lands in your inbox right then." : `Want a word? Request to come on at ${SITE}/#signup. If I call your name, your Zoom link lands in your inbox.`}

Coming on? Camera on, good light, and something to record with.

Sherman and The After Party team
Stop show reminders: ${unsubUrl(email)}`,
  };
}

/** 3. the hour-before reminder, to everyone on the list */
export function reminderEmail(email, show, row) {
  const special = SHOW_EMAILS[new Date(show.start).toISOString()];
  if (special) return specialHourEmail(email, show, row, special);
  if (row) return reminderMineEmail(email, show, row);
  const title = show.special ? "Live Spiritual Readings starts in an hour." : "We go live in an hour.";
  return {
    subject: show.special ? "Live Spiritual Readings starts in an hour" : "The After Party is live in an hour",
    html: layout({
      preheader: `Tonight at ${fmtShow(show.start).replace(/^\w+, \w+ \d+, /, "")}. Come watch, and request to come on.`,
      kicker: sticker("Tonight", C.butter, -2),
      title,
      intro: show.special
        ? `The After Party is back. Three hours, live on YouTube, with special guests. Bring somebody who needs to hear that God sees them.`
        : `The After Party goes live on YouTube at 8 PM Central. Pull up a chair.`,
      cards: [
        card(C.red, "Want a word?", `Request to come on at <a href="${SITE}/#signup" style="color:#ffffff;font-weight:800">theafterparty.tv</a>, then watch live. Sherman picks people as the night goes.`, "#ffffff"),
        card(C.pink, "Ready to be picked?", "Camera on, lights on, dressed, and your email open. If he calls your name, your Zoom link lands right then."),
      ],
      cta: { label: "Watch on YouTube", href: YT },
      cta2: { label: "Request to come on", href: `${SITE}/#signup` },
      unsub: unsubUrl(email),
    }),
    text: `${title}

Watch on YouTube: ${YT}
Want a word? Request to come on at ${SITE}/#signup and watch live. If Sherman calls your name, your Zoom link lands in your email right then.

Sherman and The After Party team
Stop show reminders: ${unsubUrl(email)}`,
  };
}


/* 3b. the hour-before email for people who asked for a word for THIS show (Sherman: "I don't want them to forget") */
function reminderMineEmail(email, show, row) {
  const first = esc(firstName(row.name));
  const at = fmtShow(show.start).replace(/^\w+, \w+ \d+, /, "");
  return {
    subject: `${firstName(row.name)}, you asked for a word. We're live in an hour`,
    html: layout({
      preheader: `Tonight at ${at}. Watch from the start and keep your email open.`,
      kicker: sticker("Tonight", C.butter, -2),
      title: `${first}, we're live in an hour.`,
      intro: `You requested a word for tonight's show, ${esc(at)}. Sherman picks people live, so be there from the start. If he calls your name, your Zoom link lands in this inbox right then.`,
      cards: [
        card(C.red, "Be there from the start.", "Open YouTube a few minutes early. You can't be picked if you're not watching.", "#ffffff"),
        card(C.butter, "Camera, lights, dressed.", "Camera on, face a lamp or a window, and wear what you'd want the internet to see."),
        card(C.ink, "Have something to record with.", "A second phone or a notepad. Some words make sense later, and you'll want them word for word.", C.paper),
      ],
      cta: { label: "Set a reminder on YouTube", href: YT },
      unsub: unsubUrl(email),
    }),
    text: `${firstName(row.name)}, we're live in an hour.

You requested a word for tonight's show, ${at}. Sherman picks people live, so be there from the start. If he calls your name, your Zoom link lands in this inbox right then.

- Open YouTube a few minutes early: ${YT}
- Camera on, lights on, dressed.
- Have something to record with.

Sherman and The After Party team
Stop show reminders: ${unsubUrl(email)}`,
  };
}

/* 3c. about 20 minutes before, only to people who requested THIS show. Last nudge to get set up. */
export function soonEmail(row, show, mins) {
  const first = esc(firstName(row.name));
  return {
    subject: `${firstName(row.name)}, we go live in ${mins} minutes`,
    html: layout({
      preheader: "You asked for a word tonight. Time to get set up.",
      kicker: sticker("Almost time", C.pink, -3),
      title: `${first}, we go live in ${mins} minutes.`,
      intro: `You asked for a word tonight. This is your heads up: get your spot ready, open YouTube, and keep this inbox open. If Sherman calls your name, your Zoom link shows up here.`,
      cards: [
        card(C.butter, "Quick setup", "Camera on. Face the light. Charger plugged in. Something to record with."),
      ],
      cta: { label: "Open the show on YouTube", href: YT },
      unsub: unsubUrl(row.email),
    }),
    text: `${firstName(row.name)}, we go live in ${mins} minutes.

You asked for a word tonight. Get your spot ready, open YouTube, and keep this inbox open. If Sherman calls your name, your Zoom link shows up here.

Watch: ${YT}

Sherman and The After Party team
Stop show reminders: ${unsubUrl(row.email)}`,
  };
}

/** 4. the next day, to everyone who was picked */
export function thanksEmail(row) {
  const first = esc(firstName(row.name));
  const link = testifyUrl(row.id);
  return {
    subject: `Thank you for coming on, ${firstName(row.name)}`,
    html: layout({
      preheader: "How did it go? One minute, two numbers, and your story if you want.",
      kicker: sticker("Thank you", C.pink, -2),
      title: `Thank you for coming on, ${first}.`,
      intro: `It was a joy to have you on The After Party. Would you tell us how it went? It takes about a minute.`,
      cards: [
        card(C.butter, "Two quick numbers", "How accurate was the word, 1 to 10? How much did it impact you, 1 to 10?"),
        card("#ffffff", "Your story, if you want", "What happened, what it meant, anything that's changed since. We'll always ask before we share it anywhere."),
      ],
      cta: { label: "Share how it went", href: link },
      outro: `Know someone who needs a word? Send them to <a href="${SITE}" style="color:${C.red};font-weight:800">theafterparty.tv</a>. We're live every Thursday at 8 PM Central.`,
    }),
    text: `Thank you for coming on, ${firstName(row.name)}.

Would you tell us how it went? Two numbers (accuracy and impact, 1 to 10) and your story if you want. About a minute:
${link}

Sherman and The After Party team`,
  };
}

/* ---------- private nights (no YouTube broadcast; a private Zoom for one audience) ----------
   Keyed by show start (UTC ISO). On a private night the public hour-before and 20-minute emails do NOT go out.
   Instead, only people who registered on that night's page (signups.track) get their Zoom link. */
export const PRIVATE_SHOWS = {
  "2026-12-18T02:00:00.000Z": { track: "leaders", page: "/leaders", name: "Private Prophetic Ministry" },
};
export const privateShow = (ms) => PRIVATE_SHOWS[new Date(ms).toISOString()] || null;
/** the next private night that hasn't ended, or null */
export function nextPrivateShow(track, now = Date.now()) {
  const len = SHOW.weeklyLengthMin * 6e4;
  const hit = Object.entries(PRIVATE_SHOWS).map(([iso, o]) => ({ ...o, start: Date.parse(iso), end: Date.parse(iso) + len }))
    .filter((s) => s.track === track && now < s.end).sort((a, b) => a.start - b.start)[0];
  return hit || null;
}
const TIMES = "6 PM Pacific, 8 PM Central, 9 PM Eastern";
const leaderDay = (ms) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" }).format(new Date(ms));
const zoomBox = (zoom) => card(C.red, "Your private Zoom link", `<a href="${esc(zoom)}" style="color:#ffffff;font-weight:800;word-break:break-all">${esc(zoom)}</a><br>You'll land in the waiting room. We'll let you in.`, "#ffffff");
const privacyCard = () => card(C.ink, "This room is private.", `Please don't post or forward the Zoom link. Know a senior pastor or senior leader who needs to be there? Send them to <a href="${SITE}/leaders" style="color:${C.butter};font-weight:800">theafterparty.tv/leaders</a> so they can register.`, C.paper);

/** registering for Private Prophetic Ministry (senior leaders). zoom is set only when they register inside the last ~45 minutes. */
export function leadersRegisteredEmail(row, show, zoom) {
  const first = firstName(row.name), day = leaderDay(show.start);
  return {
    subject: zoom ? `${first}, you're in. Here's your Zoom link` : `${first}, you're registered for Private Prophetic Ministry`,
    html: layout({
      preheader: zoom ? "We start soon. Your private Zoom link is inside." : `${day}, ${TIMES}. Your Zoom link comes an hour before.`,
      kicker: sticker("Senior leaders only", C.butter, -2),
      title: `You're in, ${esc(first)}.`,
      intro: `Thank you for registering for <b>Private Prophetic Ministry</b>, a private Zoom for senior pastors and senior leaders. <b>${esc(day)}, ${TIMES}.</b><br><br>I believe heaven has a word for you, and I'm going to bring on as many of you as I can and minister prophetically. ${zoom ? "We start soon, so your link is right here." : "Your private Zoom link comes to this inbox about an hour before we start (check spam and promotions too)."}`,
      cards: [
        ...(zoom ? [zoomBox(zoom)] : []),
        card(C.butter, "Camera on.", "I want to see your face when I minister to you. Sit facing a lamp or a window."),
        card(C.pink, "Find a private place.", "I may speak to your house, your family and your assignment. Be somewhere you can hear and receive."),
        card("#ffffff", "Have something to record with.", "A second phone or a notepad. Some words make sense later, and you'll want them word for word."),
        privacyCard(),
      ],
      ...(zoom ? { cta: { label: "Join the Zoom", href: zoom } } : {}),
      unsub: unsubUrl(row.email),
    }),
    text: `You're in, ${first}.

Thank you for registering for Private Prophetic Ministry, a private Zoom for senior pastors and senior leaders. ${day}, ${TIMES}.

${zoom ? `Your private Zoom link: ${zoom}` : "Your private Zoom link comes to this inbox about an hour before we start (check spam and promotions too)."}

- Camera on, facing the light.
- Find a private place. I may speak to your house, your family and your assignment.
- Have something to record with.
- This room is private. Please don't post or forward the link. Know a senior leader who should be there? Send them to ${SITE}/leaders.

Sherman and The After Party team
Stop show reminders: ${unsubUrl(row.email)}`,
  };
}

/** the hour-before email on a private night: the Zoom link */
export function leadersLinkEmail(row, show, zoom) {
  const first = firstName(row.name);
  return {
    subject: `${first}, here's your Zoom link for tonight`,
    html: layout({
      preheader: `Private Prophetic Ministry starts at ${TIMES}. Your private link is inside.`,
      kicker: sticker("Tonight · Senior leaders only", C.butter, -2),
      title: `${esc(first)}, here's your link.`,
      intro: `Private Prophetic Ministry starts in an hour: <b>${TIMES}</b>. Join a few minutes early. You'll land in the waiting room and we'll let you in.`,
      cards: [
        zoomBox(zoom),
        card(C.butter, "Camera on, private place.", "Face the light, and be somewhere you can hear and receive."),
        card("#ffffff", "Have something to record with.", "A second phone or a notepad, so you have your word word for word."),
        privacyCard(),
      ],
      cta: { label: "Join the Zoom", href: zoom },
      unsub: unsubUrl(row.email),
    }),
    text: `${first}, here's your link.

Private Prophetic Ministry starts in an hour: ${TIMES}.

Your private Zoom link: ${zoom}

Join a few minutes early. You'll land in the waiting room and we'll let you in. Camera on, private place, something to record with.

Please don't post or forward this link. Know a senior leader who should be there? Send them to ${SITE}/leaders.

Sherman and The After Party team
Stop show reminders: ${unsubUrl(row.email)}`,
  };
}

/** about 20 minutes before a private night */
export function leadersSoonEmail(row, show, zoom, mins) {
  const first = firstName(row.name);
  return {
    subject: `${first}, we start in ${mins} minutes`,
    html: layout({
      preheader: "Your private Zoom link again, so you don't have to dig for it.",
      kicker: sticker("Almost time", C.pink, -3),
      title: `${esc(first)}, we start in ${mins} minutes.`,
      intro: `Here's your link again so you don't have to dig for it. Camera on, private place, and something to record with.`,
      cards: [zoomBox(zoom)],
      cta: { label: "Join the Zoom", href: zoom },
      unsub: unsubUrl(row.email),
    }),
    text: `${first}, we start in ${mins} minutes.

Your private Zoom link: ${zoom}

Sherman and The After Party team
Stop show reminders: ${unsubUrl(row.email)}`,
  };
}

/* ---------- Prophetic Intel Sessions: inquiries from /intel ---------- */
const INTEL = "Prophetic Intel Sessions";
/** to the person who inquired */
export function intelReceivedEmail(row) {
  const first = firstName(row.name);
  return {
    subject: `${first}, I received your inquiry`,
    html: layout({
      preheader: "Thank you for inviting me in. My team will reach out to talk it through.",
      kicker: sticker(INTEL, C.butter, -2),
      title: `Thank you, ${esc(first)}.`,
      intro: `I received your inquiry for <b>${esc(row.org)}</b>. It honors me that you would open your house to what God wants to say.<br><br>My team will reach out to you to talk through dates, who will be in the room and what fits your house best. Nothing is booked yet, and there's nothing you need to send right now.`,
      cards: [
        card(C.butter, "Don't brief me on your people.", "When I come, I come knowing nothing about anyone's role. I want to hear it from the Lord. Your team only needs the dates and the room."),
        card(C.pink, "Start praying now.", "Ask the Lord to prepare your leaders' hearts. Revelation lands deepest on ground that is ready."),
        card("#ffffff", "Then we make it plain.", "Every word is recorded. Before I leave, we do a first read together, and within two weeks you receive a written execution plan your team can run with."),
      ],
      outro: `Want to see the full picture again? <a href="${SITE}/intel" style="color:${C.red};font-weight:800">theafterparty.tv/intel</a>`,
      signoff: "Grace and peace,<br><b>Sherman Dumas</b>",
      footnote: "You're getting this because you sent an inquiry at theafterparty.tv/intel.",
    }),
    text: `Thank you, ${first}.

I received your inquiry for ${row.org}. It honors me that you would open your house to what God wants to say.

My team will reach out to you to talk through dates, who will be in the room and what fits your house best. Nothing is booked yet, and there's nothing you need to send right now.

- Don't brief me on your people. I come knowing nothing about anyone's role. I want to hear it from the Lord.
- Start praying now. Ask the Lord to prepare your leaders' hearts.
- Then we make it plain. Every word is recorded. Before I leave, we do a first read together, and within two weeks you receive a written execution plan.

${SITE}/intel

Grace and peace,
Sherman Dumas`,
  };
}
/** to Sherman's team: a new inquiry (to his assistant, Sherman cc'd; see intel.mjs) */
export function intelNotifyEmail(row) {
  const line = (k, v) => (v ? `<b>${esc(k)}:</b> ${esc(v)}<br>` : "");
  const wants = (row.wants || []).join(", ");
  return {
    subject: `New ${INTEL} inquiry: ${row.org} (${row.org_type})`,
    html: layout({
      preheader: `${row.name}, ${row.role || row.org_type}, ${row.location || ""}`,
      kicker: sticker("New inquiry", C.red, -2),
      title: esc(row.org),
      intro: line("Name", row.name) + line("Role", row.role) + line("Type", row.org_type) + line("Location", row.location) +
        line("Email", row.email) + line("Phone", row.phone) + line("Wants", wants) + line("Leaders", row.size) + line("Timeframe", row.timeframe) +
        (row.message ? `<br><b>Their note:</b><br>${esc(row.message).replace(/\n/g, "<br>")}` : ""),
      cta: { label: `Email ${firstName(row.name)}`, href: `mailto:${row.email}` },
      signoff: "theafterparty.tv/intel",
      footnote: "Inquiry notice from theafterparty.tv/intel. All inquiries are in theafterparty.tv/admin under Inquiries.",
    }),
    text: `New ${INTEL} inquiry
${row.org} (${row.org_type})
Name: ${row.name}
Role: ${row.role || ""}
Location: ${row.location || ""}
Email: ${row.email}
Phone: ${row.phone}
Wants: ${wants}
Leaders: ${row.size || ""}
Timeframe: ${row.timeframe || ""}

${row.message || ""}`,
  };
}

/* ---------- Resend ---------- */
export function mailConfig() {
  return { key: Netlify.env.get("RESEND_API_KEY"), from: Netlify.env.get("MAIL_FROM"), replyTo: Netlify.env.get("MAIL_REPLY_TO") };
}
/** one email; optional scheduled_at (ISO). Returns the Resend id or throws. */
export async function sendOne(to, msg, scheduledAt) {
  const { key, from, replyTo } = mailConfig();
  if (!key || !from) throw new Error("email-not-configured");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], ...(msg.cc && msg.cc.length ? { cc: msg.cc } : {}), ...(replyTo ? { reply_to: replyTo } : {}), subject: msg.subject, html: msg.html, text: msg.text, ...(scheduledAt ? { scheduled_at: scheduledAt } : {}) }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`resend-${res.status}-${out.name || ""}`);
  return out.id;
}
/** up to 100 per call (Resend batch). Returns per-message ids in order, or throws. */
export async function sendBatch(items) {
  const { key, from, replyTo } = mailConfig();
  if (!key || !from) throw new Error("email-not-configured");
  const res = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(items.map(({ to, msg }) => ({ from, to: [to], ...(replyTo ? { reply_to: replyTo } : {}), subject: msg.subject, html: msg.html, text: msg.text }))),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`resend-${res.status}-${out.name || ""}`);
  return (out.data || []).map((d) => d.id);
}

/** the ~20-minute heads up, only to people who requested this show. email_log kind 'soon' makes it once per person. */
export async function sendSoon(sql, show, mins) {
  const showIso = new Date(show.start).toISOString();
  const priv = privateShow(show.start);
  if (priv) return sendPrivate(sql, show, priv, "soon", (p, zoom) => leadersSoonEmail(p, show, zoom, mins));
  const people = await sql`
    SELECT DISTINCT ON (lower(s.email)) s.id, s.name, lower(s.email) AS email
    FROM public.signups s
    WHERE s.show_at = ${showIso} AND s.status <> 'declined'
      AND NOT EXISTS (SELECT 1 FROM public.unsubscribes u WHERE u.email = lower(s.email))
      AND NOT EXISTS (SELECT 1 FROM public.email_log l WHERE l.kind = 'soon' AND l.show_at = ${showIso} AND lower(l.email) = lower(s.email))
    ORDER BY lower(s.email), s.id`;
  let sent = 0, failed = 0;
  for (let i = 0; i < people.length; i += 100) {
    const chunk = people.slice(i, i + 100);
    try {
      const ids = await sendBatch(chunk.map((p) => ({ to: p.email, msg: soonEmail(p, show, mins) })));
      for (let j = 0; j < chunk.length; j++) {
        await sql`INSERT INTO public.email_log (kind, email, signup_id, show_at, resend_id) VALUES ('soon', ${chunk[j].email}, ${chunk[j].id}, ${showIso}, ${ids[j] || null}) ON CONFLICT DO NOTHING`;
      }
      sent += chunk.length;
    } catch (e) { console.error("soon batch", e.message); failed += chunk.length; }
  }
  return { sent, failed, audience: people.length };
}
/** private night: only that night's registrants (not passed, not unsubscribed), with the Zoom link. Nobody else. */
async function sendPrivate(sql, show, priv, kind, make) {
  const showIso = new Date(show.start).toISOString();
  const zoom = (Netlify.env.get("LEADERS_ZOOM_LINK") || Netlify.env.get("ZOOM_LINK") || "").trim();
  if (!/^https:\/\//.test(zoom)) { console.error("private night: LEADERS_ZOOM_LINK missing"); return { sent: 0, failed: 0, audience: 0, note: "zoom-missing" }; }
  const people = await sql`
    SELECT DISTINCT ON (lower(s.email)) s.id, s.name, lower(s.email) AS email
    FROM public.signups s
    WHERE s.show_at = ${showIso} AND s.track = ${priv.track} AND s.status <> 'declined'
      AND NOT EXISTS (SELECT 1 FROM public.unsubscribes u WHERE u.email = lower(s.email))
      AND NOT EXISTS (SELECT 1 FROM public.email_log l WHERE l.kind = ${kind} AND l.show_at = ${showIso} AND lower(l.email) = lower(s.email))
    ORDER BY lower(s.email), s.id`;
  let sent = 0, failed = 0;
  for (let i = 0; i < people.length; i += 100) {
    const chunk = people.slice(i, i + 100);
    try {
      const ids = await sendBatch(chunk.map((p) => ({ to: p.email, msg: make(p, zoom) })));
      for (let j = 0; j < chunk.length; j++) {
        await sql`INSERT INTO public.email_log (kind, email, signup_id, show_at, resend_id) VALUES (${kind}, ${chunk[j].email}, ${chunk[j].id}, ${showIso}, ${ids[j] || null}) ON CONFLICT DO NOTHING`;
      }
      sent += chunk.length;
    } catch (e) { console.error("private batch", kind, e.message); failed += chunk.length; }
  }
  return { sent, failed, audience: people.length, private: priv.track };
}
export async function sendReminders(sql, show) {
  const showIso = new Date(show.start).toISOString();
  const priv = privateShow(show.start);
  if (priv) return sendPrivate(sql, show, priv, "reminder", (p, zoom) => leadersLinkEmail(p, show, zoom));
  const people = await sql`
    SELECT DISTINCT ON (lower(s.email)) lower(s.email) AS email, s.name, s.mine
    FROM (SELECT email, name, (show_at = ${showIso}) AS mine FROM public.signups
            WHERE COALESCE(track, '') <> 'leaders'   -- Sherman's rule: private-night registrants (pastors) never get the weekly show email
          UNION ALL SELECT email, name, false FROM public.subscribers) s   -- subscribers: /word list, no word request
    WHERE NOT EXISTS (SELECT 1 FROM public.unsubscribes u WHERE u.email = lower(s.email))
      AND NOT EXISTS (SELECT 1 FROM public.email_log l WHERE l.kind = 'reminder' AND l.show_at = ${showIso} AND lower(l.email) = lower(s.email))
    ORDER BY lower(s.email), s.mine DESC`;   // requested this show wins, so they get the personal version
  let sent = 0, failed = 0;
  for (let i = 0; i < people.length; i += 100) {
    const chunk = people.slice(i, i + 100);
    try {
      const ids = await sendBatch(chunk.map((p) => ({ to: p.email, msg: reminderEmail(p.email, show, p.mine ? p : null) })));
      for (let j = 0; j < chunk.length; j++) {
        await sql`INSERT INTO public.email_log (kind, email, show_at, resend_id) VALUES ('reminder', ${chunk[j].email}, ${showIso}, ${ids[j] || null}) ON CONFLICT DO NOTHING`;
      }
      sent += chunk.length;
    } catch (e) { console.error("reminder batch", e.message); failed += chunk.length; }
  }
  return { sent, failed, audience: people.length };
}
