// src/core/scheduler.js
// Agendador simples de tarefas periódicas com nome, para plugins e core.

export class Scheduler {
  constructor({ logger } = {}) {
    this.logger = logger;
    this.tasks = new Map();
  }

  every(name, intervalMs, fn, { runImmediately = false } = {}) {
    if (typeof fn !== "function") throw new TypeError("fn deve ser função");
    this.cancel(name);

    const execute = async () => {
      try {
        await fn();
      } catch (error) {
        this.logger?.error(`[scheduler] tarefa "${name}" falhou:`, error);
      }
    };

    const timer = setInterval(execute, intervalMs);
    timer.unref?.();
    this.tasks.set(name, { timer, intervalMs, fn, execute });

    if (runImmediately) execute();
    return () => this.cancel(name);
  }

  after(name, delayMs, fn) {
    const timer = setTimeout(async () => {
      this.tasks.delete(name);
      try {
        await fn();
      } catch (error) {
        this.logger?.error(`[scheduler] tarefa "${name}" falhou:`, error);
      }
    }, delayMs);
    timer.unref?.();
    this.tasks.set(name, { timer, delayMs, fn, timeout: true });

    return () => this.cancel(name);
  }

  cancel(name) {
    const task = this.tasks.get(name);
    if (!task) return false;

    if (task.timeout) clearTimeout(task.timer);
    else clearInterval(task.timer);

    this.tasks.delete(name);
    return true;
  }

  has(name) {
    return this.tasks.has(name);
  }

  list() {
    return [...this.tasks.entries()].map(([name, task]) => ({
      name,
      intervalMs: task.intervalMs ?? null,
      delayMs: task.delayMs ?? null
    }));
  }

  stopAll() {
    for (const name of [...this.tasks.keys()]) this.cancel(name);
  }
}

export default Scheduler;
