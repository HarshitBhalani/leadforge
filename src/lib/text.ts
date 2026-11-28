/** Text written only in Latin script (plus digits, punctuation, symbols, spaces). */
export const LATIN_RE = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u;

/** Text containing Arabic script. */
export const ARABIC_RE = /\p{Script=Arabic}/u;
