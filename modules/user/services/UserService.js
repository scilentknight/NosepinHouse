import { passwordHasher } from "@/lib/security/PasswordHasher";
import { validateOrThrow, MESSAGES } from "@/lib/validation";
import AppError from "@/core/errors/AppError";
import { parsePagination } from "@/lib/admin-query";
import { adminProfileSchema, changePasswordSchema } from "@/schemas/admin-settings";
import { customerPutSchema, customerPatchSchema } from "@/schemas/admin-customer";
import ValidationError from "@/lib/validation/ValidationError";

function mapCustomer(customer) {
  if (!customer) return null;
  return {
    ...customer,
    orders: (customer.orders || []).map((order) => ({
      ...order,
      total: Number(order.total),
    })),
  };
}

export default class UserService {
  constructor(userRepository) {
    this.userRepository = userRepository;
  }

  async getProfile(userId) {
    const user = await this.userRepository.findById(userId, {
      id: true,
      name: true,
      email: true,
      phoneCountryCode: true,
      phone: true,
      image: true,
    });
    if (!user) throw new AppError("User not found", 404);
    return user;
  }

  async updateProfile(userId, body) {
    const data = validateOrThrow("profile", body);
    const owner = await this.userRepository.db.user.findFirst({
      where: { phoneCountryCode: data.phoneCountryCode, phone: data.phone, NOT: { id: Number(userId) } },
      select: { id: true },
    });
    if (owner) throw ValidationError.field("phone", MESSAGES.phone.taken);

    return this.userRepository.update(
      userId,
      {
        name: data.name,
        phoneCountryCode: data.phoneCountryCode,
        phone: data.phone,
        ...(data.image !== undefined ? { image: data.image } : {}),
      },
      { id: true, name: true, email: true, phoneCountryCode: true, phone: true, image: true }
    );
  }

  async getAdminProfile(adminId) {
    const user = await this.userRepository.findById(adminId, {
      id: true,
      name: true,
      email: true,
      image: true,
    });
    if (!user) throw new AppError("User not found", 404);
    return user;
  }

  async updateAdminProfile(adminId, body) {
    const parsed = adminProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw ValidationError.fromZod(parsed.error);
    }

    const email = parsed.data.email.toLowerCase().trim();
    const existing = await this.userRepository.findByEmail(email);
    if (existing && existing.id !== Number(adminId)) {
      throw new AppError("This email is already in use", 400);
    }

    return this.userRepository.update(
      adminId,
      {
        name: parsed.data.name,
        email,
        image: parsed.data.image,
      },
      { id: true, name: true, email: true, image: true }
    );
  }

  async changeAdminPassword(adminId, body) {
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw ValidationError.fromZod(parsed.error);
    }

    const user = await this.userRepository.findById(adminId);
    if (!user) throw new AppError("User not found", 404);

    const isValid = await passwordHasher.verify(parsed.data.currentPassword, user.passwordHash);
    if (!isValid) {
      throw ValidationError.field("currentPassword", "Current password is incorrect.");
    }

    const passwordHash = await passwordHasher.hash(parsed.data.newPassword);
    await this.userRepository.update(adminId, { passwordHash });
  }

  async getCustomers(searchParams) {
    const search = searchParams.get("search")?.trim();
    const verified = searchParams.get("verified");
    const { page, pageSize, skip } = parsePagination(searchParams);

    const where = {
      role: "USER",
      ...(verified === "true" ? { emailVerified: { not: null } } : {}),
      ...(verified === "false" ? { emailVerified: null } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { email: { contains: search } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    };

    const [customers, total] = await Promise.all([
      this.userRepository.findCustomers({ where, skip, take: pageSize }),
      this.userRepository.countCustomers(where),
    ]);

    return { customers, total, page, pageSize };
  }

  async getCustomerById(id) {
    const numId = Number(id);
    if (Number.isNaN(numId)) throw new AppError("Invalid customer id", 400);

    const customer = await this.userRepository.findCustomerById(numId);
    if (!customer) throw new AppError("Customer not found", 404);

    return mapCustomer(customer);
  }

  async updateCustomer(id, body) {
    const numId = Number(id);
    if (Number.isNaN(numId)) throw new AppError("Invalid customer id", 400);

    const existing = await this.userRepository.findCustomerById(numId);
    if (!existing) throw new AppError("Customer not found", 404);

    const parsed = customerPutSchema.safeParse(body);
    if (!parsed.success) {
      throw ValidationError.fromZod(parsed.error);
    }

    const email = parsed.data.email.toLowerCase().trim();
    const emailCheck = await this.userRepository.findByEmail(email);
    if (emailCheck && emailCheck.id !== numId) {
      throw new AppError("This email is already in use", 400);
    }

    const phone =
      parsed.data.phone === undefined || parsed.data.phone === "" ? null : parsed.data.phone;

    const customer = await this.userRepository.update(
      numId,
      {
        name: parsed.data.name,
        email,
        phone,
      }
    );

    const updated = await this.userRepository.findCustomerById(numId);
    return mapCustomer(updated);
  }

  async patchCustomer(id, body) {
    const numId = Number(id);
    if (Number.isNaN(numId)) throw new AppError("Invalid customer id", 400);

    const existing = await this.userRepository.findCustomerById(numId);
    if (!existing) throw new AppError("Customer not found", 404);

    const parsed = customerPatchSchema.safeParse(body);
    if (!parsed.success) {
      throw ValidationError.fromZod(parsed.error);
    }

    const data = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name;
    if (parsed.data.phone !== undefined) {
      data.phone = parsed.data.phone === "" ? null : parsed.data.phone;
    }
    if (parsed.data.email !== undefined) {
      const email = parsed.data.email.toLowerCase().trim();
      const emailCheck = await this.userRepository.findByEmail(email);
      if (emailCheck && emailCheck.id !== numId) {
        throw new AppError("This email is already in use", 400);
      }
      data.email = email;
    }
    if (parsed.data.emailVerified !== undefined) {
      data.emailVerified = parsed.data.emailVerified
        ? existing.emailVerified ?? new Date()
        : null;
    }

    await this.userRepository.update(numId, data);
    const updated = await this.userRepository.findCustomerById(numId);
    return mapCustomer(updated);
  }
}
