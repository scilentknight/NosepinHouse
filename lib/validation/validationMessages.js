/**
 * Every user-facing validation message lives here so wording stays consistent between
 * the browser (live field errors) and the API (structured 400 responses).
 */
export const MESSAGES = {
  required: (label) => `${label} is required.`,

  name: {
    tooShort: "Name must contain at least two letters.",
    fullName: "Please enter your full name (first and last name).",
    invalidChars: "Name can only contain letters, spaces, apostrophes, hyphens and dots.",
    tooLong: "Name must be 80 characters or fewer.",
  },

  email: {
    invalid: "Please enter a valid email address.",
    tooLong: "Email address must be 191 characters or fewer.",
    taken: "An account with this email already exists.",
  },

  phone: {
    countryRequired: "Please select a country code.",
    unsupportedCountry: "Please select a supported country code.",
    digitsOnly: "Phone number can contain digits only.",
    taken: "This phone number is already registered.",
  },

  password: {
    minLength: (min) => `Must be at least ${min} characters long.`,
    maxLength: (max) => `Must be no more than ${max} characters long.`,
    uppercase: "Must contain at least one uppercase letter.",
    lowercase: "Must contain at least one lowercase letter.",
    number: "Must contain at least one number.",
    special: "Must contain at least one special character (e.g. @ # $ % !).",
    mismatch: "Passwords do not match.",
    sameAsCurrent: "New password must be different from the current password.",
  },

  otp: {
    invalid: (length) => `Enter the ${length}-digit code sent to your email.`,
  },

  text: {
    tooShort: (label, min) => `${label} must be at least ${min} characters.`,
    tooLong: (label, max) => `${label} must be ${max} characters or fewer.`,
  },

  number: {
    invalid: (label) => `${label} must be a valid number.`,
    min: (label, min) => `${label} must be at least ${min}.`,
    integer: (label) => `${label} must be a whole number.`,
    positive: (label) => `Please select a ${label.toLowerCase()}.`,
  },

  oneOf: (label) => `Please choose a valid ${label.toLowerCase()}.`,

  summary: "Validation failed",
};

export default MESSAGES;
