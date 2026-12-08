import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { analyzeSite, renderReport, type CheckRequest } from "./siteCheck";

dotenv.config();

const app = express();
// Hosting platforms (Cloud Run, Render, Railway …) provide the port through PORT
const PORT = Number(process.env.PORT) || 3000;

// Behind the host's proxy, so req.ip is the visitor's address
app.set("trust proxy", 1);
app.use(express.json({ limit: "50kb" }));

// Initialize Gemini Client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

// Where enquiries are delivered. Override with CONTACT_EMAIL on the host.
const CONTACT_EMAIL = process.env.CONTACT_EMAIL || "axel@widevig.com";
// Sender address for the notification e-mail. Must be on a domain verified in Resend.
const MAIL_FROM = process.env.MAIL_FROM || "Widevig Digital <skjema@widevigdigital.no>";

// Simple in-memory rate limit, so the form and the AI endpoint can't be spammed from one address
const hits = new Map<string, number[]>();
const rateLimited = (key: string, limit: number, windowMs: number) => {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > limit;
};
const clientIp = (req: express.Request) => req.ip || req.socket.remoteAddress || "ukjent";

const clean = (value: unknown, max = 2000) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const SOURCE_LABELS: Record<string, string> = {
  "nettside-sjekk": "Gratis nettside-sjekk",
};

/** Sends the enquiry through Resend. Returns false when no API key is configured or sending fails. */
async function deliverEnquiry(subject: string, text: string, replyTo: string, html?: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY mangler, så henvendelsen ble ikke sendt.");
    return false;
  }
  const send = (withReplyTo: boolean) =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: MAIL_FROM,
        to: [CONTACT_EMAIL],
        ...(withReplyTo ? { reply_to: [replyTo] } : {}),
        subject,
        text,
        ...(html ? { html } : {}),
      }),
    });
  try {
    // Resend is stricter than the form about addresses (e.g. æ, ø, å). The visitor's address is
    // also in the e-mail text, so if Resend refuses it as reply_to, send without it.
    const useReplyTo = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(replyTo);
    let res = await send(useReplyTo);
    let body = res.ok ? "" : await res.text();
    if (!res.ok && useReplyTo && res.status === 422 && body.includes("reply_to")) {
      console.warn("Resend godtok ikke reply_to, sender uten:", body);
      res = await send(false);
      body = res.ok ? "" : await res.text();
    }
    if (!res.ok) {
      console.error("Resend error:", res.status, body);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Resend request failed:", error);
    return false;
  }
}

// At most a few analyses at once, so a burst of sign-ups can't exhaust the server
let checksRunning = 0;
const MAX_PARALLEL_CHECKS = 3;

/** Analyses the site and e-mails a ready-to-edit report to CONTACT_EMAIL (never to the visitor) */
async function runSiteCheck(request: CheckRequest) {
  if (checksRunning >= MAX_PARALLEL_CHECKS) {
    console.warn("For mange nettside-sjekker samtidig, hopper over:", request.website);
    return;
  }
  checksRunning++;
  try {
    const report = await analyzeSite(request.website);
    if (report.errors.length) console.warn("Nettside-sjekk delvis feilet:", report.errors);
    const { html, text } = renderReport(report, request);
    const host = new URL(report.finalUrl).hostname;
    const sent = await deliverEnquiry(`Rapport klar: ${host} (gratis nettside-sjekk)`, text, request.email, html);
    if (!sent) console.error("Klarte ikke å sende rapporten for", host);
  } catch (error) {
    console.error("Nettside-sjekk feilet:", error);
    await deliverEnquiry(
      `Nettside-sjekk feilet: ${request.website}`,
      `Den automatiske sjekken av ${request.website} feilet, så denne må gjøres manuelt.\n\nFeil: ${(error as Error)?.message || error}\n\nKunde: ${request.name} <${request.email}>`,
      request.email
    );
  } finally {
    checksRunning--;
  }
}

// API Endpoint for Quote Submissions and the free website check
app.post("/api/quote", async (req, res) => {
  try {
    if (rateLimited(`quote:${clientIp(req)}`, 5, 60 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: "For mange forespørsler. Prøv igjen senere." });
    }
    // Honeypot field that people never see; bots fill it in
    if (clean(req.body?.companyWebsiteConfirm)) {
      return res.json({ success: true });
    }

    const contactName = clean(req.body?.contactName, 120);
    const email = clean(req.body?.email, 200);
    const companyName = clean(req.body?.companyName, 160);
    const phone = clean(req.body?.phone, 40);
    const website = clean(req.body?.website, 300);
    const description = clean(req.body?.description, 4000);
    const budgetRange = clean(req.body?.budgetRange, 80);
    const preferredStyle = clean(req.body?.preferredStyle, 80);
    const source = clean(req.body?.source, 40) || "tilbudsskjema";
    const services = Array.isArray(req.body?.selectedServices)
      ? req.body.selectedServices.map((s: unknown) => clean(s, 80)).filter(Boolean).slice(0, 10)
      : [];

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, error: "Skriv inn en gyldig e-postadresse." });
    }

    const kind = SOURCE_LABELS[source] || "Tilbudsforespørsel";
    const subject = `${kind}: ${companyName || contactName || email}`;
    const lines = [
      `Ny henvendelse fra ${process.env.APP_URL || "widevigdigital.no"} (${kind})`,
      "",
      `Navn: ${contactName || "Ikke oppgitt"}`,
      `Bedrift: ${companyName || "Ikke oppgitt"}`,
      `E-post: ${email}`,
      `Telefon: ${phone || "Ikke oppgitt"}`,
      website ? `Nettside: ${website}` : "",
      services.length ? `Tjenester: ${services.join(", ")}` : "",
      budgetRange ? `Budsjett: ${budgetRange}` : "",
      preferredStyle ? `Ønsket stil: ${preferredStyle}` : "",
      "",
      "Melding:",
      description || "Ingen beskrivelse oppgitt.",
      "",
      `Mottatt: ${new Date().toLocaleString("nb-NO", { timeZone: "Europe/Oslo" })}`,
    ].filter((line, i, all) => line !== "" || all[i - 1] !== "");
    const text = lines.join("\n");

    console.log(`[HENVENDELSE] ${subject}\n${text}`);
    const delivered = await deliverEnquiry(subject, text, email);
    if (!delivered) {
      return res.status(502).json({
        success: false,
        error: `Kunne ikke sende henvendelsen akkurat nå. Prøv igjen om litt, eller send en e-post til ${CONTACT_EMAIL}.`,
      });
    }

    res.json({ success: true });

    // The visitor already has their answer; the analysis takes a minute and is mailed to us afterwards
    if (source === "nettside-sjekk" && website) {
      runSiteCheck({ name: contactName, company: companyName, email, website, message: description });
    }
  } catch (error) {
    console.error("Error processing quote submission:", error);
    res.status(500).json({
      success: false,
      error: "Kunne ikke registrere forespørselen. Vennligst prøv igjen.",
    });
  }
});

// API Endpoint for AI Strategy Advisor
app.post("/api/ai-advisor", async (req, res) => {
  try {
    if (rateLimited(`ai:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: "For mange forespørsler. Prøv igjen senere." });
    }
    const { companyName, industry, currentChallenges, primaryGoal, selectedStyleName } = req.body;

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(200).json({
        success: true,
        recommendation: {
          summary: `Strategisk analysenotat for ${companyName || "bedriften din"} (${industry || "Generell bransje"}).`,
          roadmap: [
            "Fase 1: Digital Modenhetsanalyse & UX Auditing (Uke 1-3)",
            "Fase 2: Designsystem og Mikro-arkitektur i valgt stil (" + (selectedStyleName || "Nordisk Minimalisme") + ") (Uke 4-7)",
            "Fase 3: Cloud & AI API-Integrasjon med automatiske arbeidsflyter (Uke 8-12)",
          ],
          designStyleRecommendation: selectedStyleName || "Nordisk Minimalisme",
          keyTechnologies: ["React / TypeScript", "Tailwind CSS", "Gemini AI API", "Cloud Run / Microservices"],
          estimatedTimeline: "8 - 12 uker",
          estimatedRoi: "Avhenger av utgangspunktet. Vi definerer målbare mål sammen i oppstarten.",
        },
      });
    }

    const prompt = `Du er strateg og designer hos Widevig Digital, et lite norsk IKT- og designbyrå.
Svar på norsk med profesjonell, engasjerende tone.
Ikke finn opp tall, prosenter, kundereferanser eller resultater som ikke kan dokumenteres.

Gitt følgende bedriftskontekst:
- Bedriftsnavn: ${companyName || "Anonym Bedrift"}
- Bransje: ${industry || "Teknologi / Tjenester"}
- Hovedutfordring: ${currentChallenges || "Skalering og moderne brukergrensesnitt"}
- Mål: ${primaryGoal || "Bli markedsledende på digital opplevelse"}
- Valgt designstil i appen: ${selectedStyleName || "Nordisk Minimalisme"}

Generer en strukturert strategisk anbefaling i JSON-format med følgende nøkler:
- summary: (En kraftfull oppsummering på 2-3 setninger)
- roadmap: (Array med 3-4 konkrete milepæler/faser)
- designStyleRecommendation: (Begrunnelse for hvorfor den valgte designstilen eller en foreslått stil passer)
- keyTechnologies: (Array med 4 anbefalte teknologier)
- estimatedTimeline: (Estimert gjennomføringstid, f.eks "6 - 10 uker")
- estimatedRoi: (Forventet effekt beskrevet kvalitativt, uten prosenter eller tall, f.eks "Bedre brukeropplevelse og flere henvendelser via nettsiden")

Returner KUN gyldig JSON.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const responseText = response.text || "{}";
    const data = JSON.parse(responseText);

    res.json({
      success: true,
      recommendation: data,
    });
  } catch (error) {
    console.error("Error calling Gemini API:", error);
    res.status(500).json({
      success: false,
      error: "Klarte ikke å generere AI-strategi. Vennligst prøv igjen.",
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Widevig Digital Server running on http://localhost:${PORT}`);
  });
}

startServer();
