# Validation System

The browser and the server enforce one set of rules with the same wording. Each rule is defined once, in
`lib/validation/`, and used:

- in customer forms, for live field errors;
- in API services, which return structured 400 responses;
- inside the Zod schemas used by admin forms.

| File | Responsibility |
|---|---|
| `validationRules.js` | Policies and predicates: `PASSWORD_POLICY` (8–16), `NAME_POLICY`, `EMAIL_MAX` (191), `normalizeName`, `normalizeEmail`, `checkName`, `checkEmail`, `passwordViolations`, `checkPhone`, `checkOtp`, rule factories (`rules.*`) and coercions (`coerce.*`) |
| `phoneRules.js` | Phone rules per country (Strategy pattern): `PHONE_COUNTRIES`, `DEFAULT_PHONE_COUNTRY` (+977), `normalizePhoneNumber`, `validatePhoneForCountry`, `formatPhone` |
| `validationMessages.js` | `MESSAGES`: every user-facing validation message |
| `commonSchemas.js` | Declarative schemas: `register`, `login`, `forgotPassword`, `verifyOtp`, `resendOtp`, `resetPassword`, `profile`, `changePassword`, `contact`, address |
| `formValidation.js` | `formValidation(schema, input, { fields })`: normalise, then validate, then return `{ success, data, errors }` |
| `ValidationError.js` | Error with HTTP status 400 carrying `errors: { field: [messages] }`. `fromZod()` and `field()` helpers. |
| `index.js` | `validateOrThrow(schema, input)` for services, plus the re-exports |
| `rhfResolver.js` | `formValidationResolver(name)`: react-hook-form adapter over the same schemas |
| `zodBridge.js` | `zName()`, `zEmail()`, `zPassword()`: lets the Zod admin schemas reuse the shared rules |
| `hooks/useFormValidation.js` | Client form state: validate on blur, then live once touched; maps API field errors back onto fields |
| `components/forms/FormFields.jsx`, `OtpInput.jsx` | Accessible inputs that show the field errors |
| `schemas/*.js` | Zod schemas for admin entities (product, variant, category, brand, attribute, coupon, banner, customer, order, settings) and for orders and reviews |

## Pipeline

```
input ─► normalise each field (trim, collapse spaces, capitalise names, lower-case email,
          strip phone formatting and trunk 0, coerce ints)
      ─► defaults for absent optional fields
      ─► required check  → "<Label> is required."
      ─► rules (may look at other normalised fields: confirm password, phone country)
      ─► { success, data (normalised, `omit` fields removed), errors: { field: [msg, …] } }
```

On the server, `validateOrThrow()` throws `ValidationError`, and `handleApiError()` (in `lib/api.js`) turns it into:

```json
HTTP 400
{ "success": false, "message": "Validation failed: 2 field(s) need attention.", "data": null,
  "errors": { "email": ["Please enter a valid email address."],
              "password": ["Must contain at least one number.", "Must contain at least one special character (e.g. @ # $ % !)."] } }
```

When a single field fails, `message` is that field's first error. The client hook places each message under
the matching field and shows a summary for the rest.

## Field rules

| Field | Rules |
|---|---|
| **Name** | Collapse spaces and capitalise each word ("  ram   THAPA " → "Ram Thapa", "mary-jane o'neil" → "Mary-Jane O'Neil"). At least 2 letters, at most 80 characters. Letters (any language), apostrophes, hyphens and a trailing dot only. First and last name required. |
| **Email** | Trimmed and lower-cased. At most 191 characters. Standard local@domain.tld pattern, no consecutive dots. |
| **Password** | 8–16 characters with an uppercase letter, a lowercase letter, a number and a special character. *All* violated rules are returned, so the UI can show a checklist. Confirm password must match. A new password must differ from the current one. |
| **Phone** | A country code is required. Formatting characters and a trunk "0" are stripped, and the number is checked against that country's rule: Nepal `98/97/96` + 8 digits (10 total), India `[6-9]` + 9 digits, US/Canada NANP, UK mobile `7` + 9 digits, plus Australia, UAE, Qatar, Saudi Arabia, Malaysia, Japan, South Korea and more. The number is stored as (`phoneCountryCode`, `phone`) and is unique per account. |
| **OTP** | Digits only, exact length `EMAIL_OTP_LENGTH` (6) |
| **Address** | Full name (name rules), Nepal phone, local address 3–200 characters, province, district, municipality and ward as positive integers (from the address book tree), optional landmark ≤ 200, type HOME / OFFICE / OTHER |
| **Contact form** | Name, email, phone, subject (order, product, shipping, return, other), message length. Rate limited to 5 per hour. |

## Admin entity validation (Zod)

Admin services use the Zod schemas in `schemas/` and pass any `ZodError` through `ValidationError.fromZod()`,
so admin APIs return the same `{ errors: { "field.path": [...] } }` shape. Examples of checks:

- prices, charges and markup values cannot be negative;
- percentages are capped at 100;
- with the manual-discount pricing strategy, a gross price above 0 is required and the discount must be
  10, 20, 30, 40, 50 or 60 %;
- slugs are generated unique (`ensureUniqueSlug`);
- coupon codes must be unique.

Order status changes are limited by `ALLOWED_TRANSITIONS` in `OrderService`:

| From | Allowed next status |
|---|---|
| PROCESSING | SHIPPED, CANCELLED |
| SHIPPED | DELIVERED |
| DELIVERED, RETURNED, CANCELLED | none (final) |

Returns go through their own endpoint.

## Server-side checks beyond the form rules

- **Uniqueness** (email, phone, slug, SKU, coupon code) is checked in services and returns a field error.
  Database unique constraints back it up.
- **Ids from the URL** are parsed as positive integers, and anything else returns 400. List sizes and page numbers are clamped.
- **Ownership.** Customer resources are always looked up together with the session user id.
- **Internal links only.** Notification links must be internal paths (`safeLink`), so stored data can't
  carry a link to an outside site.
- **Recommendation tracking** accepts only `VIEW` and `RECOMMENDATION_CLICK` from browsers, limits metadata to a
  40-character strategy label, and rejects ratings outside 1–5.
- **Uploads** (`modules/upload`) allow only JPG, PNG, WEBP and GIF up to 10 MB, in a fixed set of folders.
  The bytes are decoded with sharp, so the browser-supplied MIME type is not trusted on its own.
- **Rich text.** Product descriptions come from the admin's CKEditor and are rendered as HTML on the
  product page without sanitisation. Only admins can write them, but sanitising on save would be safer
  (listed as a known limitation).

## Tests

`tests/validation.test.js` covers name normalisation, email edge cases, every password rule, phone rules for
several countries (including the Nepal 98/97/96 prefix and the trunk-0 stripping) and whole-schema
validation with cross-field rules.
