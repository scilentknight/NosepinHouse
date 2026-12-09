import bcrypt from "bcryptjs";
import { config } from "@/lib/config/env";

/**
 * bcrypt password hashing (cost factor BCRYPT_ROUNDS, default 12). Encapsulated so the
 * algorithm can be swapped (e.g. Argon2id) without touching services.
 */
export class PasswordHasher {
  constructor(rounds = config.auth.bcryptRounds) {
    this.rounds = rounds;
  }

  hash(plain) {
    return bcrypt.hash(String(plain), this.rounds);
  }

  verify(plain, hash) {
    if (!hash) return Promise.resolve(false);
    return bcrypt.compare(String(plain), hash);
  }
}

export const passwordHasher = new PasswordHasher();
export default passwordHasher;
