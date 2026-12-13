import { hash, verify } from "@node-rs/argon2";

// Argon2id with OWASP-recommended parameters.
const opts = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (pw: string) => hash(pw, opts);
export const verifyPassword = async (hashStr: string, pw: string) => {
  try {
    return await verify(hashStr, pw);
  } catch {
    return false;
  }
};

export function passwordPolicyError(pw: string): string | null {
  if (pw.length < 10) return "Password must be at least 10 characters";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password must contain letters and numbers";
  return null;
}
