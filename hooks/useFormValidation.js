"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { formValidation } from "@/lib/validation/formValidation";

/**
 * Form state + validation bound to a shared schema (lib/validation/commonSchemas.js).
 *  - Fields validate on blur, then live once touched.
 *  - submit() validates everything, calls `onValid(normalizedData)`, and maps a structured
 *    API error ({ errors: { field: [...] } }) back onto the fields.
 */
export function useFormValidation(schemaName, initialValues = {}) {
  const [values, setValuesState] = useState(initialValues);
  const valuesRef = useRef(initialValues);
  const setValues = useCallback((next) => {
    const resolved = typeof next === "function" ? next(valuesRef.current) : next;
    valuesRef.current = resolved;
    setValuesState(resolved);
  }, []);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const touched = useRef(new Set());

  const validateFields = useCallback(
    (nextValues, fields) => {
      const result = formValidation(schemaName, nextValues, { fields });
      setErrors((prev) => {
        const merged = { ...prev };
        for (const f of fields) {
          if (result.errors[f]) merged[f] = result.errors[f];
          else delete merged[f];
        }
        return merged;
      });
    },
    [schemaName],
  );

  const setField = useCallback(
    (name, value) => {
      const next = { ...valuesRef.current, [name]: value };
      setValues(next);
      // Re-validate the edited field (and confirm fields that depend on it) once touched.
      const dependents = Object.keys(next).filter((k) => /^confirm/i.test(k));
      const fields = [name, ...dependents].filter((f) => touched.current.has(f) || submitted);
      if (fields.length) validateFields(next, fields);
    },
    [submitted, validateFields, setValues],
  );

  const bind = useCallback(
    (name) => ({
      name,
      id: name,
      value: values[name] ?? "",
      onChange: (e) => setField(name, e?.target ? e.target.value : e),
      onBlur: () => {
        touched.current.add(name);
        validateFields(valuesRef.current, [name]);
      },
      error: errors[name]?.join(" "),
      "aria-invalid": errors[name] ? true : undefined,
    }),
    [values, errors, setField, validateFields],
  );

  const applyServerErrors = useCallback((payload) => {
    if (payload?.errors) setErrors(payload.errors);
    setFormError(payload?.errors && Object.keys(payload.errors).length > 1 ? null : payload?.message ?? "Something went wrong.");
  }, []);

  const submit = useCallback(
    (onValid) => async (event) => {
      event?.preventDefault?.();
      setSubmitted(true);
      setFormError(null);
      const result = formValidation(schemaName, valuesRef.current);
      setErrors(result.errors);
      if (!result.success) return;
      setSubmitting(true);
      try {
        await onValid(result.data, { applyServerErrors, setFormError });
      } finally {
        setSubmitting(false);
      }
    },
    [schemaName, applyServerErrors],
  );

  const errorCount = useMemo(() => Object.keys(errors).length, [errors]);

  return { values, setValues, setField, errors, setErrors, formError, setFormError, bind, submit, submitting, submitted, errorCount, applyServerErrors };
}

export default useFormValidation;
