import { i18n, locales } from "@better-auth/i18n";
import { createDb } from "@revenue-calc/db";
import {
  account,
  accountRelations,
  session,
  sessionRelations,
  user,
  userRelations,
  verification,
} from "@revenue-calc/db/schema/auth";
import { env } from "@revenue-calc/env/server";
import { betterAuth } from "better-auth";
import type { BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins";

export function createAuth() {
  const db = createDb();

  // Annotated as BetterAuthPlugin (rather than the i18n() return type) so the
  // plugin's private internal types don't leak into this package's public
  // declaration output (TS4023/TS4058). Runtime behavior is unchanged.
  const i18nPlugin: BetterAuthPlugin = i18n({
    translations: { en: locales.en, ar: locales.ar },
    defaultLocale: "en",
    detection: ["cookie", "header"],
    localeCookie: "PARAGLIDE_LOCALE",
  });

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",

      schema: { account, accountRelations, session, sessionRelations, user, userRelations, verification },
    }),
    trustedOrigins: [env.CORS_ORIGIN],
    emailAndPassword: {
      enabled: true,
    },
    user: {
      additionalFields: {
        onboardedAt: { type: "date", required: false, input: false },
      },
    },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    advanced: {
      defaultCookieAttributes: {
        sameSite: "none",
        secure: true,
        httpOnly: true,
      },
    },
    plugins: [
      // Translates better-auth error messages server-side so every client
      // sees them in the user's language. Reads the same PARAGLIDE_LOCALE
      // cookie the web app sets (falls back to Accept-Language). Response
      // keeps the stable `code`; only `message` is localized.
      i18nPlugin,
      magicLink({
        // url is built from env.BETTER_AUTH_URL (http://localhost:3000) -> http://localhost:3000/api/auth/magic-link/verify?token=...
        sendMagicLink: async ({ email, url, token }) => {
          // dev: just log. prod: replace with email provider using env var
          console.log(`[magic-link] to=${email} url=${url} token=${token} baseURL=${env.BETTER_AUTH_URL}`);
          // example prod:
          // await fetch(`${env.BETTER_AUTH_URL}/send-email`, { method:"POST", body:JSON.stringify({to:email, html:`<a href="${url}">Login</a>`}) })
        },
      }),
    ],
  });
}

export const auth = createAuth();
