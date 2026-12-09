/**
 * Material codes come from the material name: "Rose Gold" → "ROSE_GOLD", "Gold (22K)" → "GOLD_22K".
 * Shared by the admin form (live preview) and the service (the value that is actually saved).
 */
export const MATERIAL_CODE_MAX = 30;

export function materialCodeFromName(name = "") {
  return String(name)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MATERIAL_CODE_MAX)
    .replace(/_+$/, "");
}

/** Adds _2, _3… to `base` until it is not in `taken`, keeping within the length limit. */
function nextFree(base, taken) {
  for (let n = 1; ; n += 1) {
    const suffix = n === 1 ? "" : `_${n}`;
    const candidate = base.slice(0, MATERIAL_CODE_MAX - suffix.length).replace(/_+$/, "") + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Codes for a material's purities, in order. A purity that already exists keeps its saved code
 * (looked up by id); a new one gets a code from its name ("24k" → "24K", "Sterling 925" → "STERLING_925"),
 * numbered when it would clash with another purity of the same material. Empty string for a nameless new row.
 */
export function purityCodes(purities, savedCodeById = new Map()) {
  // Every saved code of the material is taken, even one not in this list (the database keeps them unique).
  const taken = new Set(savedCodeById.values());
  return purities.map((p) => {
    if (p.id && savedCodeById.has(p.id)) return savedCodeById.get(p.id);
    const base = materialCodeFromName(p.name);
    if (!base) return "";
    const code = nextFree(base, taken);
    taken.add(code);
    return code;
  });
}
