import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { after } from 'next/server';
import { database } from './db';

async function deliverReset(email: string, url: string) {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RACEUP_FROM_EMAIL, to: [email],
        subject: 'Reset your RaceUp password',
        text: `Use this link to reset your RaceUp password: ${url}\n\nYou can ignore this email if you did not request it.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error('RaceUp password reset delivery failed', response.status);
  } catch {
    console.error('RaceUp password reset delivery could not reach the mail provider');
  }
}

function configureAuth() {
  const { BETTER_AUTH_SECRET, BETTER_AUTH_URL } = process.env;
  if (!BETTER_AUTH_SECRET || !BETTER_AUTH_URL) throw new Error('Set BETTER_AUTH_SECRET and BETTER_AUTH_URL.');
  const mailEnabled = Boolean(process.env.RESEND_API_KEY && process.env.RACEUP_FROM_EMAIL);
  return betterAuth({
    appName: 'RaceUp',
    baseURL: BETTER_AUTH_URL,
    secret: BETTER_AUTH_SECRET,
    database: database(),
    emailAndPassword: {
      enabled: true, minPasswordLength: 12, maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 1800, revokeSessionsOnPasswordReset: true,
      sendResetPassword: mailEnabled ? async ({ user, url }) => {
        after(() => deliverReset(user.email, url));
      } : undefined,
    },
    user: { additionalFields: { school: { type: 'string', required: false, returned: false } } },
    rateLimit: {
      enabled: true, storage: 'database',
      customRules: { '/sign-up/email': { window: 60, max: 8 }, '/sign-in/email': { window: 60, max: 12 }, '/request-password-reset': { window: 60, max: 5 } },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-up/email') return;
        const { email, password, confirmPassword, school, firstName, lastName } = ctx.body ?? {};
        if (typeof password !== 'string' || password !== confirmPassword) {
          throw new APIError('BAD_REQUEST', { message: 'Passwords must match.' });
        }
        if (typeof firstName !== 'string' || !firstName.trim() || firstName.length > 50 ||
            typeof lastName !== 'string' || !lastName.trim() || lastName.length > 50 ||
            typeof email !== 'string' || email.length > 254 ||
            (school !== undefined && (typeof school !== 'string' || school.length > 120))) {
          throw new APIError('BAD_REQUEST', { message: 'Enter your first name, last name and a valid email address.' });
        }
        return { context: { body: {
          email: email.trim().toLowerCase(), password, school: school?.trim() || undefined,
          name: `${firstName.trim()} ${lastName.trim()}`,
        } } };
      }),
    },
  });
}

let instance: ReturnType<typeof configureAuth> | undefined;
export function auth() {
  return instance ??= configureAuth();
}
