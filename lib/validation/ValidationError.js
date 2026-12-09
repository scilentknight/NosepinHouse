import AppError from "../../core/errors/AppError.js";
import { MESSAGES } from "./validationMessages.js";

/**
 * Thrown by services when input fails validation. lib/api.js turns it into
 * { success: false, message, errors: { field: [messages] } } with HTTP 400.
 */
export default class ValidationError extends AppError {
  constructor(errors, message) {
    const entries = Object.entries(errors ?? {});
    const first = entries[0]?.[1]?.[0];
    const fallback =
      entries.length === 1 && first ? first : `${MESSAGES.summary}: ${entries.length} field(s) need attention.`;
    super(message ?? fallback, 400);
    this.name = "ValidationError";
    this.errors = errors ?? {};
  }

  /** Converts a ZodError (used by the admin entity schemas) into the same structured shape. */
  static fromZod(zodError) {
    const errors = {};
    for (const issue of zodError?.issues ?? []) {
      const key = issue.path?.length ? issue.path.join(".") : "_form";
      (errors[key] ??= []).push(issue.message);
    }
    return new ValidationError(errors);
  }

  /** Single-field error, e.g. ValidationError.field("email", "Already registered"). */
  static field(field, message) {
    return new ValidationError({ [field]: [message] });
  }
}
