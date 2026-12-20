// src/core/messageParser.js
// Extrai texto/tipo de uma mensagem Baileys, inclusive dentro de wrappers
// (ephemeral, viewOnce, documentWithCaption) e mensagens citadas.

import * as baileys from "valley-baileys";

const WRAPPERS = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
  "editedMessage",
  "associatedChildMessage",
  "groupStatusMessageV2"
];

const textExtractors = [
  (m) => m?.conversation,
  (m) => m?.extendedTextMessage?.text,
  (m) => m?.imageMessage?.caption,
  (m) => m?.videoMessage?.caption,
  (m) => m?.documentMessage?.caption,
  (m) => m?.documentWithCaptionMessage?.message?.documentMessage?.caption,
  (m) => m?.audioMessage?.caption,
  (m) => m?.groupInviteMessage?.caption,
  (m) => m?.buttonsResponseMessage?.selectedButtonId,
  (m) => m?.buttonsResponseMessage?.selectedDisplayText,
  (m) => m?.listResponseMessage?.singleSelectReply?.selectedRowId,
  (m) => m?.listResponseMessage?.title,
  (m) => m?.templateButtonReplyMessage?.selectedId,
  (m) => m?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson,
  (m) => m?.body?.text,
  (m) => m?.text
];

const unwrap = (message, depth = 0) => {
  if (!message || typeof message !== "object" || depth > 5) return message;

  for (const wrapper of WRAPPERS) {
    const inner = message[wrapper]?.message;
    if (inner) return unwrap(inner, depth + 1);
  }

  return message;
};

const parseJsonId = (value) => {
  if (typeof value !== "string" || !value.startsWith("{")) return value;

  try {
    const parsed = JSON.parse(value);
    return parsed?.id ?? parsed?.selectedId ?? value;
  } catch {
    return value;
  }
};

export function extractText(message) {
  const inner = unwrap(message);

  for (const extractor of textExtractors) {
    const value = extractor(inner);
    if (value === undefined || value === null || value === "") continue;
    return parseJsonId(String(value));
  }

  return "";
}

export function getContentType(message) {
  try {
    return baileys.getContentType(message);
  } catch {
    return Object.keys(message ?? {})[0] ?? "unknown";
  }
}

export function parseMessage(info, { limit = 5 } = {}) {
  if (!info?.message || limit <= 0) {
    return { status: false, body: "", type: "unknown" };
  }

  const message = unwrap(info.message);
  const type = getContentType(message);
  const body = extractText(message);

  const quotedRaw =
    message?.extendedTextMessage?.contextInfo?.quotedMessage ??
    message?.[type]?.contextInfo?.quotedMessage ??
    message?.extendedTextMessage?.contextInfo?.quotedMessage;

  const extendedMessage = quotedRaw
    ? parseMessage({ message: quotedRaw }, { limit: limit - 1 })
    : undefined;

  return {
    status: true,
    body,
    type,
    message,
    extendedMessage,
    stanzaId:
      message?.extendedTextMessage?.contextInfo?.stanzaId ??
      message?.[type]?.contextInfo?.stanzaId ??
      null
  };
}

export default parseMessage;
