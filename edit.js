export async function editMessage(ctx = {}, text, callback) {
  const {
    jid,
    replyId,
    sock,
    baseId,
    baseText = ""
  } = ctx;

  if (!jid) {
    throw new Error("JID not found.");
  }

  if (!replyId) {
    throw new Error("Reply message ID not found.");
  }

  if (!sock) {
    throw new Error("Sock not found.");
  }

  let msgId = baseId;

  if (!msgId) {
    const {
      key
    } = await sock.sendMessage(jid, {
        text: baseText
      });

    msgId = key?.id;
  }

  if (!msgId) {
    throw new Error("Message ID not found.");
  }

  await sock.sendMessage(jid,
    {
      text,
      edit: {
        id: msgId
      }
    },
    {
      messageId: replyId
    }
  );

  const nextCtx = {
    jid,
    replyId,
    sock,
    baseId: msgId,
    baseText: text
  };

  await callback?.(nextCtx);

  return {
    success: true,
    ctx: nextCtx
  };
}