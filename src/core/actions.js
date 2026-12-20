// src/core/actions.js
// Fábrica de ações de resposta: texto, mídia, reação, presença e botões.
// Cada ação expõe `.send()` para poder ser encadeada e reutilizada.

import * as baileys from "valley-baileys";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const STATUS_MAP = {
  writing: "composing",
  recording: "recording",
  paused: "paused"
};

const createAction = (fn) => ({
  status: true,
  send: async (...args) => {
    try {
      return (await fn(...args)) ?? true;
    } catch {
      return false;
    }
  },
  prepare: async () => false
});

const normalizeButtons = (buttons = []) =>
  (Array.isArray(buttons) ? buttons : [buttons]).map((button) => ({
    ...button,
    buttonParamsJson:
      typeof button?.buttonParamsJson === "string"
        ? button.buttonParamsJson
        : JSON.stringify(button?.buttonParamsJson ?? {})
  }));

/** Monta um interactiveMessage/nativeFlow pronto para `relayMessage`. */
export const buildInteractive = ({ text, buttons = [], header = {}, imageMessage } = {}) => ({
  body: { text },
  footer: { text: header.footer ?? "" },
  header: {
    title: header.title ?? "",
    subtitle: header.subtitle ?? "",
    hasMediaAttachment: Boolean(imageMessage),
    ...(imageMessage ? { imageMessage } : {})
  },
  nativeFlowMessage: { buttons: normalizeButtons(buttons) }
});

// Sem esses nós o WhatsApp recebe o interativo e não mostra nada.
export const NODES_NATIVO = [
  {
    tag: "biz",
    attrs: {},
    content: [
      {
        tag: "interactive",
        attrs: { type: "native_flow", v: "1" },
        content: [{ tag: "native_flow", attrs: { v: "1", name: "mixed" } }]
      }
    ]
  }
];

export const CANAL = {
  newsletterJid: "120363411678959149@newsletter",
  newsletterName: "ValleyBot",
  serverMessageId: -1
};

export const contextoCanal = () => ({
  forwardingScore: 1,
  isForwarded: true,
  forwardedNewsletterMessageInfo: CANAL
});

/** Envia mensagem interativa com os nós que o WhatsApp exige. */
export const relayInterativo = async (sock, jid, { text, buttons = [], header = {}, imageMessage, imagem } = {}) => {
  let media = imageMessage;

  if (!media && imagem) {
    const pronto = await baileys.prepareWAMessageMedia({ image: imagem }, { upload: sock.waUploadToServer });
    media = pronto?.imageMessage;
  }

  return sock.relayMessage(
    jid,
    {
      interactiveMessage: {
        ...buildInteractive({ text, buttons, header, imageMessage: media }),
        contextInfo: contextoCanal()
      }
    },
    { additionalNodes: NODES_NATIVO }
  );
};

export function createActions({ sock, from, info, logger } = {}) {
  if (!sock || !from) throw new Error("createActions: sock e from são obrigatórios");

  const quoted = info ? { quoted: info } : undefined;

  const text = (value) =>
    createAction(async () => {
      const key = await sock.sendMessage(from, { text: String(value) }, quoted);
      return key;
    });

  const react = (emoji) =>
    createAction(async () => {
      await sock.sendMessage(from, {
        react: { text: emoji, key: info?.key ?? undefined }
      });
    });

  const image = (data, caption) =>
    createAction(async () => {
      await sock.sendMessage(from, { image: data, ...(caption ? { caption } : {}) }, quoted);
    });

  const video = (data, caption) =>
    createAction(async () => {
      await sock.sendMessage(from, { video: data, ...(caption ? { caption } : {}) }, quoted);
    });

  const gif = (data, caption) =>
    createAction(async () => {
      await sock.sendMessage(
        from,
        { video: data, ...(caption ? { caption } : {}), gifPlayback: true },
        quoted
      );
    });

  const audio = (data, mimetype = "audio/mpeg", noQuote = false) =>
    createAction(async () => {
      await sock.sendMessage(from, { audio: data, mimetype }, noQuote ? undefined : quoted);
    });

  const document = (data, fileName = "file", mimetype = "application/octet-stream", noQuote = false) =>
    createAction(async () => {
      await sock.sendMessage(
        from,
        { document: data, fileName, mimetype },
        noQuote ? undefined : quoted
      );
    });

  const statusUpdate = (status, ms = 800) =>
    createAction(async () => {
      await sock.sendPresenceUpdate(STATUS_MAP[status] ?? "paused", from);
      await wait(ms);
    });

  const composition = (value, ms) =>
    createAction(async () => {
      await sock.sendPresenceUpdate("composing", from);
      if (ms) await wait(ms);
      if (value) await text(value).send();
    });

  const recording = (value, ms, mimetype) =>
    createAction(async () => {
      await sock.sendPresenceUpdate("recording", from);
      if (ms) await wait(ms);
      if (value) await audio(value, mimetype).send();
    });

  const button = ({ text: body, image: imageData, buttons = [], header = {} } = {}) => {
    if (!body) return { status: false };

    return createAction(async () => {
      let imageMessage;

      if (imageData) {
        try {
          const prepared = await baileys.prepareWAMessageMedia(
            { image: imageData },
            { upload: sock.waUploadToServer }
          );
          imageMessage = prepared?.imageMessage;
        } catch (error) {
          logger?.warn("[actions] falha ao preparar imagem do botão:", error.message);
        }
      }

      const interactive = buildInteractive({ text: body, buttons, header, imageMessage });

      await sock.relayMessage(from, { interactiveMessage: interactive }, {
        messageId: header.messageId
      });
    });
  };

  const codeblock = (title = "", code, footer = "", language = "javascript") => {
    if (!code) return text(`${title}\n${footer}`);

    return createAction(async () => {
      const { generateCodeBlockContent } = await import("../services/rich/builders.js");
      const built = generateCodeBlockContent(code, info ?? null, { title, language, footer });

      await sock.relayMessage(from, built.message, {
        quoted: info,
        messageId: built.messageId
      });
    });
  };

  return {
    createAction,
    text,
    react,
    image,
    video,
    gif,
    audio,
    document,
    statusUpdate,
    composition,
    recording,
    button,
    codeblock,
    wait,
    reply: (value) => text(value).send()
  };
}

export default createActions;
