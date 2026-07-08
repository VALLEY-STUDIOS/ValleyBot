import config from '#config' with { type: 'json' };

export default {
  name: ["get"],
  prefix: config.prefix,
  description: "Responde com a mensagem marcada.",

  category: "utils",

  callback: async ({ ctx, act, cmd }) => {
    const { next, end, finish } = act;
    ctx.actions.text(JSON.stringify(ctx.messages?.parsed?.extendedMessage?.message, null, 2)).send()
    
    return next();
  }
};