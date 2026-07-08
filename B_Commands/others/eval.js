import config from '../../config.json' with { type: 'json' };
import * as baileys from "baileys-mod";

export default {
  name: ["_"],
  prefix: ">",
  description: "Executa qualquer codigo..",

  category: "utils",

  callback: async ({ ctx, act, cmd }) => {
    const { next, end, finish } = act;
    if (!ctx.context.user.isDono) {
      await ctx.actions.text("Você não é meu dono.").send()
      return end()
    }
    const data = ctx.question
    eval(data);
    
    return next();
  }
};