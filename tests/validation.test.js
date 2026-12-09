import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { formValidation, normalizeName, checkPhone, passwordViolations, checkEmail } from "../lib/validation/index.js";

describe("name", () => {
  test("normalizes spacing and capitalisation without upper-casing everything", () => {
    assert.equal(normalizeName("  ram   thapa "), "Ram Thapa");
    assert.equal(normalizeName("RAM THAPA"), "Ram Thapa");
    assert.equal(normalizeName("mary-jane o'neil"), "Mary-Jane O'Neil");
  });
  test("requires a full name and rejects digits/special characters", () => {
    const bad = ["ram", "1234 5678", "ram@ thapa", "a"];
    for (const name of bad) assert.equal(formValidation("profile", { name, phone: "9861252006" }, { fields: ["name"] }).success, false, name);
    assert.equal(formValidation("profile", { name: "ram thapa", phone: "9861252006" }).data.name, "Ram Thapa");
  });
});

describe("phone (country strategies)", () => {
  test("Nepal examples from the specification", () => {
    for (const ok of ["9861252006", "9741234567", "9612345678"]) assert.equal(checkPhone("+977", ok), null, ok);
    assert.match(checkPhone("+977", "986125200"), /exactly 10 digits/);
    assert.match(checkPhone("+977", "8861252006"), /start with 98, 97, or 96/);
    assert.match(checkPhone("+977", "98AB252006"), /digits only/);
    assert.match(checkPhone("+977", "98612520061"), /exactly 10 digits/);
  });
  test("Nepal rules are not applied to other countries", () => {
    assert.equal(checkPhone("+91", "8861252006"), null);
    assert.equal(checkPhone("+44", "07400123456"), null); // trunk 0 stripped
    assert.notEqual(checkPhone("+999", "123"), null);
  });
});

describe("password", () => {
  test("Admin@123 is valid; each violated rule is reported", () => {
    assert.deepEqual(passwordViolations("Admin@123"), []);
    assert.equal(passwordViolations("short").length >= 3, true);
    assert.equal(passwordViolations("Aa1@aaaaaaaaaaaaa").length, 1); // 17 chars > max 16
  });
});

describe("email and register schema", () => {
  test("email is trimmed/lower-cased and validated", () => {
    assert.equal(checkEmail("no-at-sign"), "Please enter a valid email address.");
    const r = formValidation("login", { email: "  Ram@Example.COM ", password: "x" });
    assert.equal(r.data.email, "ram@example.com");
  });
  test("register returns every field error in one response", () => {
    const r = formValidation("register", { name: "ram", email: "x", phone: "123", password: "abc", confirmPassword: "abd" });
    assert.equal(r.success, false);
    assert.deepEqual(Object.keys(r.errors).sort(), ["confirmPassword", "email", "name", "password", "phone"]);
    assert.equal("confirmPassword" in formValidation("register", {
      name: "Ram Thapa", email: "ram@example.com", phoneCountryCode: "+977", phone: "9861252006", password: "Admin@123", confirmPassword: "Admin@123",
    }).data, false);
  });
});
