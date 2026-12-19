// src/core/errors.js

export class BotError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = new.target.name;
    this.code = options.code ?? "BOT_ERROR";
    this.safe = options.safe ?? false;
    this.meta = options.meta ?? {};
    if (options.cause) this.cause = options.cause;
  }
}

/** Erro causado pelo usuário: a mensagem pode ser mostrada no chat. */
export class UserError extends BotError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code ?? "USER_ERROR", safe: true });
  }
}

export class PermissionError extends UserError {
  constructor(message = "Você não tem permissão para usar este comando.", options = {}) {
    super(message, { ...options, code: "PERMISSION_DENIED" });
  }
}

export class ValidationError extends UserError {
  constructor(message, options = {}) {
    super(message, { ...options, code: "VALIDATION_ERROR" });
  }
}

export class RateLimitError extends UserError {
  constructor(message = "Calma aí! Aguarde alguns segundos e tente novamente.", options = {}) {
    super(message, { ...options, code: "RATE_LIMITED" });
  }
}

export class PluginError extends BotError {
  constructor(message, options = {}) {
    super(message, { ...options, code: "PLUGIN_ERROR" });
  }
}

export const isUserFacing = (error) => Boolean(error?.safe);

export const toMessage = (error) =>
  error instanceof Error ? error.message : String(error);
