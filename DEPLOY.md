# Publisere widevigdigital.no

Nettsiden er en Node-app (Express + Vite). Den trenger en server som kjører hele tiden,
fordi kontaktskjemaet og nettside-sjekken sender e-post fra serveren.

## 1. Hosting (anbefalt: Render)

1. Lag konto på https://render.com og logg inn med GitHub.
2. **New → Web Service**, velg repoet `Widevig-Digital`.
3. Innstillinger:
   - Region: **Frankfurt (EU)**
   - Runtime: Node (eller Docker, `Dockerfile` ligger i repoet)
   - Build command: `npm ci && npm run build`
   - Start command: `npm start`
   - Plan: **Starter** (ca. 7 USD/mnd). Gratisplanen sover etter 15 minutter uten besøk,
     og første besøk tar da opptil et minutt. Det er dårlig når avisa sender lesere.
4. Miljøvariabler (Environment):
   - `RESEND_API_KEY` – se steg 3
   - `CONTACT_EMAIL` – adressen som skal få henvendelsene
   - `MAIL_FROM` – f.eks. `Widevig Digital <skjema@widevigdigital.no>`
   - `APP_URL` – `https://widevigdigital.no`
   - `GEMINI_API_KEY` – valgfri, brukes bare av AI-rådgiveren

## 2. Domene

1. I Render: **Settings → Custom Domains**, legg til `widevigdigital.no` og `www.widevigdigital.no`.
2. Hos domeneleverandøren (der du kjøpte widevigdigital.no), legg inn DNS-postene Render viser
   (vanligvis en A-post for `@` og en CNAME for `www`).
3. Render lager HTTPS-sertifikat automatisk når DNS er på plass (minutter til noen timer).

## 3. E-post fra skjemaene (Resend)

1. Lag konto på https://resend.com (gratis opptil 3 000 e-poster i måneden).
2. **Domains → Add domain**: `widevigdigital.no`, region EU. Legg inn DNS-postene de viser.
3. **API Keys → Create**, og lim nøkkelen inn som `RESEND_API_KEY` i Render.
4. Test: send inn skjemaet på /sjekk og se at e-posten kommer fram.

Uten `RESEND_API_KEY` sender ikke skjemaene. Besøkende får da en feilmelding med
e-postadressen din, så sjekk at nøkkelen er satt før lansering.

## 4. Automatisk nettside-sjekk (PageSpeed Insights)

Når noen bestiller gratis sjekk på /sjekk, kjører serveren Google Lighthouse (samme som i Chrome
DevTools) og egne sjekker av sikkerhet og oppsett. Rapporten sendes til `CONTACT_EMAIL`, ikke til
kunden. Svar på e-posten, slett den gule boksen, skriv et par personlige setninger og send.

1. Gå til https://console.cloud.google.com og lag et prosjekt (f.eks. «widevig-digital»).
2. **APIs & Services → Library**, søk etter **PageSpeed Insights API** og trykk **Enable**.
3. **APIs & Services → Credentials → Create credentials → API key**.
4. Trykk på nøkkelen, velg **Restrict key → PageSpeed Insights API**, og lagre.
5. Legg den inn som `PAGESPEED_API_KEY` i Render. Det er gratis (25 000 sjekker per dag).

## 5. Etter lansering

- Legg siden inn i Google Search Console og send inn `https://widevigdigital.no/sitemap.xml`.
- Lag en Google-bedriftsprofil for Widevig Digital AS i Lakselv.
- Legg bilder i `public/team/axel.jpg` og `public/team/maren.jpg`.
- Legg LinkedIn-adresser i `src/data/mockData.ts` (ikonet vises bare når feltet er fylt ut).
- Firmaopplysninger (e-post, org.nr., sted) endres på ett sted: `src/config.ts`.
