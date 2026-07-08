import config from '#config' with { type: 'json' };
import * as baileys from "baileys-mod";

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


export default {
  name: ["edit"],
  prefix: config.prefix,
  description: "Edita qualquer mensagem.",

  category: "utils",

  callback: async ({ ctx, act, cmd }) => {
    const { next, end, finish } = act;
    const jid = ctx.context.from
    if (!ctx.context.user.isDono) {
      return end()
    }
    const data = ctx?.question
    const sent = { key: { id: null } } 
    
    if (ctx.context.bot.id === ctx.context.user.id) { 
      sent.key.id = ctx.messages.raw.key.id
    } else {
      sent.key.id = (await ctx.context.sock.sendMessage(jid, {
        text: ""
      })).key.id;
    }
    
    const msgid = sent.key.id
    const editid = ctx?.messages?.raw?.message?. extendedTextMessage?.contextInfo?.stanzaId
    

    if (!data) {
      await ctx.actions.text("informe um conteúdo para que eu edite.").send()
      return end()
    }

    if (!msgid) {
      await ctx.actions.text("Não encontrado o id da sua mensagem.").send()
      return end()
    }

    if (!editid) {
      await ctx.actions.text("Marque uma mensagem para que eu extraia o id.").send()
      return end()
    }
    
    await ctx.context.sock.sendMessage(jid, {
      text: data,
      edit: { id: msgid }
    }, {
      messageId: editid
    });
    
    await ctx.context.sock.sendMessage(jid, {
      delete: { id: editid }
    });
    return next();
  }
};