import config from '../../config.json' with { type: 'json' };

export default {
  name: ["mymsg"],
  prefix: config.prefix,
  description: "Responde com a mensagem completa.",

  category: "utils",

  callback: async ({ ctx, act, cmd }) => {
    const { next, end, finish } = act;
    ctx.actions.text(JSON.stringify(ctx.messages?.raw, null, 2)).send()
    
    return next();
  }
};