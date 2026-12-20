// plugins/anti-ban.js
// Se alguém da lista de banidos voltar pro grupo, o bot tira de novo.

import { normalizeJid } from "../src/core/context.js";
import { Banidos } from "../src/services/admin/banidos.js";

import { dataPath } from "../src/core/paths.js";

export default {
  name: "anti-ban",
  version: "1.0.0",
  description: "Expulsa de volta quem está na lista de banidos.",
  priority: 40,

  hooks: {
    async onParticipants({ id, participants, action } = {}, api) {
      if (!String(id ?? "").endsWith("@g.us")) return;
      if (action !== "add") return;

      const banidos = new Banidos({ arquivo: dataPath("admin", "banidos.json"), logger: api.logger });
      const voltaram = (participants ?? [])
        .map((item) => normalizeJid(item?.id ?? item))
        .filter((jid) => banidos.tem(jid));

      if (!voltaram.length) return;

      await api.sock.groupParticipantsUpdate(id, voltaram, "remove");
      api.logger?.info(`[anti-ban] ${voltaram.length} banido(s) removido(s) de ${id}`);
    }
  }
};
