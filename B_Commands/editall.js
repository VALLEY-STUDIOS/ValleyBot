import config from '#config' with { type: 'json' };
import Database from '#db';

const name = ["editall"];

const db = new Database("editall");

export default {
  name,
  prefix: config.prefix,
  description: "Ativa ou desativa o EditAll.",

  category: "utils",

  callback: async ({ ctx, act }) => {
    const { next } = act;
    if (!ctx.context.user.isDono) {
      return end()
    }
    
    if (ctx.question === "on") {
      db.set(ctx.context.from, true);

      ctx.actions
        .text("✅ EditAll ativado.")
        .send();

      return next();
    }

    if (ctx.question === "off") {
      db.set(ctx.context.from, false);

      ctx.actions
        .text("❌ EditAll desativado.")
        .send();

      return next();
    }

    if (ctx.question === "info") {
      const status = db.getWithFallset(
        ctx.context.from,
        false
      );

      ctx.actions
        .text(`Status: ${status ? "Ligado" : "Desligado"}`)
        .send();

      return next();
    }

    ctx.actions
      .text(
`📖 Comandos disponíveis:

${config.prefix[0]}${name[0]} on
${config.prefix[0]}${name[0]} off
${config.prefix[0]}${name[0]} info`
      )
      .send();

    return next();
  }
};