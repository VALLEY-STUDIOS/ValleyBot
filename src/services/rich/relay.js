// src/lib/rich/relay.js
// Utilitários compartilhados pelos comandos de mensagens rich.

import { UserError } from "../../core/errors.js";

export const quotedBody = (ctx) => ctx.replyTo?.text ?? ctx.input ?? "";

export const lines = (text) =>
  String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export async function relayRich(ctx, built, extra = {}) {
  if (!built?.message) throw new UserError("Não foi possível montar a mensagem rich.");

  const sock = ctx.services.bot.sock;
  const options = { ...extra, ...(built.messageId ? { messageId: built.messageId } : {}) };

  await sock.relayMessage(ctx.chat.id, built.message, options);
  return built;
}

export async function sendCaption(ctx, built, caption, quotedText) {
  if (!caption) return;

  const sock = ctx.services.bot.sock;
  const botJid = sock.user?.id ?? ctx.chat.id;

  await sock.sendMessage(ctx.chat.id, {
    text: caption,
    contextInfo: {
      stanzaId: built.messageId,
      participant: botJid,
      remoteJid: ctx.chat.id,
      quotedMessage: { extendedTextMessage: { text: quotedText } }
    }
  });
}

export default relayRich;
