// src/services/admin/alvos.js
// Resolve quem é o alvo de um comando de administração.

import { normalizeJid } from "../../core/context.js";

const infoDaMensagem = (ctx) => {
  const mensagem = ctx.raw?.message ?? {};
  const tipo = Object.keys(mensagem)[0] ?? "";

  return mensagem.extendedTextMessage?.contextInfo ?? mensagem[tipo]?.contextInfo ?? null;
};

/** JIDs marcados na mensagem + autor da mensagem citada. */
export const alvos = (ctx) => {
  const lista = (infoDaMensagem(ctx)?.mentionedJid ?? []).map(normalizeJid);

  if (ctx.replyTo?.participant) lista.push(normalizeJid(ctx.replyTo.participant));

  for (const arg of ctx.args) {
    const digitos = String(arg).replace(/\D/g, "");
    if (digitos.length >= 10 && digitos.length <= 15) lista.push(`${digitos}@s.whatsapp.net`);
  }

  return [...new Set(lista)].filter(Boolean);
};

/** Membro do grupo a partir do JID. */
export const membro = (ctx, jid) =>
  (ctx.chat.members ?? []).find(
    (item) => item.jid === jid || item.lid === jid || item.id === jid || item.lid === normalizeJid(jid)
  ) ?? null;

/** Número legível do JID. */
export const numero = (jid) => String(jid ?? "").split("@")[0].split(":")[0];

/** Lista de membros do grupo no formato do contexto. */
export const participantes = (ctx) => ctx.chat.members ?? [];

/** ID que o WhatsApp espera nas chamadas de grupo (LID quando houver). */
export const jidDe = (ctx, jid) => membro(ctx, jid)?.lid ?? jid;

/** Separa quem pode e quem não pode ser mexido. */
export const separar = (ctx, jids) => {
  const protegidos = [];
  const livres = [];

  for (const jid of jids) {
    if (jid === ctx.bot.id || jid === ctx.bot.lid || jid === ctx.sender.jid || jid === ctx.sender.lid) {
      protegidos.push({ jid, motivo: "eu ou você" });
      continue;
    }

    const dado = membro(ctx, jid);

    if (dado?.isAdmin) protegidos.push({ jid, motivo: "admin do grupo" });
    else livres.push(jid);
  }

  return { livres, protegidos };
};

/** Traduz o status devolvido pelo WhatsApp. */
export const status = (valor) => {
  const codigo = typeof valor === "object" ? valor?.status : valor;
  const mapa = { 200: "ok", 403: "sem permissão", 404: "não está no grupo", 408: "saiu agora", 409: "já saiu" };

  return mapa[Number(codigo)] ?? `status ${codigo}`;
};
