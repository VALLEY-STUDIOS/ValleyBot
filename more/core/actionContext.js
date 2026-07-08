// more/core/actionContext.js

import * as baileys from 'baileys-mod';
import { generateCodeBlockContent } from "../functions/iaact.js";

const wait = (ms) => {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  });
}

const translateStatusDefault = {
  "writing": "composing",
  "recording": "recording",
};

const verifyAndPrepare = ({
  sock, from, info, extra = {}
}) => {
  if (!sock || !from || !info) throw new Error("Você não informou os argumentos obrigatorios.");
  const additional = extra.actions ?? {}
  const DicionarioExtra = extra.statusDictionary ?? {}

  const translateStatus = {
    ...translateStatusDefault,
    ...DicionarioExtra
  }

  return {
    sock,
    from,
    info,
    extra,
    translateStatus,
    additional
  }
}


const CreateContext = (data) => {
  try {
    const {
      sock,
      from,
      info,
      extra,
      translateStatus,
      additional
    } = verifyAndPrepare(data)

    const createAction = (fn) => ({
      status: true,
      send: async () => {
        try {
          return (await fn(0) ?? true)
        } catch (e) {
          return false
        }
      },
      prepare: async () => {
        try {
          return (await fn(1) ?? true)
        } catch (e) {
          return false
        }
      } //inutel por enquanto. porem ja tenho uso planejado.!
    });

    const text = (texto) => createAction(async () => {
      await sock.sendMessage(from, {
        text: String(texto)
      }, {
        quoted: info
      });
    });

    const react = (reacao) => createAction(async () => {
      await sock.sendMessage(from, {
        react: {
          text: reacao,
          key: info.key
        }
      });
    });

    const audio = (audio, mimetype = "audio/mpeg", nMarcar = false) => createAction(async () => {
      await sock.sendMessage(from, {
        audio,
        mimetype
      }, nMarcar ? undefined : {
        quoted: info
      });
    });
    const document = (doc, fileName = "file", mimetype = "application/octet-stream", nMarcar = false) =>
  createAction(async () => {
    await sock.sendMessage(from, {
      document: doc,
      fileName,
      mimetype
    }, nMarcar ? undefined : {
      quoted: info
    });
  });

    const image = (image, caption) => createAction(async () => {
      await sock.sendMessage(from, {
        image,
        ...(caption && {
          caption
        })
      }, {
        quoted: info
      });
    });

    const video = (video, caption, mimetype = "video/mp4") => createAction(async () => {
      await sock.sendMessage(from, {
        video,
        ...(caption && {
          caption
        })
      }, {
        quoted: info
      });
    });

    const gif = (video, caption, mimetype = "video/mp4") => createAction(async () => {
      await sock.sendMessage(from, {
        video,
        ...(caption && {
          caption
        }),
        mimetype,
        gifPlayback: true
      }, {
        quoted: info
      });
    });

    const statusUpdate = (stat, ms = 1000) => createAction(async () => {
      const presence = translateStatus[stat] ?? "paused"
      await sock.sendPresenceUpdate(presence, from)
      await wait(ms)
    });

    const composition = (texto, ms) => createAction(async () => {
      await statusUpdate("writing", ms).send()
      if (texto) await text(texto).send()
    });

    const recording = (audioData,
      ms,
      mime) => createAction(async () => {
        await statusUpdate("recording", ms).send()
        if (audioData) await audio(audioData, mime).send()
      });

    const button = ({
      text,
      image,
      buttons: buttons1,
      header = {}
    }) => {
      if (!text) return {
        status: false
      }

      return createAction(async () => {
        const buttons = button.normalizeToArray(buttons1 ?? []).map(btn => {
          if (btn?.buttonParamsJson !== undefined) {
            return {
              ...btn,
              buttonParamsJson: button.normalizeToJsonString(btn.buttonParamsJson)
            }
          }
          return btn
        });

        const msg = {
          body: {
            text
          },
          footer: {
            text: header.footer ?? "DARCK'ZN BOT"
          },
          nativeFlowMessage: {
            buttons,
            messageParamsJson: button.normalizeToJsonString(header.params ?? "")
          }
        }

        let foto

        if (image) {
          const foto2 = await baileys.prepareWAMessageMedia(
            {
              image
            },
            {
              upload: sock.waUploadToServer
            }
          )
          foto = foto2?.imageMessage
        }

        msg.header = {
          title: header.title ?? "",
          subtitle: header.subtitle ?? "",
          hasMediaAttachment: !!foto,
          ...(foto && {
            imageMessage: foto
          })
        }

        await sock.relayMessage(
          from,
          {
            interactiveMessage: msg
          },
          header.additional ?? {}
        )
      })
    }

    button.normalizeToArray = function (input) {
      try {
        if (typeof input === "string") {
          return button.normalizeToArray(JSON.parse(input))
        }

        if (Array.isArray(input)) {
          return input
        }

        if (input && typeof input === "object") {
          return [input]
        }

        return []
      } catch {
        return []
      }
    }

    button.normalizeToJsonString = function(value) {
      if (typeof value === "object" && value !== null) {
        try {
          return JSON.stringify(value)
        } catch {
          return ""
        }
      }

      if (typeof value === "string") {
        try {
          const parsed = JSON.parse(value)
          return JSON.stringify(parsed)
        } catch {
          return ""
        }
      }

      return ""
    }


    async function reply(text) {
      return await text(text).send()
    }
 
    function codeblock(p1 = "", code, p2 = "", lang, invi = false ) {
      if (!code) return text(p1 + "\n" + p2);
      
      const codeMsg = generateCodeBlockContent(
        code,
        null,
        {
          title: p1,
          language: lang ?? "javascript",
          footer: p2
        }
      );
      
      return createAction(async () => {
        await sock.relayMessage(
          from,
          codeMsg.message,
          {
            quoted: info,
            messageId: invi ? info?.key?.id : codeMsg?.messageId
          }
        );
      })
      
    }

    const actions = {
      createAction,
      react,
      video,
      text,
      audio,
      image,
      gif,
      statusUpdate,
      composition,
      recording,
      button,
      wait,
      document,
      reply,
      codeblock,
      ...additional
    }

    return {
      status: true,
      ...actions
    }
  } catch (e) {
    return {
      status: false,
      error: e
    }
  }
}

export {
  CreateContext
}

export default CreateContext;