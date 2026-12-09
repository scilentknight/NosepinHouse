import { formValidation } from "./formValidation.js";
import ValidationError from "./ValidationError.js";

export { formValidation, summarizeErrors, fieldLabel } from "./formValidation.js";
export { SCHEMAS, OTP_LENGTH } from "./commonSchemas.js";
export * from "./validationRules.js";
export * from "./phoneRules.js";
export { MESSAGES } from "./validationMessages.js";
export { ValidationError };

/** Server helper: validate or throw a ValidationError (→ structured 400 response). */
export function validateOrThrow(schemaOrName, input) {
  const result = formValidation(schemaOrName, input);
  if (!result.success) throw new ValidationError(result.errors);
  return result.data;
}
