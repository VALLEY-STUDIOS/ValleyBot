import config from '../../config.json' with { type: 'json' };

export default {
  name: ["gettype"],
  prefix: config.prefix,
  description: "Responde com o tipo da mensagem marcada.",

  category: "utils",

  callback: async ({ ctx, act, cmd }) => {
    const { next, end, finish } = act;
    ctx.actions.text(ctx.messages?.parsed?.extendedMessage?.type).send()
    
    return next();
  }
};