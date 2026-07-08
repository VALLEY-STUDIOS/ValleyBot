import config from '../../config.json'
with { type: 'json' };

export default {

  name: ["relay"],

  prefix: config.prefix,

  description:
    "Responde com a mensagem marcada.",

  category: "utils",

  callback: async ({
    ctx,
    act,
    cmd
  }) => {

    const {
      next,
      end
    } = act;

    if (
      !ctx.context.user.isDono
    ) {

      await ctx.actions
        .text(
          "Você não é meu dono."
        )
        .send();

      return end();
    }

    try {

      const raw =
        ctx.messages?.parsed
          ?.extendedMessage?.body
        ??
        ctx.question
        ??
        "{}";

  

      await ctx.context.sock
        .relayMessage(
          ctx.context.from,
          JSON.parse(raw),
          {}
        );

    } catch (err) {

      console.log(err);

      await ctx.actions
        .text(
          "JSON inválido."
        )
        .send();
    }

    return next();
  }
};