// src/services/ai/harness/progresso.js
// Mensagem única que vai sendo editada enquanto a IA trabalha: etapas, o que
// ela está pensando (reasoning_content) e o que está escrevendo. No fim a mesma
// mensagem vira a resposta final, sem as etapas.
//
// O envio é adiado: resposta rápida sai como mensagem normal, sem edição nenhuma
// (editar é caro e o WhatsApp aplica rate-overlimit).

const LIMITE_ETAPAS = 4;
const LIMITE_RACIOCINIO = 500;
const LIMITE_TEXTO = 700;

const cauda = (texto, limite) => {
  const limpo = String(texto ?? "").replace(/[ \t]+/g, " ").trim();
  return limpo.length > limite ? `…${limpo.slice(-limite)}` : limpo;
};

const linha = (texto, limite) => {
  const limpo = String(texto ?? "").replace(/\s+/g, " ").trim();
  return limpo.length > limite ? `${limpo.slice(0, limite)}…` : limpo;
};

export class Progresso {
  #sock;
  #jid;
  #quoted;
  #logger;
  #atraso;
  #intervalo;
  #intervaloAtual;
  #maxEdicoes;
  #edicoes = 0;
  #key = null;
  #desejado = "";
  #renderizado = "";
  #ultimaEdicao = 0;
  #fila = Promise.resolve();
  #timer = null;
  #ticker = null;
  #inicio = 0;
  #etapas = [];
  #raciocinio = "";
  #texto = "";
  #ativo = false;
  #enviando = null;
  #textoInicial = "pensando…";

  constructor({ sock, jid, quoted, logger, atraso = 1200, intervalo = 2500, maxEdicoes = 12 } = {}) {
    this.#sock = sock;
    this.#jid = jid;
    this.#quoted = quoted;
    this.#logger = logger;
    this.#atraso = Math.max(0, Number(atraso) || 0);
    this.#intervalo = Math.max(1000, Number(intervalo) || 2500);
    this.#intervaloAtual = this.#intervalo;
    this.#maxEdicoes = Math.max(1, Number(maxEdicoes) || 12);
  }

  get mensagemId() {
    return this.#key?.id ?? null;
  }

  get ativo() {
    return this.#ativo;
  }

  get enviada() {
    return Boolean(this.#key);
  }

  /** Agenda o "pensando…": só aparece se a resposta demorar. */
  iniciar(texto = "pensando…") {
    if (!this.#sock || !this.#jid) return;

    this.#textoInicial = texto;
    this.#ativo = true;

    if (this.#atraso === 0) {
      void this.#enviarInicial();
      return;
    }

    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.#enviarInicial();
    }, this.#atraso);

    this.#timer.unref?.();
  }

  etapa(titulo, detalhe = "") {
    this.#etapas.push({ titulo: linha(titulo, 40), detalhe: linha(detalhe, 120) });
    if (this.#etapas.length > LIMITE_ETAPAS) this.#etapas.shift();

    this.#raciocinio = "";
    this.#texto = "";
    this.#agendar(true);
  }

  /** Acrescenta informação à última etapa (ex.: resultado da ferramenta). */
  anexar(detalhe) {
    const ultima = this.#etapas.at(-1);
    if (!ultima) return;

    ultima.detalhe = linha([ultima.detalhe, detalhe].filter(Boolean).join(" · "), 120);
    this.#agendar();
  }

  raciocinio(delta) {
    this.#raciocinio += delta;
    this.#agendar();
  }

  texto(delta) {
    this.#texto += delta;
    this.#agendar();
  }

  async finalizar(textoFinal) {
    await this.#parar();

    if (!this.#key) return await this.#enviarComoNova(textoFinal, { apagar: false });

    try {
      await this.#sock.sendMessage(this.#jid, { text: textoFinal, edit: this.#key });
      return { key: this.#key, editada: true };
    } catch (erro) {
      this.#logger?.warn("[harness] falha ao editar resposta final:", erro.message);
      return await this.#enviarComoNova(textoFinal);
    }
  }

  async desistir(motivo) {
    await this.#parar();

    const texto = `⚠️ ${linha(motivo, 200)}`;

    if (!this.#key) return await this.#enviarComoNova(texto, { apagar: false });

    try {
      await this.#sock.sendMessage(this.#jid, { text: texto, edit: this.#key });
      return { key: this.#key, editada: true };
    } catch (erro) {
      this.#logger?.warn("[harness] falha ao editar aviso de erro:", erro.message);
      return await this.#enviarComoNova(texto);
    }
  }

  async #enviarInicial() {
    if (this.#key) return null;
    if (this.#enviando) return this.#enviando;

    this.#enviando = (async () => {
      try {
        const enviada = await this.#sock.sendMessage(
          this.#jid,
          { text: `⏳ ${this.#textoInicial}` },
          this.#quoted ? { quoted: this.#quoted } : undefined
        );

        this.#key = enviada?.key ?? null;
        this.#desejado = `⏳ ${this.#textoInicial}`;
        this.#renderizado = this.#desejado;
        this.#ultimaEdicao = Date.now();
        this.#inicio = Date.now();

        if (this.#key) {
          this.#ticker = setInterval(() => this.#agendar(), this.#intervaloAtual);
          this.#ticker.unref?.();
        }
      } catch (erro) {
        this.#logger?.warn("[harness] progresso indisponível:", erro.message);
      }
    })();

    return this.#enviando;
  }

  /** Quando a edição é recusada (rate-overlimit), entrega como mensagem nova. */
  async #enviarComoNova(texto, { apagar = true } = {}) {
    try {
      const enviada = await this.#sock.sendMessage(
        this.#jid,
        { text: texto },
        this.#quoted ? { quoted: this.#quoted } : undefined
      );

      if (apagar && this.#key) {
        await this.#sock.sendMessage(this.#jid, { delete: this.#key }).catch(() => null);
      }

      return { key: enviada?.key ?? null, editada: false };
    } catch (erro) {
      this.#logger?.warn("[harness] falha ao entregar resposta:", erro.message);
      return null;
    }
  }

  /** WhatsApp limita edições: ao tomar rate-overlimit, espaça as próximas. */
  #espacar(erro) {
    const mensagem = String(erro?.message ?? "");

    if (!/rate-overlimit|rate over limit|429|too many/i.test(mensagem)) {
      this.#logger?.debug?.("[harness] edição falhou:", mensagem);
      return;
    }

    this.#intervaloAtual = Math.min(this.#intervaloAtual * 2, 15000);

    if (this.#ticker) {
      clearInterval(this.#ticker);
      this.#ticker = setInterval(() => this.#agendar(), this.#intervaloAtual);
      this.#ticker.unref?.();
    }

    this.#logger?.warn(
      `[harness] WhatsApp recusou edição (rate-overlimit); espaçando para ${this.#intervaloAtual}ms`
    );
  }

  async #parar() {
    this.#ativo = false;

    if (this.#ticker) {
      clearInterval(this.#ticker);
      this.#ticker = null;
    }

    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }

    if (this.#enviando) await this.#enviando.catch(() => null);

    await this.#fila.catch(() => {});
  }

  #montar() {
    const segundos = Math.max(0, Math.round((Date.now() - this.#inicio) / 1000));
    const blocos = [`⏳ *ValleyBot* · ${segundos}s`];

    if (this.#etapas.length) {
      blocos.push(
        this.#etapas
          .map((etapa) => `▸ ${etapa.titulo}${etapa.detalhe ? ` — ${etapa.detalhe}` : ""}`)
          .join("\n")
      );
    }

    const raciocinio = cauda(this.#raciocinio, LIMITE_RACIOCINIO);
    if (raciocinio.length >= 30) blocos.push(`🧠 ${raciocinio}`);

    const texto = cauda(this.#texto, LIMITE_TEXTO);
    if (texto) blocos.push(`✍️ ${texto}`);

    if (blocos.length === 1) blocos.push("…");

    return blocos.join("\n\n");
  }

  #agendar(forcar = false) {
    if (!this.#ativo) return;

    if (!this.#key) {
      // ainda não enviou: se já tem o que mostrar, antecipa o envio
      if (this.#etapas.length || this.#raciocinio.length >= 30 || this.#texto) {
        void this.#enviarInicial().then(() => {
          if (forcar) this.#agendar(true);
        });
      }

      return;
    }

    if (forcar) {
      if (this.#timer) {
        clearTimeout(this.#timer);
        this.#timer = null;
      }

      this.#enfileirar();
      return;
    }

    if (this.#timer) return;
    if (this.#edicoes >= this.#maxEdicoes) return;

    const restante = Math.max(0, this.#intervaloAtual - (Date.now() - this.#ultimaEdicao));

    if (restante === 0) {
      this.#enfileirar();
      return;
    }

    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#enfileirar();
    }, restante);

    this.#timer.unref?.();
  }

  #enfileirar() {
    if (!this.#ativo || !this.#key) return;
    if (this.#edicoes >= this.#maxEdicoes) return;

    const alvo = this.#montar();
    if (alvo === this.#desejado || alvo === this.#renderizado) return;

    this.#desejado = alvo;

    this.#fila = this.#fila
      .catch(() => {})
      .then(async () => {
        const texto = this.#desejado;
        if (!this.#key || texto === this.#renderizado) return;

        try {
          await this.#sock.sendMessage(this.#jid, { text: texto, edit: this.#key });
          this.#renderizado = texto;
          this.#edicoes += 1;
        } catch (erro) {
          this.#renderizado = texto;
          this.#espacar(erro);
        }

        this.#ultimaEdicao = Date.now();
      });
  }
}

export default Progresso;
