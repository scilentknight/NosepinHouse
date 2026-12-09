import { z } from "zod";
import { zName, zEmail } from "@/lib/validation/zodBridge";

export const customerPutSchema = z.object({
  name: zName(),
  email: zEmail(),
  phone: z.string().trim().max(30).nullable().optional(),
});

export const customerPatchSchema = z
  .object({
    name: zName().optional(),
    email: zEmail().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    emailVerified: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "No fields to update",
  });
