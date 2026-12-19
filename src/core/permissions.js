// src/core/permissions.js
// Níveis de permissão, cooldowns e rate limit por usuário/chat.

import { PermissionError, RateLimitError } from "./errors.js";

export const LEVELS = { user: 0, admin: 1, owner: 2 };

const ADMIN_VALUES = new Set([1, 2]);

export const isAdminValue = (value) => ADMIN_VALUES.has(value);

export class Cooldowns {
  constructor({ defaultSeconds = 2 } = {}) {
    this.defaultSeconds = defaultSeconds;
    this.buckets = new Map();
  }

  #key(scope, id) {
    return `${scope}:${id}`;
  }

  check(scope, id, seconds) {
    const ttl = (seconds ?? this.defaultSeconds) * 1000;
    if (ttl <= 0) return { allowed: true, remainingMs: 0 };

    const key = this.#key(scope, id);
    const now = Date.now();
    const last = this.buckets.get(key) ?? 0;
    const elapsed = now - last;

    if (elapsed < ttl) {
      return { allowed: false, remainingMs: ttl - elapsed };
    }

    this.buckets.set(key, now);
    return { allowed: true, remainingMs: 0 };
  }

  clear(scope, id) {
    if (id === undefined) {
      for (const key of [...this.buckets.keys()]) {
        if (key.startsWith(`${scope}:`)) this.buckets.delete(key);
      }
      return;
    }

    this.buckets.delete(this.#key(scope, id));
  }

  prune(maxAgeMs = 60 * 60 * 1000) {
    const now = Date.now();
    for (const [key, value] of this.buckets) {
      if (now - value > maxAgeMs) this.buckets.delete(key);
    }
  }
}

export class RateLimiter {
  constructor({ limit = 12, windowMs = 10_000 } = {}) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  hit(key) {
    const now = Date.now();
    const entry = this.hits.get(key);

    if (!entry || now - entry.start > this.windowMs) {
      this.hits.set(key, { start: now, count: 1 });
      return { allowed: true, remaining: this.limit - 1 };
    }

    entry.count += 1;

    if (entry.count > this.limit) {
      return { allowed: false, retryAfterMs: this.windowMs - (now - entry.start) };
    }

    return { allowed: true, remaining: this.limit - entry.count };
  }

  reset(key) {
    this.hits.delete(key);
  }

  prune() {
    const now = Date.now();
    for (const [key, entry] of this.hits) {
      if (now - entry.start > this.windowMs * 4) this.hits.delete(key);
    }
  }
}

export const levelOf = (ctx) => {
  if (ctx?.sender?.isOwner) return LEVELS.owner;
  if (ctx?.sender?.isAdmin) return LEVELS.admin;
  return LEVELS.user;
};

export const assertPermission = (ctx, required = "user") => {
  const needed = LEVELS[required] ?? LEVELS.user;
  const current = levelOf(ctx);

  if (current < needed) {
    if (needed === LEVELS.owner) throw new PermissionError("Você não é meu dono.");
    throw new PermissionError("Apenas administradores podem usar este comando.");
  }

  return true;
};

export const assertCooldown = (cooldowns, ctx, seconds) => {
  if (!seconds) return true;

  const result = cooldowns.check("command", `${ctx.sender.id}:${ctx.command}`, seconds);

  if (!result.allowed) {
    throw new RateLimitError(
      `Aguarde ${(result.remainingMs / 1000).toFixed(1)}s para usar ${ctx.command} novamente.`
    );
  }

  return true;
};
