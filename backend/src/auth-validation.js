import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email().max(254),
  displayName: z.string().trim().min(2).max(60),
  password: z.string().min(10).max(128)
});

export const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128)
});

// The imported email form permits an empty display-name field. Give new
// accounts a stable initial label while keeping the server-side schema strict.
export function normalizeRegistrationInput(input = {}) {
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const displayName = typeof input.displayName === 'string' && input.displayName.trim()
    ? input.displayName.trim()
    : email.split('@')[0];
  return { ...input, email, displayName };
}
