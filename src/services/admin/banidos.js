// src/services/admin/banidos.js
// Lista de banidos, guardada em data/admin/banidos.json.

import fs from "node:fs";
import path from "node:path";

import { dataPath } from "../../core/paths.js";

export class Banidos {
  constructor({ arquivo, logger } = {}) {
    this.arquivo = arquivo;
    this.logger = logger;
    this.itens = this.#ler();
  }

  #ler() {
    try {
      const dados = JSON.parse(fs.readFileSync(this.arquivo, "utf8"));
      return Array.isArray(dados) ? dados : [];
    } catch {
      return [];
    }
  }

  #salvar() {
    try {
      fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
      fs.writeFileSync(this.arquivo, `${JSON.stringify(this.itens, null, 2)}\n`);
    } catch (error) {
      this.logger?.warn("[banidos] falha ao salvar:", error.message);
    }
  }

  lista() {
    return [...this.itens];
  }

  tem(jid) {
    return this.itens.some((item) => item.jid === jid);
  }

  adicionar({ jid, nome = null, por = null, motivo = null }) {
    if (!jid || this.tem(jid)) return false;

    this.itens.push({ jid, nome, por, motivo, quando: new Date().toISOString() });
    this.#salvar();
    return true;
  }

  remover(jid) {
    const antes = this.itens.length;
    this.itens = this.itens.filter((item) => item.jid !== jid);

    if (this.itens.length !== antes) this.#salvar();

    return this.itens.length !== antes;
  }
}

export const banidosDe = (ctx) =>
  new Banidos({
    arquivo: dataPath("admin", "banidos.json"),
    logger: ctx.services.logger
  });
