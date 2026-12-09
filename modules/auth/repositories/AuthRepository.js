import { prisma } from "@/lib/prisma";

const PUBLIC_USER = {
  id: true,
  name: true,
  email: true,
  role: true,
  image: true,
  isActive: true,
  emailVerified: true,
};

export default class AuthRepository {
  constructor(db = prisma) {
    this.db = db;
  }

  findByEmail(email) {
    return this.db.user.findUnique({ where: { email } });
  }

  findByPhone(phoneCountryCode, phone) {
    return this.db.user.findUnique({
      where: { phoneCountryCode_phone: { phoneCountryCode, phone } },
      select: { id: true, email: true },
    });
  }

  findById(id) {
    return this.db.user.findUnique({ where: { id: Number(id) }, select: PUBLIC_USER });
  }

  createUser(data) {
    return this.db.user.create({ data, select: PUBLIC_USER });
  }

  updateUser(id, data) {
    return this.db.user.update({ where: { id: Number(id) }, data, select: PUBLIC_USER });
  }

  markEmailVerified(id) {
    return this.updateUser(id, { emailVerified: new Date() });
  }

  recordFailedLogin(id, { maxFailed, lockoutMinutes }) {
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      if (user.failedLoginCount >= maxFailed) {
        await tx.user.update({
          where: { id },
          data: { lockedUntil: new Date(Date.now() + lockoutMinutes * 60 * 1000), failedLoginCount: 0 },
        });
        return { locked: true };
      }
      return { locked: false, failures: user.failedLoginCount };
    });
  }

  recordSuccessfulLogin(id) {
    return this.db.user.update({
      where: { id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
      select: { id: true },
    });
  }

  async createPasswordResetToken(userId, tokenHash, expiresAt) {
    await this.db.$transaction([
      this.db.passwordResetToken.deleteMany({ where: { userId } }),
      this.db.passwordResetToken.create({ data: { userId, tokenHash, expiresAt } }),
    ]);
  }

  findResetToken(tokenHash) {
    return this.db.passwordResetToken.findUnique({ where: { tokenHash } });
  }

  resetPassword(userId, passwordHash) {
    return this.db.$transaction([
      this.db.user.update({
        where: { id: userId },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
      }),
      this.db.passwordResetToken.deleteMany({ where: { userId } }),
    ]);
  }

  async purgeExpiredResetTokens() {
    const { count } = await this.db.passwordResetToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return count;
  }
}
