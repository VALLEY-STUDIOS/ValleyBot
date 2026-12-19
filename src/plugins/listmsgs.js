// src/plugins/listmsgs.js
// Liga/desliga o log detalhado das mensagens recebidas neste chat.

export default {
  name: "listmsgs",
  version: "2.0.0",
  description: "Loga as mensagens recebidas (tipo, autor e prévia do conteúdo).",
  priority: 60,
  state: {},

  commands: [
    {
      name: "listmsgs",
      category: "utils",
      description: "Ativa/desativa o log de mensagens deste chat.",
      usage: "listmsgs [on|off]",
      permission: "owner",

      async execute(ctx) {
        const store = ctx.services.plugins.get("listmsgs").api.store;
        const option = ctx.args[0];

        if (option === "on") {
          store.set(ctx.chat.id, true);
          return "🔎 Log de mensagens ativado.";
        }

        if (option === "off") {
          store.set(ctx.chat.id, false);
          return "🔎 Log de mensagens desativado.";
        }

        return `Status: ${store.get(ctx.chat.id, false) ? "Ligado" : "Desligado"}\nUso: ${ctx.prefix}listmsgs on|off`;
      }
    }
  ],

  hooks: {
    onMessage({ ctx }, api) {
      if (!ctx || !api.store.get(ctx.chat.id, false)) return;

      const preview = (ctx.text ?? "").slice(0, 120).replace(/\n/g, " ");

      api.logger.info(
        `[${ctx.chat.id}] ${ctx.sender.number ?? ctx.sender.id} | ${ctx.type} | ${preview}`
      );
    }
  }
};
