import { MESSAGES } from "./validationMessages.js";
import { rules, coerce, normalizeName, normalizeEmail, normalizePhoneNumber } from "./validationRules.js";
import { DEFAULT_PHONE_COUNTRY } from "./phoneRules.js";

/**
 * Declarative form schemas shared by the browser and the API.
 *
 * Field spec:
 *   label      human label used in the validation summary
 *   required   reject empty values (default true)
 *   normalize  value -> value applied before rules run; the normalized value is what gets stored
 *   rules      [(value, allNormalizedData) => string | string[] | null]
 *   default    value used when the field is absent
 *   omit       true to drop the field from the returned data (e.g. confirmPassword)
 */

export const CONTACT_SUBJECTS = ["order", "product", "shipping", "return", "other"];

export const OTP_LENGTH = Number(process.env.NEXT_PUBLIC_EMAIL_OTP_LENGTH || process.env.EMAIL_OTP_LENGTH || 6);

const nameField = (label = "Name") => ({ label, normalize: normalizeName, rules: [rules.name()] });
const emailField = () => ({ label: "Email", normalize: normalizeEmail, rules: [rules.email()] });
const passwordField = (label = "Password") => ({ label, rules: [rules.password()] });
const countryCodeField = () => ({ label: "Country code", normalize: coerce.trim, default: DEFAULT_PHONE_COUNTRY, rules: [] });
const phoneField = (required = true) => ({
  label: "Phone",
  required,
  normalize: normalizePhoneNumber,
  rules: [rules.phone("phoneCountryCode")],
});
const confirmField = (other) => ({
  label: "Confirm password",
  omit: true,
  rules: [rules.matches(other, MESSAGES.password.mismatch)],
});

const addressFields = {
  fullName: nameField("Full name"),
  phone: { label: "Phone", normalize: normalizePhoneNumber, rules: [rules.phoneFor("+977")] },
  line1: { label: "Local address / Tole", normalize: coerce.collapse, rules: [rules.minLength("Local address", 3), rules.maxLength("Local address", 200)] },
  provinceId: { label: "Province", normalize: coerce.int, rules: [rules.positiveInt("Province")] },
  districtId: { label: "District", normalize: coerce.int, rules: [rules.positiveInt("District")] },
  municipalityId: { label: "City", normalize: coerce.int, rules: [rules.positiveInt("City")] },
  wardNo: { label: "Ward", normalize: coerce.int, rules: [rules.positiveInt("Ward")] },
  landmark: { label: "Landmark", required: false, normalize: coerce.collapse, rules: [rules.maxLength("Landmark", 200)] },
  addressType: { label: "Address type", default: "HOME", rules: [rules.oneOf("Address type", ["HOME", "OFFICE", "OTHER"])] },
};

export const SCHEMAS = {
  register: {
    name: nameField(),
    email: emailField(),
    phoneCountryCode: countryCodeField(),
    phone: phoneField(true),
    password: passwordField(),
    confirmPassword: confirmField("password"),
  },

  login: {
    email: emailField(),
    password: { label: "Password", rules: [] },
  },

  forgotPassword: {
    email: emailField(),
  },

  verifyOtp: {
    email: emailField(),
    otp: { label: "Verification code", normalize: coerce.trim, rules: [rules.otp(OTP_LENGTH)] },
  },

  resendOtp: {
    email: emailField(),
  },

  resetPassword: {
    email: emailField(),
    resetToken: { label: "Reset session", rules: [rules.minLength("Reset session", 20)] },
    password: passwordField("New password"),
    confirmPassword: confirmField("password"),
  },

  profile: {
    name: nameField(),
    phoneCountryCode: countryCodeField(),
    phone: phoneField(true),
    image: { label: "Image", required: false, rules: [] },
  },

  changePassword: {
    currentPassword: { label: "Current password", rules: [] },
    newPassword: {
      label: "New password",
      rules: [rules.password(), rules.differsFrom("currentPassword", MESSAGES.password.sameAsCurrent)],
    },
    confirmPassword: confirmField("newPassword"),
  },

  address: addressFields,

  contact: {
    name: nameField(),
    email: emailField(),
    phoneCountryCode: countryCodeField(),
    phone: phoneField(false),
    subject: { label: "Subject", normalize: coerce.trim, rules: [rules.oneOf("Subject", CONTACT_SUBJECTS)] },
    message: { label: "Message", normalize: coerce.trim, rules: [rules.minLength("Message", 10), rules.maxLength("Message", 5000)] },
  },
};

export default SCHEMAS;
