// src/services/ai/harness/store.js
// Persistência por escopo: estado.json (resumo, fatos, perfis) + historico.jsonl.
// Cada escopo tem sua própria fila de escrita, então dois grupos nunca
// compartilham arquivo nem cache.

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const ESTADO_PADRAO = {
  versao: 1,
  seq: 0,
  resumo: "",
  resumidoAte: 0,
  fatos: [],
  perfis: {},
  lembretes: [],
  compactacoes: 0,
  criadoEm: null,
  atualizadoEm: null
};

const MAX_LINHAS = 4000;

export class Store {
  constructor({ logger } = {}) {
    this.logger = logger;
    this.cache = new Map();
  }

  #fila(escopo) {
    const atual = this.cache.get(escopo.id) ?? { estado: null, fila: Promise.resolve() };
    this.cache.set(escopo.id, atual);
    return atual;
  }

  async estado(escopo) {
    const entrada = this.#fila(escopo);
    if (entrada.estado) return entrada.estado;

    try {
      const bruto = await fsp.readFile(escopo.estadoPath, "utf8");
      entrada.estado = { ...ESTADO_PADRAO, ...JSON.parse(bruto) };
    } catch {
      entrada.estado = { ...ESTADO_PADRAO, fatos: [], perfis: {}, criadoEm: Date.now() };
    }

    return entrada.estado;
  }

  async atualizar(escopo, mutacao) {
    const entrada = this.#fila(escopo);
    const estado = await this.estado(escopo);

    entrada.fila = entrada.fila.then(async () => {
      const resultado = await mutacao(estado);
      estado.atualizadoEm = Date.now();

      const temporario = `${escopo.estadoPath}.tmp`;
      await fsp.mkdir(path.dirname(escopo.estadoPath), { recursive: true });
      await fsp.writeFile(temporario, JSON.stringify(estado));
      await fsp.rename(temporario, escopo.estadoPath);

      return resultado;
    });

    return entrada.fila;
  }

  /** Grava uma mensagem no histórico e devolve a entrada com o seq atribuído. */
  async registrar(escopo, entrada) {
    const estado = await this.estado(escopo);
    const registro = { ...entrada, seq: estado.seq + 1, ts: entrada.ts ?? Date.now() };

    await this.atualizar(escopo, (atual) => {
      atual.seq = registro.seq;
      if (!atual.criadoEm) atual.criadoEm = registro.ts;
    });

    await fsp.appendFile(escopo.historicoPath, `${JSON.stringify(registro)}\n`).catch((erro) => {
      this.logger?.warn(`[harness] falha ao gravar histórico de ${escopo.id}:`, erro.message);
    });

    return registro;
  }

  async ler(escopo, { desde = 0, limite = 200 } = {}) {
    let bruto;

    try {
      bruto = await fsp.readFile(escopo.historicoPath, "utf8");
    } catch {
      return [];
    }

    const linhas = bruto.split("\n").filter(Boolean);
    const entradas = [];

    for (const linha of linhas.slice(-MAX_LINHAS)) {
      try {
        const entrada = JSON.parse(linha);
        if ((entrada.seq ?? 0) > desde) entradas.push(entrada);
      } catch {
        // linha corrompida: ignora
      }
    }

    return limite > 0 ? entradas.slice(-limite) : entradas;
  }

  async buscar(escopo, { texto, autor, limite = 20 } = {}) {
    const entradas = await this.ler(escopo, { limite: 0 });
    const termo = String(texto ?? "").toLowerCase().trim();
    const quem = String(autor ?? "").toLowerCase().trim();

    const achadas = entradas.filter((entrada) => {
      const combinaTexto = !termo || String(entrada.texto ?? "").toLowerCase().includes(termo);
      const combinaAutor =
        !quem ||
        String(entrada.autor?.nome ?? "").toLowerCase().includes(quem) ||
        String(entrada.autor?.numero ?? "").includes(quem) ||
        String(entrada.autor?.id ?? "").includes(quem);

      return combinaTexto && combinaAutor;
    });

    return achadas.slice(-limite);
  }

  /** Remove do arquivo as linhas já cobertas pelo resumo, mantendo uma cauda. */
  async contar(escopo) {
    const estado = await this.estado(escopo);
    return Number(estado.seq) || 0;
  }

  async desde(escopo) {
    const primeira = (await this.ler(escopo, { desde: 1, limite: 1 }))[0];
    return primeira ? new Date(primeira.ts).toISOString().slice(0, 16).replace("T", " ") : null;
  }

  async podar(escopo, ateSeq, { manter = 400 } = {}) {
    const entradas = await this.ler(escopo, { limite: 0 });
    if (entradas.length <= manter) return 0;

    // mantém sempre as últimas `manter` linhas, mesmo que já resumidas
    const cauda = entradas[Math.max(0, entradas.length - manter)]?.seq ?? 0;
    const corte = Math.max(ateSeq, cauda);
    const restantes = entradas.filter((entrada) => entrada.seq > corte);

    if (restantes.length === entradas.length) return 0;

    const conteudo = restantes.map((entrada) => JSON.stringify(entrada)).join("\n");
    await fsp.writeFile(escopo.historicoPath, conteudo ? `${conteudo}\n` : "");

    return entradas.length - restantes.length;
  }

  async limpar(escopo) {
    this.cache.delete(escopo.id);
    await fsp.rm(escopo.estadoPath, { force: true });
    await fsp.rm(escopo.historicoPath, { force: true });
  }

  descarregar() {
    this.cache.clear();
  }
}

export const estadoPadrao = () => ({ ...ESTADO_PADRAO, fatos: [], perfis: {}, lembretes: [] });

export default Store;
