// src/core/context.js
// Constrói o contexto de uma mensagem em formato normalizado.
//
// ctx = {
//   raw, key, text, command, invokedAs, prefix, args, input, flags,
//   chat:   { id, jid, isGroup, isPrivate, isNewsletter, name, members, metadata },
//   sender: { id, jid, lid, name, number, isOwner, isAdmin, isBot, isSelf },
//   bot:    { id, jid, lid, name, number, isAdmin },
//   replyTo, actions, services, state,
//   reply(), react(), sendText(), sendImage(), downloadMedia(), deleteMessage()
// }
// Campos legados (context/messages/question/varContext) são mantidos como
// ponte para libs e comandos antigos.

import * as baileys from "valley-baileys";

import parseInput from "./args.js";
import parseMessage from "./messageParser.js";
import createActions from "./actions.js";
import { numberFromJid } from "./config.js";

const groupCache = new Map();

export const normalizeJid = (jid) => String(jid ?? "").replace(/:\d+@/, "@");

export async function getGroupMetadata(sock, jid, ttlSeconds = 60) {
  const cached = groupCache.get(jid);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const data = await sock.groupMetadata(jid);
  groupCache.set(jid, { data, expiresAt: Date.now() + ttlSeconds * 1000 });
  return data;
}

export const clearGroupCache = (jid) =>
  jid ? groupCache.delete(jid) : groupCache.clear();

const desembrulhar = (mensagem) => {
  let atual = mensagem;

  for (let nivel = 0; nivel < 4; nivel += 1) {
    const interno =
      atual?.documentWithCaptionMessage?.message ??
      atual?.viewOnceMessage?.message ??
      atual?.viewOnceMessageV2?.message ??
      atual?.ephemeralMessage?.message ??
      atual?.editedMessage?.message;

    if (!interno) break;

    atual = interno;
  }

  return atual;
};

export async function downloadMedia(raw) {
  try {
    const mensagem = desembrulhar(raw?.message);
    const type = baileys.getContentType(mensagem);
    const map = {
      imageMessage: "image",
      videoMessage: "video",
      audioMessage: "audio",
      stickerMessage: "sticker",
      documentMessage: "document"
    };

    const mediaType = map[type];
    const node = mensagem?.[type];

    if (!node || !mediaType) return { status: false, reason: "Mensagem sem mídia." };
    if (node.viewOnce) node.viewOnce = false;

    const stream = await baileys.downloadContentFromMessage(node, mediaType);
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);

    return { status: true, buffer: Buffer.concat(chunks), mimetype: node.mimetype };
  } catch (error) {
    return { status: false, reason: error.message };
  }
}

const participantMatches = (participant, ids) =>
  [participant?.id, participant?.lid, participant?.phoneNumber, participant?.jid]
    .filter(Boolean)
    .some((value) => ids.includes(normalizeJid(value)));

const adminLevel = (value) => (value === "superadmin" ? 2 : value === "admin" ? 1 : 0);

const buildGroup = async ({ sock, jid, config, logger }) => {
  try {
    const metadata = await getGroupMetadata(sock, jid, config.groupMetaCacheTTL ?? 60);
    const members = (metadata.participants ?? []).map((participant) => ({
      id: normalizeJid(participant.phoneNumber ?? participant.id),
      jid: normalizeJid(participant.phoneNumber ?? participant.id),
      lid: normalizeJid(participant.id),
      nome: participant.name ?? participant.notify ?? null,
      isAdmin: adminLevel(participant.admin),
      admin: participant.admin
    }));

    return {
      is: true,
      isGroup: true,
      id: metadata.id,
      jid: metadata.id,
      name: metadata.subject,
      metadata,
      metadata2: metadata,
      members,
      owner: normalizeJid(metadata.ownerPn ?? metadata.owner),
      createdAt: metadata.creation,
      size: metadata.size ?? members.length,
      get pictureUrl() {
        return sock.profilePictureUrl(metadata.id, "image").catch(() => null);
      }
    };
  } catch (error) {
    logger?.warn(`[context] falha ao buscar metadata do grupo ${jid}:`, error.message);
    return { is: true, isGroup: true, id: jid, jid, name: null, members: [], metadata: null };
  }
};

export async function buildContext({
  raw,
  all = [],
  sock,
  config,
  logger,
  services = {},
  state = null,
  prefixes = []
} = {}) {
  const key = raw?.key ?? {};
  const chatJid = normalizeJid(key.remoteJidAlt ?? key.remoteJid ?? "");
  const isGroup = chatJid.endsWith("@g.us");
  const isNewsletter = chatJid.endsWith("@newsletter");

  const parsed = parseMessage(raw);
  const text = parsed.body ?? "";

  const allPrefixes = [...new Set([...(config.allPrefixes ?? config.prefix), ...prefixes])];

  const input = parseInput({
    text,
    prefix: allPrefixes,
    prefixes: config.prefixAlt ?? []
  });

  const group = isGroup
    ? await buildGroup({ sock, jid: chatJid, config, logger })
    : { is: false, isGroup: false, members: [], metadata: null };

  const senderId = normalizeJid(
    key.participantAlt ?? key.participant ?? (key.fromMe ? sock?.user?.id : chatJid)
  );
  const senderLid = normalizeJid(key.participant ?? key.remoteJid);
  const senderNumber = numberFromJid(senderId);

  const isSelf = Boolean(key.fromMe) || senderId === normalizeJid(sock?.user?.id);

  const senderAdmin = isGroup
    ? adminLevel(
        group.metadata?.participants?.find((participant) =>
          participantMatches(participant, [senderId, senderLid])
        )?.admin
      )
    : 0;

  const sender = {
    id: senderId,
    jid: senderId,
    lid: senderLid,
    name: raw?.pushName ?? null,
    number: senderNumber,
    isOwner: config.isOwner?.(senderNumber) ?? false,
    isAdmin: senderAdmin,
    admin: senderAdmin,
    isBot: isSelf,
    isSelf,
    get pictureUrl() {
      return sock?.profilePictureUrl?.(senderId, "image")?.catch(() => null) ?? null;
    }
  };

  const botId = normalizeJid(sock?.user?.id ?? "");
  const bot = {
    id: botId,
    jid: botId,
    lid: normalizeJid(sock?.user?.lid ?? ""),
    name: sock?.user?.name ?? config.botName ?? "Bot",
    number: numberFromJid(botId),
    isAdmin: isGroup
      ? adminLevel(
          group.metadata?.participants?.find((participant) =>
            participantMatches(participant, [botId])
          )?.admin
        )
      : 0
  };

  const quotedInfo = parsed.message?.extendedTextMessage?.contextInfo
    ?? parsed.message?.[parsed.type]?.contextInfo
    ?? null;

  const replyTo = quotedInfo?.quotedMessage
    ? {
        key: {
          remoteJid: chatJid,
          fromMe: Boolean(quotedInfo.participant === normalizeJid(sock?.user?.id)),
          id: quotedInfo.stanzaId,
          participant: normalizeJid(quotedInfo.participant)
        },
        id: quotedInfo.stanzaId,
        participant: normalizeJid(quotedInfo.participant),
        message: quotedInfo.quotedMessage,
        text: parseMessage({ message: quotedInfo.quotedMessage }).body ?? "",
        type: baileys.getContentType(quotedInfo.quotedMessage)
      }
    : null;

  const actions = createActions({ sock, from: chatJid, info: raw, logger });

  const ctx = {
    id: key.id,
    key,
    raw,
    all,
    text,
    command: input.command,
    invokedAs: input.invokedAs,
    prefix: input.prefix,
    args: input.args,
    input: input.input,
    flags: input.flags,
    parsed,

    chat: {
      id: chatJid,
      jid: chatJid,
      isGroup,
      isPrivate: !isGroup && !isNewsletter,
      isNewsletter,
      name: group.name ?? null,
      members: group.members ?? [],
      metadata: group.metadata ?? null,
      get pictureUrl() {
        return sock?.profilePictureUrl?.(chatJid, "image")?.catch(() => null) ?? null;
      }
    },

    sender,
    bot,
    replyTo,
    actions,
    services,
    state,
    sock,

    // ── helpers ──────────────────────────────────────────────
    reply: (value, options) =>
      options ? sock.sendMessage(chatJid, { text: String(value), ...options }, { quoted: raw }) : actions.text(value).send(),
    react: (emoji) => actions.react(emoji).send(),
    sendText: (value) => actions.text(value).send(),
    sendImage: (data, caption) => actions.image(data, caption).send(),
    sendVideo: (data, caption) => actions.video(data, caption).send(),
    sendAudio: (data, mimetype) => actions.audio(data, mimetype).send(),
    sendDocument: (data, fileName, mimetype) =>
      actions.document(data, fileName, mimetype).send(),
    deleteMessage: (target) =>
      sock.sendMessage(chatJid, { delete: target?.key ?? target ?? key }),
    downloadMedia: (target) => downloadMedia(target ?? raw),
    getGroupMetadata: () => getGroupMetadata(sock, chatJid, config.groupMetaCacheTTL ?? 60),

  };

  return ctx;
}

export default buildContext;
