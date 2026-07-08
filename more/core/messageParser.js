// more/core/messageParser.js

import * as baileys from 'baileys-mod';
import fs from "fs"

const extractors = [
  m => m?.conversation,
  m => m?.imageMessage?.caption,
  m => m?.videoMessage?.caption,
  m => m?.documentMessage?.caption,
  m => m?.groupInviteMessage?.caption,
  m => m?.buttonsResponseMessage?.selectedButtonId,
  m => m?.listResponseMessage?.singleSelectReply?.selectedRowId,
  m => m?.templateButtonReplyMessage?.selectedId,
  m => {
    const json = m?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson
    if (!json) return null
    try {
      return JSON.parse(json)?.id
    } catch {
      return null
    }
  },
  m => m?.body?.text,
  m => m?.text
]

const messageParser = (info, limit = 10) => {
  const data = JSON.stringify(info, null, 2);

fs.appendFileSync("./more/logs/logs.json", data + "\n");
  const correctedLimit = limit - 1
  if (!info?.message || limit <= 0) return {
    status: false
  };
  

  const type = baileys.getContentType(info?.message);
  let message = info.message?.[type]?.message ?? info.message
  if (!message) return {
    status: false
  };
  let TEXTO = "";
  
  const textFromMessage = extractors.map(fn => fn(message)).find(Boolean)
  const textFromExtended = extractors.map(fn => fn(message?.extendedTextMessage)).find(Boolean)

  TEXTO = textFromMessage ?? textFromExtended ?? info?.text ?? ""

  let extended = message?.extendedTextMessage?.contextInfo?.quotedMessage;
  let extendedMessage = extended ? messageParser( {
    "message": extended
  }, correctedLimit): undefined;
  return {
    body: TEXTO,
    type,
    message,
    extendedMessage,
    status: true
  };
}

export {
  messageParser
}

export default messageParser;