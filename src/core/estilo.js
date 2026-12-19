// src/core/estilo.js
// Enfeites de texto para as mensagens: versalete unicode, molduras e linhas.

const VERSALETE = {
  a: "ᴀ", b: "ʙ", c: "ᴄ", d: "ᴅ", e: "ᴇ", f: "ꜰ", g: "ɢ", h: "ʜ", i: "ɪ", j: "ᴊ",
  k: "ᴋ", l: "ʟ", m: "ᴍ", n: "ɴ", o: "ᴏ", p: "ᴘ", q: "ǫ", r: "ʀ", s: "ꜱ", t: "ᴛ",
  u: "ᴜ", v: "ᴠ", w: "ᴡ", x: "x", y: "ʏ", z: "ᴢ",
  á: "ᴀ́", à: "ᴀ̀", â: "ᴀ̂", ã: "ᴀ̃", é: "ᴇ́", ê: "ᴇ̂", í: "ɪ́", ó: "ᴏ́", ô: "ᴏ̂",
  õ: "ᴏ̃", ú: "ᴜ́", ç: "ᴄ̧"
};

/** Converte para versalete (letras pequenas maiúsculas). */
export const pequenas = (texto = "") =>
  String(texto)
    .toLowerCase()
    .replace(/[a-záàâãéêíóôõúç]/g, (letra) => VERSALETE[letra] ?? letra);

/** Moldura de abertura com o ícone no meio. */
export const topo = (icone = "✦") => `╭──⭑꒷꒦꒷〘${icone}〙꒷꒦꒷⭑──╮`;

/** Moldura de fechamento. */
export const base = (icone = "✦") => `╰──⭑꒷꒦꒷〘${icone}〙꒷꒦꒷⭑──╯`;

/** Linha decorada. */
export const linha = (icone, texto) => `> ୧⍤⃝${icone}〢★ ˙ ${texto}`;

/** Linha com rótulo em versalete e valor entre colchetes. */
export const campo = (icone, rotulo, valor) => linha(icone, `*${pequenas(rotulo)}* 「 ${valor} 」`);

/** Bloco com moldura em volta das linhas. */
export const bloco = (icone, linhas = []) => [topo(icone), ...linhas, base()].join("\n");
