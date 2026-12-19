// src/plugins/welcome.js
// Avisa entradas e saídas de participantes em grupos onde está ativo.

export default {
  name: "welcome",
  version: "2.0.0",
  description: "Mensagens de boas-vindas/despedida para participantes de grupos.",
  priority: 70,
  config: { enabled: true, text: "👋 Bem-vindo(a), @{user}!" },
  state: {},

  commands: [
    {
      name: "welcome",
      category: "utils",
      description: "Ativa/desativa as mensagens de boas-vindas neste grupo.",
      usage: "welcome [on|off]",
      permission: "admin",
      scope: "group",

      async execute(ctx) {
        if (!ctx.chat.isGroup) return "❌ Este comando só funciona em grupos.";

        const store = ctx.services.plugins.get("welcome").api.store;
        const option = ctx.args[0];

        if (option === "on") {
          store.set(ctx.chat.id, true);
          return "👋 Boas-vindas ativadas.";
        }

        if (option === "off") {
          store.set(ctx.chat.id, false);
          return "👋 Boas-vindas desativadas.";
        }

        return `Status: ${store.get(ctx.chat.id, false) ? "Ligado" : "Desligado"}\nUso: ${ctx.prefix}welcome on|off`;
      }
    }
  ],

  hooks: {
    async onGroupParticipants({ id, participants, action, sock }, api) {
      if (action !== "add" && action !== "remove") return;
      if (!api.store.get(id, false)) return;

      const mentions = participants.map((participant) => participant.id ?? participant);

      const text = mentions
        .map((mention) =>
          api.config.text
            .replace("{user}", `+${String(mention).split("@")[0]}`)
            .replace("{action}", action === "add" ? "entrou" : "saiu")
        )
        .join("\n");

      await sock
        .sendMessage(id, { text: action === "add" ? text : text.replace("👋", "🚪"), mentions })
        .catch((error) => api.logger.warn("[welcome] falha ao enviar:", error.message));
    }
  }
};
