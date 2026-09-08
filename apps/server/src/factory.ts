import type { Session, User } from "better-auth";
import { createFactory } from "hono/factory";

export type AuthVariables = {
  user: User;
  session: Session;
};

export type Env = { Variables: AuthVariables & { requestId: string } };

export const factory = createFactory<Env>();
