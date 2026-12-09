import { SCHEMAS } from "./commonSchemas.js";
import { MESSAGES } from "./validationMessages.js";

function isEmpty(value) {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}

function resolveSchema(schemaOrName) {
  if (typeof schemaOrName === "string") {
    const schema = SCHEMAS[schemaOrName];
    if (!schema) throw new Error(`Unknown validation schema "${schemaOrName}"`);
    return schema;
  }
  return schemaOrName;
}

/**
 * Validates and normalizes form data against a named schema. Runs identically in the browser
 * and on the server.
 *
 *   const { success, data, errors } = formValidation("register", body);
 *
 * @param {string|object} schemaOrName key of SCHEMAS or a schema object
 * @param {object} input raw form values
 * @param {{ fields?: string[] }} [options] validate only these fields (live per-field validation)
 * @returns {{ success: boolean, data: object, errors: Record<string, string[]> }}
 */
export function formValidation(schemaOrName, input = {}, options = {}) {
  const schema = resolveSchema(schemaOrName);
  const source = input ?? {};
  const fields = Object.keys(schema);

  // Pass 1: normalize every field first so cross-field rules (confirm password, phone country)
  // see normalized siblings.
  const normalized = {};
  for (const key of fields) {
    const spec = schema[key];
    let value = source[key];
    if (isEmpty(value) && spec.default !== undefined) value = spec.default;
    if (!isEmpty(value) && spec.normalize) value = spec.normalize(value);
    normalized[key] = value;
  }

  // Pass 2: rules
  const errors = {};
  const targets = options.fields ? fields.filter((f) => options.fields.includes(f)) : fields;
  for (const key of targets) {
    const spec = schema[key];
    const value = normalized[key];
    const required = spec.required !== false;

    if (isEmpty(value)) {
      if (required) errors[key] = [MESSAGES.required(spec.label ?? key)];
      continue;
    }
    const messages = [];
    for (const rule of spec.rules ?? []) {
      const result = rule(value, normalized);
      if (Array.isArray(result)) messages.push(...result);
      else if (result) messages.push(result);
    }
    if (messages.length) errors[key] = messages;
  }

  const data = {};
  for (const key of fields) {
    if (schema[key].omit) continue;
    const value = normalized[key];
    data[key] = isEmpty(value) ? (schema[key].required === false ? null : value) : value;
  }

  return { success: Object.keys(errors).length === 0, data, errors };
}

/** Field label lookup for building a readable summary ("Phone: …"). */
export function fieldLabel(schemaOrName, field) {
  const schema = typeof schemaOrName === "string" ? SCHEMAS[schemaOrName] : schemaOrName;
  return schema?.[field]?.label ?? field;
}

/** Turns an errors map into ["Name: Please enter your full name.", …] for a validation summary. */
export function summarizeErrors(errors, schemaOrName) {
  return Object.entries(errors ?? {}).flatMap(([field, list]) =>
    (list ?? []).map((msg) => `${schemaOrName ? fieldLabel(schemaOrName, field) : field}: ${msg}`),
  );
}

export default formValidation;
