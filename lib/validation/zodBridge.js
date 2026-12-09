import { z } from "zod";
import { checkName, checkEmail, passwordViolations, normalizeName, normalizeEmail } from "./validationRules.js";

/**
 * Lets the zod-based admin entity schemas reuse the shared rule functions, so a policy
 * (e.g. the password rules) is defined once in validationRules.js and enforced everywhere.
 */
function fromRule(normalize, check) {
  return z
    .string()
    .transform((v) => normalize(v))
    .superRefine((value, ctx) => {
      const result = check(value);
      const list = Array.isArray(result) ? result : result ? [result] : [];
      for (const message of list) ctx.addIssue({ code: "custom", message });
    });
}

export const zName = () => fromRule(normalizeName, checkName);
export const zEmail = () => fromRule(normalizeEmail, checkEmail);
export const zPassword = () => fromRule((v) => v, passwordViolations);
