/**
 * Free website check: runs Lighthouse through the PageSpeed Insights API plus a few checks of our own,
 * and builds a Norwegian report that is e-mailed to Widevig (not the customer) for a personal follow-up.
 */
import dns from "dns/promises";
import net from "net";

const PSI_URL = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"] as const;
type Category = (typeof CATEGORIES)[number];

const CATEGORY_NAMES: Record<Category, string> = {
  performance: "Hastighet",
  accessibility: "Universell utforming",
  "best-practices": "Beste praksis og sikkerhet",
  seo: "Synlighet i Google (SEO)",
};

const METRICS: { id: string; name: string }[] = [
  { id: "largest-contentful-paint", name: "Største innhold vises (LCP)" },
  { id: "first-contentful-paint", name: "Første innhold vises (FCP)" },
  { id: "total-blocking-time", name: "Blokkeringstid (TBT)" },
  { id: "cumulative-layout-shift", name: "Layoutforskyvning (CLS)" },
  { id: "speed-index", name: "Hastighetsindeks" },
];

export interface Finding {
  title: string;
  detail?: string;
  category: string;
}

export interface LighthouseResult {
  strategy: "mobile" | "desktop";
  scores: Partial<Record<Category, number>>;
  metrics: { name: string; value: string }[];
  findings: Finding[];
}

export interface OwnCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface SiteReport {
  url: string;
  finalUrl: string;
  mobile?: LighthouseResult;
  desktop?: LighthouseResult;
  checks: OwnCheck[];
  errors: string[];
}

/** Turns what a visitor typed ("bedrift.no", "www.bedrift.no/") into a URL, or null */
export function normalizeUrl(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.username || url.password) return null;
    if (url.port && !["80", "443"].includes(url.port)) return null;
    if (!url.hostname.includes(".") || net.isIP(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

const isPrivateAddress = (ip: string) => {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
    );
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith("::ffff:")) return isPrivateAddress(lower.slice(7));
  return lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
};

/** Our server fetches the visitor's URL, so it must never reach internal addresses */
async function assertPublicHost(hostname: string) {
  const addresses = await dns.lookup(hostname, { all: true });
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error("Adressen peker ikke til en offentlig nettside.");
  }
}

/** Fetches a page ourselves (redirects checked one by one), max 2 MB of HTML */
async function fetchPage(start: URL) {
  let url = start;
  for (let hop = 0; hop < 6; hop++) {
    await assertPublicHost(url.hostname);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; NettsideSjekk/1.0)", Accept: "text/html" },
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      const next = new URL(location, url);
      if (!["http:", "https:"].includes(next.protocol)) throw new Error("Ugyldig videresending.");
      url = next;
      continue;
    }
    const reader = res.body?.getReader();
    let html = "";
    if (reader) {
      const decoder = new TextDecoder();
      let size = 0;
      while (size < 2_000_000) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        html += decoder.decode(value, { stream: true });
      }
      reader.cancel().catch(() => {});
    }
    return { finalUrl: url, status: res.status, headers: res.headers, html };
  }
  throw new Error("For mange videresendinger.");
}

const attr = (html: string, pattern: RegExp) => html.match(pattern)?.[1]?.trim() ?? "";
const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

async function ownChecks(url: URL): Promise<{ finalUrl: string; checks: OwnCheck[] }> {
  const checks: OwnCheck[] = [];
  const page = await fetchPage(url);
  const { html, headers, finalUrl } = page;

  // Does plain http end up on https?
  let httpsRedirect = finalUrl.protocol === "https:";
  if (url.protocol === "https:") {
    try {
      const plain = await fetchPage(new URL(url.href.replace(/^https:/, "http:")));
      httpsRedirect = plain.finalUrl.protocol === "https:";
    } catch {
      // http not reachable at all is fine
    }
  }
  checks.push({
    label: "HTTPS",
    ok: finalUrl.protocol === "https:" && httpsRedirect,
    detail:
      finalUrl.protocol !== "https:"
        ? "Siden bruker ikke HTTPS. Nettlesere merker den som «Ikke sikker»."
        : httpsRedirect
          ? "Siden bruker HTTPS, og http sendes videre til https."
          : "Siden har HTTPS, men http-versjonen sendes ikke videre.",
  });
  checks.push({
    label: "Siden svarer",
    ok: page.status >= 200 && page.status < 300,
    detail: `Statuskode ${page.status}.`,
  });

  const title = decodeEntities(attr(html, /<title[^>]*>([\s\S]*?)<\/title>/i));
  checks.push({
    label: "Sidetittel",
    ok: title.length >= 10 && title.length <= 65,
    detail: title ? `«${title.slice(0, 90)}» (${title.length} tegn, anbefalt 10–65).` : "Mangler sidetittel.",
  });
  const description = decodeEntities(
    attr(html, /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i) ||
      attr(html, /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)
  );
  checks.push({
    label: "Beskrivelse i Google",
    ok: description.length >= 50 && description.length <= 160,
    detail: description
      ? `${description.length} tegn (anbefalt 50–160).`
      : "Mangler meta-beskrivelse, så Google velger tekst selv.",
  });
  checks.push({
    label: "Tilpasset mobil",
    ok: /<meta[^>]+name=["']viewport["']/i.test(html),
    detail: /<meta[^>]+name=["']viewport["']/i.test(html) ? "Har viewport-innstilling." : "Mangler viewport, så siden blir liten på mobil.",
  });
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  checks.push({
    label: "Hovedoverskrift (H1)",
    ok: h1Count === 1,
    detail: h1Count === 0 ? "Ingen H1-overskrift." : h1Count === 1 ? "Én H1, som anbefalt." : `${h1Count} H1-overskrifter (anbefalt én).`,
  });
  const ogImage = /<meta[^>]+property=["']og:image["']/i.test(html);
  checks.push({
    label: "Deling på Facebook/LinkedIn",
    ok: ogImage,
    detail: ogImage ? "Har delingsbilde (og:image)." : "Mangler delingsbilde, så lenker ser kjedelige ut når de deles.",
  });

  const securityHeaders: [string, string][] = [
    ["strict-transport-security", "HSTS"],
    ["content-security-policy", "Content-Security-Policy"],
    ["x-content-type-options", "X-Content-Type-Options"],
    ["referrer-policy", "Referrer-Policy"],
  ];
  const missing = securityHeaders.filter(([h]) => !headers.get(h)).map(([, name]) => name);
  const clickjack = headers.get("x-frame-options") || /frame-ancestors/i.test(headers.get("content-security-policy") || "");
  if (!clickjack) missing.push("vern mot innramming (X-Frame-Options)");
  checks.push({
    label: "Sikkerhetsheadere",
    ok: missing.length <= 1,
    detail: missing.length ? `Mangler: ${missing.join(", ")}.` : "Alle vanlige sikkerhetsheadere er på plass.",
  });

  const generator = attr(html, /<meta[^>]+name=["']generator["'][^>]*content=["']([^"']*)["']/i);
  const server = headers.get("server") || "";
  const poweredBy = headers.get("x-powered-by") || "";
  const versionLeak = [generator, server, poweredBy].filter((v) => /\d+\.\d+/.test(v));
  checks.push({
    label: "Viser programvareversjon",
    ok: versionLeak.length === 0,
    detail: versionLeak.length
      ? `Siden forteller hvilken versjon den kjører (${versionLeak.join(", ")}). Det gjør det lettere å finne kjente svakheter.`
      : generator
        ? `Laget med ${generator}, uten versjonsnummer.`
        : "Ingen versjonsnummer synlig.",
  });

  return { finalUrl: finalUrl.href, checks };
}

async function lighthouse(url: string, strategy: "mobile" | "desktop"): Promise<LighthouseResult> {
  const params = new URLSearchParams({ url, strategy, locale: "no" });
  CATEGORIES.forEach((c) => params.append("category", c));
  if (process.env.PAGESPEED_API_KEY) params.set("key", process.env.PAGESPEED_API_KEY);
  const res = await fetch(`${PSI_URL}?${params}`, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`PageSpeed ${strategy} ${res.status}: ${body.slice(0, 300)}`);
  }
  const data: any = await res.json();
  const lh = data.lighthouseResult;
  const scores: LighthouseResult["scores"] = {};
  const findings: Finding[] = [];
  for (const c of CATEGORIES) {
    const cat = lh?.categories?.[c];
    if (!cat) continue;
    scores[c] = Math.round((cat.score ?? 0) * 100);
    const refs: any[] = (cat.auditRefs || []).filter((r: any) => r.weight > 0 || c === "performance");
    for (const ref of refs) {
      const audit = lh.audits?.[ref.id];
      if (!audit || audit.score === null || audit.score >= 0.9) continue;
      if (!["binary", "numeric", "metricSavings"].includes(audit.scoreDisplayMode)) continue;
      if (METRICS.some((m) => m.id === ref.id)) continue;
      findings.push({
        title: audit.title,
        detail: audit.displayValue,
        category: CATEGORY_NAMES[c],
        // sort key: weight first, then how badly it failed
        ...({ _rank: (ref.weight || 1) * (1 - audit.score) } as object),
      });
    }
  }
  findings.sort((a: any, b: any) => b._rank - a._rank);
  const metrics = METRICS.map((m) => ({ name: m.name, value: lh?.audits?.[m.id]?.displayValue || "–" }));
  return {
    strategy,
    scores,
    metrics,
    findings: findings.slice(0, 8).map(({ title, detail, category }) => ({ title, detail, category })),
  };
}

export async function analyzeSite(input: string): Promise<SiteReport> {
  const url = normalizeUrl(input);
  if (!url) throw new Error(`Kunne ikke tolke «${input}» som en nettadresse.`);
  const report: SiteReport = { url: url.href, finalUrl: url.href, checks: [], errors: [] };

  const [own, mobile, desktop] = await Promise.allSettled([
    ownChecks(url),
    lighthouse(url.href, "mobile"),
    lighthouse(url.href, "desktop"),
  ]);
  if (own.status === "fulfilled") {
    report.finalUrl = own.value.finalUrl;
    report.checks = own.value.checks;
  } else report.errors.push(`Egne sjekker: ${own.reason?.message || own.reason}`);
  if (mobile.status === "fulfilled") report.mobile = mobile.value;
  else report.errors.push(`Lighthouse mobil: ${mobile.reason?.message || mobile.reason}`);
  if (desktop.status === "fulfilled") report.desktop = desktop.value;
  else report.errors.push(`Lighthouse PC: ${desktop.reason?.message || desktop.reason}`);
  return report;
}

// ---------- Report rendering ----------

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Lighthouse titles contain `code` and [links](url); keep the text only
const plain = (s = "") => s.replace(/\s*\[[^\]]+\]\([^)]+\)\.?/g, "").replace(/`/g, "").trim();

const scoreColor = (n: number) => (n >= 90 ? "#0a7d33" : n >= 50 ? "#b35c00" : "#c0262d");
const scoreWord = (n: number) => (n >= 90 ? "Bra" : n >= 50 ? "Kan bli bedre" : "Bør fikses");

export interface CheckRequest {
  name: string;
  company: string;
  email: string;
  website: string;
  message: string;
}

export function renderReport(r: SiteReport, req: CheckRequest) {
  const lh = r.mobile || r.desktop;
  const firstName = req.name.split(" ")[0] || req.name;
  const scoreRows = (Object.keys(CATEGORY_NAMES) as Category[])
    .map((c) => {
      const m = r.mobile?.scores[c];
      const d = r.desktop?.scores[c];
      const cell = (n?: number) =>
        n === undefined
          ? `<td style="padding:8px 12px;color:#888">–</td>`
          : `<td style="padding:8px 12px;font-weight:700;color:${scoreColor(n)}">${n} <span style="font-weight:400;font-size:12px">${scoreWord(n)}</span></td>`;
      return `<tr style="border-top:1px solid #eee"><td style="padding:8px 12px">${CATEGORY_NAMES[c]}</td>${cell(m)}${cell(d)}</tr>`;
    })
    .join("");

  const findings = (r.mobile?.findings.length ? r.mobile.findings : r.desktop?.findings) || [];
  const findingItems = findings
    .map(
      (f) =>
        `<li style="margin:0 0 8px"><strong>${esc(plain(f.title))}</strong>${f.detail ? ` <span style="color:#666">(${esc(plain(f.detail))})</span>` : ""}<br><span style="color:#888;font-size:12px">${esc(f.category)}</span></li>`
    )
    .join("");

  const checkRows = r.checks
    .map(
      (c) =>
        `<tr style="border-top:1px solid #eee"><td style="padding:8px 12px;width:24px">${c.ok ? "✅" : "⚠️"}</td><td style="padding:8px 12px;font-weight:600">${esc(c.label)}</td><td style="padding:8px 12px;color:#444">${esc(c.detail)}</td></tr>`
    )
    .join("");

  const metricRows = (r.mobile?.metrics || [])
    .map((m) => `<tr style="border-top:1px solid #eee"><td style="padding:6px 12px">${esc(m.name)}</td><td style="padding:6px 12px;font-weight:600">${esc(m.value)}</td></tr>`)
    .join("");

  const reportHtml = `
<h2 style="margin:0 0 4px;font-size:20px">Nettside-sjekk av ${esc(r.finalUrl)}</h2>
<p style="margin:0 0 20px;color:#666;font-size:13px">Utført ${new Date().toLocaleDateString("nb-NO", { timeZone: "Europe/Oslo" })} av Widevig Digital AS</p>
${lh ? `<h3 style="font-size:16px;margin:24px 0 8px">Poeng (0–100)</h3>
<table style="border-collapse:collapse;width:100%;font-size:14px"><tr style="text-align:left;color:#666"><th style="padding:8px 12px">Område</th><th style="padding:8px 12px">Mobil</th><th style="padding:8px 12px">PC</th></tr>${scoreRows}</table>` : ""}
${metricRows ? `<h3 style="font-size:16px;margin:24px 0 8px">Lastetid på mobil</h3><table style="border-collapse:collapse;width:100%;font-size:14px">${metricRows}</table>` : ""}
${findingItems ? `<h3 style="font-size:16px;margin:24px 0 8px">Det viktigste å forbedre</h3><ol style="padding-left:20px;font-size:14px">${findingItems}</ol>` : ""}
${checkRows ? `<h3 style="font-size:16px;margin:24px 0 8px">Sikkerhet og grunnleggende oppsett</h3><table style="border-collapse:collapse;width:100%;font-size:14px">${checkRows}</table>` : ""}
<p style="margin:24px 0 0;color:#888;font-size:12px">Hastighet, universell utforming og SEO er målt med Google Lighthouse, det samme verktøyet som ligger i Chrome DevTools.</p>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f6;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1a1a1a">
<div style="max-width:680px;margin:0 auto;padding:24px">
<div style="background:#fff7e0;border:1px solid #f0d58a;border-radius:10px;padding:16px;font-size:14px;margin-bottom:20px">
<strong>Til Axel – ikke send denne delen.</strong><br>
Ny gratis sjekk fra <strong>${esc(req.name || "ukjent")}</strong>${req.company ? ` (${esc(req.company)})` : ""}, ${esc(req.email)}.<br>
${req.message ? `Melding: «${esc(req.message)}»<br>` : ""}
${r.errors.length ? `<span style="color:#c0262d">Noe feilet: ${esc(r.errors.join(" | "))}</span><br>` : ""}
Svar på denne e-posten for å skrive til kunden. Slett denne gule boksen, skriv et par personlige setninger øverst, og send.
</div>
<div style="background:#fff;border-radius:10px;padding:28px">
<p style="margin:0 0 16px;font-size:15px">Hei ${esc(firstName || "")},</p>
<p style="margin:0 0 16px;font-size:15px">Takk for at du bestilte en gratis nettside-sjekk. Her er resultatet for ${esc(new URL(r.finalUrl).hostname)}.</p>
<p style="margin:0 0 16px;font-size:15px;background:#eef2ff;padding:12px;border-radius:8px">[Skriv 2–3 setninger her: hva du la merke til, og hva du ville gjort først.]</p>
${reportHtml}
<p style="margin:24px 0 0;font-size:15px">Si gjerne fra om du vil ha hjelp med noe av dette. Det er helt uforpliktende.</p>
<p style="margin:16px 0 0;font-size:15px">Vennlig hilsen<br>Axel Wideberg<br>Widevig Digital AS · widevigdigital.no</p>
</div></div></body></html>`;

  const text = [
    `Nettside-sjekk av ${r.finalUrl}`,
    `Kunde: ${req.name} ${req.company ? `(${req.company})` : ""} <${req.email}>`,
    r.errors.length ? `Feil: ${r.errors.join(" | ")}` : "",
    "",
    ...(Object.keys(CATEGORY_NAMES) as Category[]).map(
      (c) => `${CATEGORY_NAMES[c]}: mobil ${r.mobile?.scores[c] ?? "–"}, PC ${r.desktop?.scores[c] ?? "–"}`
    ),
    "",
    "Det viktigste å forbedre:",
    ...findings.map((f, i) => `${i + 1}. ${plain(f.title)}${f.detail ? ` (${plain(f.detail)})` : ""}`),
    "",
    ...r.checks.map((c) => `${c.ok ? "OK" : "!!"} ${c.label}: ${c.detail}`),
  ]
    .filter((l) => l !== undefined)
    .join("\n");

  return { html, text };
}
