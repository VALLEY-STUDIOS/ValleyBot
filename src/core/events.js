// src/core/events.js
// Event bus interno com isolamento de erro: um listener quebrado nunca
// interrompe os demais nem o fluxo de mensagens.

export class EventBus {
  constructor(logger) {
    this.logger = logger;
    this.listeners = new Map();
  }

  on(event, handler, options = {}) {
    if (typeof handler !== "function") throw new TypeError("handler deve ser função");

    const entry = { handler, once: Boolean(options.once), priority: options.priority ?? 0 };
    const list = this.listeners.get(event) ?? [];
    list.push(entry);
    list.sort((a, b) => b.priority - a.priority);
    this.listeners.set(event, list);

    return () => this.off(event, handler);
  }

  once(event, handler, options = {}) {
    return this.on(event, handler, { ...options, once: true });
  }

  off(event, handler) {
    const list = this.listeners.get(event);
    if (!list) return false;

    const index = list.findIndex((entry) => entry.handler === handler);
    if (index === -1) return false;

    list.splice(index, 1);
    if (!list.length) this.listeners.delete(event);
    return true;
  }

  async emit(event, payload) {
    const list = [...(this.listeners.get(event) ?? [])];
    const results = [];

    for (const entry of list) {
      if (entry.once) this.off(event, entry.handler);

      try {
        results.push(await entry.handler(payload));
      } catch (error) {
        this.logger?.error(`[events] listener de "${event}" falhou:`, error);
      }
    }

    return results;
  }

  emitSync(event, payload) {
    const list = [...(this.listeners.get(event) ?? [])];

    for (const entry of list) {
      if (entry.once) this.off(event, entry.handler);

      try {
        entry.handler(payload);
      } catch (error) {
        this.logger?.error(`[events] listener sync de "${event}" falhou:`, error);
      }
    }
  }

  count(event) {
    return this.listeners.get(event)?.length ?? 0;
  }

  clear() {
    this.listeners.clear();
  }
}

export default EventBus;
