import config from '../../config.json' with { type: 'json' };


export default {
  name: [ "reiniciar", "reload", "restart", "reset" ],
  prefix: config.prefix,
  description: "Reiniciar o bot.",

  category: "dono",

  callback: async ({ ctx, act, cmd }) => {
    const { next, end, finish } = act;
    if (ctx.context.user.isDono) {
    await ctx.actions.text("Reiniciando").send()
    process.exit(0)
    return end()
    }
    await ctx.actions.text("Você não é meu dono.").send()
    return next();
  }
};