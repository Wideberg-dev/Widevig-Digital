import React, { useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Gauge, Lock, Mail, MapPin, Search, Smartphone, Accessibility } from "lucide-react";
import { Eyebrow, Reveal, WordsReveal } from "../ui/Motion";
import { COMPANY } from "../../config";

const CHECKS = [
  {
    icon: Gauge,
    title: "Hastighet",
    text: "Hvor raskt siden lastes på mobilnett, og hva som gjør den treg.",
  },
  {
    icon: Smartphone,
    title: "Mobil",
    text: "Om siden er lett å lese og bruke på telefon, der de fleste kundene dine er.",
  },
  {
    icon: Search,
    title: "Synlighet i Google",
    text: "Titler, beskrivelser og Google-bedriftsprofil, så folk i nærområdet finner deg.",
  },
  {
    icon: Lock,
    title: "Sikkerhet",
    text: "HTTPS, utdaterte programtillegg og andre vanlige svakheter.",
  },
  {
    icon: Accessibility,
    title: "Universell utforming",
    text: "Kontrast, tekststørrelse og om siden fungerer for alle.",
  },
];

const STEPS = [
  "Du sender inn adressen til nettsiden din.",
  "Vi går gjennom siden og skriver en kort rapport med det viktigste vi finner.",
  "Du får rapporten på e-post, med konkrete råd du kan gjøre noe med selv.",
];

const inputClass =
  "w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-violet-400/60 focus:bg-white/[0.06] focus:ring-4 focus:ring-violet-500/15";

const CheckForm: React.FC = () => {
  const uid = useId();
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [website, setWebsite] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "manual">("idle");
  const [error, setError] = useState("");

  const body = `Hei!

Jeg vil gjerne ha en gratis nettside-sjekk.

Navn: ${name}
Bedrift: ${company || "Ikke oppgitt"}
Nettside: ${website}
E-post: ${email}

${message}`;
  const mailtoUrl = `mailto:${COMPANY.email}?subject=${encodeURIComponent(
    `Gratis nettside-sjekk: ${company || website}`
  )}&body=${encodeURIComponent(body)}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactName: name,
          companyName: company,
          email,
          website,
          description: message,
          source: "nettside-sjekk",
          companyWebsiteConfirm: honeypot,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Noe gikk galt. Prøv igjen, eller send oss en e-post.");
        setState("idle");
        return;
      }
      setState(data?.delivered ? "sent" : "manual");
    } catch {
      setState("manual");
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {state === "sent" || state === "manual" ? (
        <motion.div
          key="done"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5 py-6 text-center"
          id="check-success"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 text-white">
            <Check className="h-8 w-8" strokeWidth={3} />
          </div>
          {state === "sent" ? (
            <>
              <h3 className="font-display text-2xl font-bold text-white">Takk, {name || "vi har fått den"}!</h3>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-zinc-400">
                Vi ser på nettsiden din og sender rapporten til <strong className="text-white">{email}</strong>.
              </p>
            </>
          ) : (
            <>
              <h3 className="font-display text-2xl font-bold text-white">Ett steg igjen</h3>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-zinc-400">
                Trykk på knappen for å sende forespørselen fra e-posten din, eller skriv til{" "}
                <strong className="select-all text-white">{COMPANY.email}</strong>.
              </p>
              <a
                href={mailtoUrl}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-zinc-950"
              >
                <Mail className="h-4 w-4" /> Send e-posten
              </a>
            </>
          )}
        </motion.div>
      ) : (
        <motion.form
          key="form"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          onSubmit={handleSubmit}
          className="space-y-4"
          id="check-form"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor={`${uid}-name`} className="text-xs font-medium text-zinc-400">Navn *</label>
              <input id={`${uid}-name`} required autoComplete="name" placeholder="Kari Nordmann" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${uid}-company`} className="text-xs font-medium text-zinc-400">Bedrift</label>
              <input id={`${uid}-company`} autoComplete="organization" placeholder="Bedrift AS" value={company} onChange={(e) => setCompany(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-website`} className="text-xs font-medium text-zinc-400">Adressen til nettsiden *</label>
            <input id={`${uid}-website`} required inputMode="url" autoComplete="url" placeholder="www.bedrift.no" value={website} onChange={(e) => setWebsite(e.target.value)} className={inputClass} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-email`} className="text-xs font-medium text-zinc-400">E-post (rapporten sendes hit) *</label>
            <input id={`${uid}-email`} type="email" required autoComplete="email" placeholder="kari@bedrift.no" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-message`} className="text-xs font-medium text-zinc-400">Er det noe spesielt du lurer på? (valgfritt)</label>
            <textarea id={`${uid}-message`} rows={3} placeholder="For eksempel: Vi får få henvendelser via nettsiden." value={message} onChange={(e) => setMessage(e.target.value)} className={`${inputClass} resize-y`} />
          </div>
          <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden>
            <label htmlFor={`${uid}-confirm`}>La dette feltet stå tomt</label>
            <input id={`${uid}-confirm`} tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
          </div>
          {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
          <button
            type="submit"
            disabled={state === "sending"}
            className="group flex w-full items-center justify-center gap-2 rounded-full bg-white px-6 py-4 text-sm font-semibold text-zinc-950 shadow-[0_10px_40px_-10px_rgba(167,139,250,0.8)] transition active:scale-[0.99] disabled:opacity-60"
          >
            {state === "sending" ? "Sender …" : "Få gratis nettside-sjekk"}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </button>
          <p className="text-center text-[11px] text-zinc-500">
            Helt gratis og uforpliktende. Vi bruker opplysningene bare til å sende deg rapporten.
          </p>
        </motion.form>
      )}
    </AnimatePresence>
  );
};

/** Landing page for the free website check, linked from the newspaper as widevigdigital.no/sjekk */
export const CheckView: React.FC = () => (
  <div className="space-y-24" id="check-view">
    <div className="grid items-start gap-10 pt-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-6 lg:pt-6">
        <Eyebrow>Gratis nettside-sjekk</Eyebrow>
        <h1 className="font-display text-4xl font-extrabold leading-[1.04] tracking-[-0.035em] text-white sm:text-6xl">
          <WordsReveal text="Hvor godt fungerer" />{" "}
          <span className="text-gradient italic pr-[0.08em]">nettsiden din?</span>
        </h1>
        <p className="max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
          Vi er et nystartet IT-selskap i {COMPANY.place}. For å bli kjent med bedriftene rundt oss tilbyr vi en
          gratis gjennomgang av nettsiden din. Du får en kort rapport med det viktigste som kan bli bedre, og
          ingen forpliktelser.
        </p>
        <p className="inline-flex items-center gap-2 text-sm text-zinc-300">
          <MapPin className="h-4 w-4 text-violet-300" /> {COMPANY.shortName}, {COMPANY.place} i {COMPANY.municipality}
        </p>
        <ol className="space-y-3 pt-2">
          {STEPS.map((step, i) => (
            <li key={step} className="flex gap-3 text-sm leading-relaxed text-zinc-300">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono text-[11px] text-violet-200">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>

      <Reveal className="lg:col-span-6" y={16}>
        <div className="relative rounded-[2rem] border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl sm:p-8">
          <h2 className="mb-5 font-display text-xl font-semibold text-white">Bestill sjekken</h2>
          <CheckForm />
        </div>
      </Reveal>
    </div>

    <section className="space-y-8" aria-labelledby="check-what">
      <h2 id="check-what" className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
        Dette ser vi på
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {CHECKS.map(({ icon: Icon, title, text }, i) => (
          <Reveal key={title} delay={i * 0.06}>
            <div className="h-full space-y-3 rounded-3xl border border-white/10 bg-white/[0.03] p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="font-display text-base font-semibold text-white">{title}</h3>
              <p className="text-sm leading-relaxed text-zinc-400">{text}</p>
            </div>
          </Reveal>
        ))}
      </div>
      <p className="text-sm text-zinc-500">
        Har du ingen nettside ennå? Skriv det i skjemaet, så forteller vi hva vi ville gjort for akkurat din bedrift.
      </p>
    </section>
  </div>
);
