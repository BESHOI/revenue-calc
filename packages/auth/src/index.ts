import { createDb } from "@revenue-calc/db";
import * as schema from "@revenue-calc/db/schema/auth";
import { env } from "@revenue-calc/env/server";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins";

export function createAuth() {
  const db = createDb();

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",

      schema: schema,
    }),
    trustedOrigins: [env.CORS_ORIGIN],
    emailAndPassword: {
      enabled: true,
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
