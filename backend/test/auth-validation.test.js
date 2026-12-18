import test from 'node:test';
import assert from 'node:assert/strict';
import { loginSchema, normalizeRegistrationInput, registerSchema } from '../src/auth-validation.js';

test('registration accepts a valid email and a 10-character password', () => {
  const input = normalizeRegistrationInput({
    email: ' Person@Example.com ',
    displayName: '  Sahra Person  ',
    password: '1234567890'
  });
  const parsed = registerSchema.parse(input);
  assert.equal(parsed.email, 'Person@Example.com');
  assert.equal(parsed.displayName, 'Sahra Person');
});

test('registration derives a display name when the optional form field is empty', () => {
  const input = normalizeRegistrationInput({ email: 'sahra.user@example.com', password: '1234567890' });
  assert.equal(registerSchema.parse(input).displayName, 'sahra.user');
});

test('registration rejects passwords shorter than 10 characters', () => {
  const input = normalizeRegistrationInput({ email: 'person@example.com', password: '123456789' });
  assert.throws(() => registerSchema.parse(input));
});

test('registration rejects malformed email addresses', () => {
  const input = normalizeRegistrationInput({ email: 'not-an-email', password: '1234567890' });
  assert.throws(() => registerSchema.parse(input));
});

test('login accepts an email and a non-empty password', () => {
  assert.deepEqual(loginSchema.parse({ email: 'person@example.com', password: 'x' }), {
    email: 'person@example.com',
    password: 'x'
  });
});
