import { z } from "zod";
import { Role } from "./enums";

export const LoginInput = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const DemoLoginInput = z.object({ role: Role });
