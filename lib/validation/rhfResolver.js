import { formValidation } from "./formValidation.js";

/**
 * react-hook-form resolver backed by formValidation(), so client forms use exactly the
 * schemas the API enforces:  useForm({ resolver: formValidationResolver("address") })
 */
export function formValidationResolver(schemaName) {
  return async (values) => {
    const { success, data, errors } = formValidation(schemaName, values);
    if (success) return { values: data, errors: {} };
    const rhfErrors = {};
    for (const [field, messages] of Object.entries(errors)) {
      rhfErrors[field] = { type: "validation", message: messages.join(" ") };
    }
    return { values: {}, errors: rhfErrors };
  };
}
