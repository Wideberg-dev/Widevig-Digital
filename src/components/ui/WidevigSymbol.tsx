import React, { useId } from "react";

/** The Widevig Digital AS symbol: the "W" plus three squares. Same geometry as public/brand/widevig-digital-*.svg. */
export const WIDEVIG_SYMBOL_VIEWBOX = "31 12 524 208";
export const WIDEVIG_SYMBOL_PATH =
  "M35 16H151Q139 16 148.24 28L225 127.69L248 97.82L276 134.18L213 216L79.02 42Q59 16 35 16Z" +
  "M187 16H291L377 127.69L452.99 29Q463 16 449 16H543Q519 16 505.14 34L365 216L231.02 42Q211 16 187 16Z";
/** Top-left corners of the 25 px squares (top, middle, bottom) */
export const WIDEVIG_SYMBOL_SQUARES: [number, number][] = [
  [526, 127],
  [494, 159],
  [526, 191],
];

/**
 * `gold` uses the brand gradient; `solid` takes the current text color, so it follows the active style.
 * Decorative by default; pass `title` when the symbol stands alone and needs an accessible name.
 */
export const WidevigSymbol: React.FC<{ variant?: "gold" | "solid"; className?: string; title?: string }> = ({
  variant = "gold",
  className,
  title,
}) => {
  // Several symbols can be on the page at once, so each needs its own gradient id
  const gradientId = `wv-gold-${useId().replace(/:/g, "")}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={WIDEVIG_SYMBOL_VIEWBOX}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {variant === "gold" && (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor="#fff0b0" />
            <stop offset="0.22" stopColor="#d49a35" />
            <stop offset="0.48" stopColor="#ffdc83" />
            <stop offset="0.72" stopColor="#a96516" />
            <stop offset="1" stopColor="#f4c65f" />
          </linearGradient>
        </defs>
      )}
      <g fill={variant === "gold" ? `url(#${gradientId})` : "currentColor"}>
        <path d={WIDEVIG_SYMBOL_PATH} />
        {/* Separate elements, so each square gets its own gold sheen as in the original artwork */}
        {WIDEVIG_SYMBOL_SQUARES.map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={25} height={25} />
        ))}
      </g>
    </svg>
  );
};
