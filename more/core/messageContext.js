// more/core/messageContext.js

import * as baileys from 'baileys-mod';
import fs from "fs";
import config from "../../config.json" with {
  type: "json"
}

const normalizeWAId = (id) => {
  return id?.replace(/:\d+@/, '@') || id
};

const groupMetadataCache = new Map()

const CACHE_TTL = 1000 * (config.groupMetaCacheTTL ?? 60)

export async function getGroupMetadata(sock, jid) {
  const cached = groupMetadataCache.get(jid)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data
  }

  const metadata = await sock.groupMetadata(jid)

  groupMetadataCache.set(jid, {
    data: metadata,
    expiresAt: Date.now() + CACHE_TTL
  })

  return metadata
}

export function clearGroupMetadata(jid) {
  groupMetadataCache.delete(jid)
}

export function clearAllGroupMetadata() {
  groupMetadataCache.clear()
}

export async function downloadMedia(message) {
  try {
    const type = await baileys.getContentType(message)

    const typeMap = {
      imageMessage: "image",
      videoMessage: "video",
      audioMessage: "audio",
      stickerMessage: "sticker",
      documentMessage: "document"
    }

    const downType = typeMap[type]
    const downMsg = message?.[type]
    if (!downMsg || !downType) {
      return {
        status: false,
        reason: "Impossível processar."
      }
    }
    if (downMsg?.viewOnce === true) downMsg.viewOnce = false
    const stream = await baileys.downloadContentFromMessage(downMsg, downType)

    let buffer = Buffer.from([])

    for await (const chunk of stream) {
      buffer = Buffer.concat([buffer, chunk])
    }
    return {
      status: true,
      buffer
    }

  } catch (e) {
    return {
      status: false,
      reason: "Erro ao processar: " + e
    }
  }
}

const createContact = ({
  id, name, lid, sock, ...extra
}) => ({
  "id": id ? normalizeWAId(id): undefined,
  "lid": lid ? normalizeWAId(lid): undefined,
  "name": name,
  get jid() {
    return this.id
  },
  set jid(value) {
    this.id = value
  },
  get number() {
    return this.jid?.split('@')[0]
  },
  get pictureUrl() {
    return sock.profilePictureUrl(this.jid, 'image').catch(() => null)
  },
  get isDono() {
    if (!config.dono || !this.number) return false;
    return Array.isArray(config.dono)
    ? config.dono.includes(this.number): config.dono === this.number;
  },
  ...extra
});

const extractInfo = async (infos) => {
  const {
    parsedMessage,
    actions,
    realMessage,
    realMessages,
    from,
    sock
  } = infos
  const info = realMessage

  if (!parsedMessage?.status) return {
    "__status__": false
  }
  const msgType = parsedMessage.type
  const isGroup = from.endsWith('@g.us')

  let group = {
    is: isGroup
  };

  if (isGroup) {
    const metadata = await getGroupMetadata(sock, from);
    const {
      subject,
      id,
      creation,
      addressingMode,
      subjectOwnerPn: subjectOwner,
      subjectOwner: subjectOwnerLid,
      subjectTime,
      ownerPn: owner,
      owner: ownerLid,
      descOwnerPn: descOwner,
      descOwner: descOwnerLid,
      restrict,
      announce,
      joinApprovalMode,
      memberAddMode,
      ephemeralDuration,
      size,
      desc: descContent,
      descId,
      participants
    } = metadata;
    const meta = {
      name: subject,
      id,
      jid: id,
      createdAt: creation,
      addressingMode,
      nameInfo: {
        name: subject,
        owner: createContact( {
          id: subjectOwner,
          lid: subjectOwnerLid,
          sock
        }),
        createdAt: subjectTime
      },
      ownerInfo: createContact( {
        id: owner,
        lid: ownerLid,
        sock
      }),
      descInfo: {
        text: descContent,
        id: descId,
        owner: createContact( {
          id: descOwner,
          lid: descOwnerLid,
          sock
        })
      },
      configInfo: {
        restrict,
        announce,
        joinApprovalMode,
        memberAddMode,
        ephemeralDuration
      },
      participantsSize: size,
      participants: participants.map(data => {
        return createContact( {
          id: data.phoneNumber,
          lid: data.id,
          sock,
          isAdmin: data.admin === null ? 0: data.admin === "admin" ? 1: data.admin === "superadmin" ? 2: -1
        })
      })
    }
    group = {
      is: true,
      metadata: meta,
      metadata2: metadata,
      members: meta.participants,
      get pictureUrl() {
        return sock.profilePictureUrl(this.metadata.id, 'image').catch(() => null)
      }
    };
  }

  const user = createContact( {
    id: info.key.participantAlt || (info.key.fromMe === true ? sock.user.id : from),
    lid: info.key.participant || from,
    name: info.pushName,
    sock,
    get isAdmin() {
      return group.members?.find(u => u.id === this.id)?.isAdmin ?? -1
    }
  });

  const bot = createContact( {
    id: sock.user.id,
    lid: sock.user.lid,
    name: sock.user.name,
    sock,
    get isAdmin() {
      return group.members?.find(u => u.id === this.id)?.isAdmin ?? -1
    }
  });

  return {
    "__status__": true,
    "body": parsedMessage?.body,
    "command": (parsedMessage?.body?.trim()?.split(" ")?.[0] ?? "").toLowerCase(),
    "question": parsedMessage?.body?.trim().split(/ +/).slice(1).join(' ') ?? "",
    "messages": {
      "raw": realMessage,
      "parsed": parsedMessage,
      "all": realMessages
    },
    "context": {
      from,
      sock,
      bot,
      user,
      group,
      isGroup
    },
    actions,
    messageType: msgType,
    downloadMedia,
    varContext: {
      sock,
      client: sock,
      from,
      jid: from,
      info: realMessage,
      infoP: parsedMessage,
      messages: realMessages,
      body: parsedMessage?.body
    },
    get getEvalVarContextGenerator() {
      return `var { ${Object.keys(this.varContext).join(', ')} } = ctx.varContext`
    }
  }
}

export {
  extractInfo
};

export default extractInfo;