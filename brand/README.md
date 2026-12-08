# Logoer

Polerte versjoner av logoene til Widevig AS og Widevig Digital AS.

| Mappe | Selskap | Symbol |
| --- | --- | --- |
| `widevig-as/` | Widevig AS | W |
| `widevig-digital/` | Widevig Digital AS | W med tre ruter |

Hver mappe har samme filer i to farger, **gull** og **sort**:

- `*.svg`: vektor. Bruk denne når det er mulig (nettsider, trykk, profilering). Den kan skaleres til alle størrelser uten å bli uskarp.
- `*-512.png`, `*-1024.png`, `*-2048.png`: PNG med gjennomsiktig bakgrunn, for steder som ikke tar SVG (Word, PowerPoint, e-postsignatur, sosiale medier).

Gull passer på mørk bakgrunn, sort på lys bakgrunn.

Gullfargen er en gradient: `#fff0b0` → `#d49a35` → `#ffdc83` → `#a96516` → `#f4c65f`. Sort er `#111111`.

Nettsiden bruker Widevig Digital-logoen. Filene den serverer ligger i `public/` (`favicon.svg`, `apple-touch-icon.png`, `og-image.png` og `brand/`), og symbolet i headeren tegnes av `src/components/ui/WidevigSymbol.tsx`.
