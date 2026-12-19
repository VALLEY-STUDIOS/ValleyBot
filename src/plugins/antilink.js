// src/plugins/antilink.js
// Remove links enviados por membros comuns em grupos onde está ativo.

const LINK_PATTERN = /(https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/)/i;

export default {
  name: "antilink",
  version: "2.0.0",
  description: "Apaga links de membros comuns em grupos.",
  priority: 20,
  state: {},

  commands: [
    {
      name: "antilink",
      category: "utils",
      description: "Ativa/desativa o antilink neste grupo.",
      usage: "antilink [on|off]",
      permission: "admin",
      scope: "group",

      async execute(ctx) {
        if (!ctx.chat.isGroup) return "❌ Este comando só funciona em grupos.";

        const store = ctx.services.plugins.get("antilink").api.store;
        const option = ctx.args[0];

        if (option === "on") {
          store.set(ctx.chat.id, true);
          return "🛡️ Antilink ativado neste grupo.";
        }

        if (option === "off") {
          store.set(ctx.chat.id, false);
          return "🛡️ Antilink desativado neste grupo.";
        }

        return `Status: ${store.get(ctx.chat.id, false) ? "Ligado" : "Desligado"}\nUso: ${ctx.prefix}antilink on|off`;
      }
    }
  ],

  hooks: {
    async onMessage({ ctx }, api) {
      if (!ctx?.chat.isGroup || ctx.sender.isSelf) return;
      if (!api.store.get(ctx.chat.id, false)) return;
      if (ctx.sender.isAdmin || ctx.sender.isOwner) return;
      if (!LINK_PATTERN.test(ctx.text ?? "")) return;

      await ctx.deleteMessage().catch(() => {});
      await api.sock
        .sendMessage(ctx.chat.id, {
          text: `🔗 @${ctx.sender.number ?? ctx.sender.id}, links não são permitidos aqui.`,
          mentions: [ctx.sender.id]
        })
        .catch(() => {});
    }
  }
};
