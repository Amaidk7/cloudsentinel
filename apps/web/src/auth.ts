import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation/schemas";

// Used so "unknown email" takes as long as "wrong password" (prevents user enumeration by timing).
const DUMMY_HASH = "$2b$12$ziCjJmkmeKkoshIfyC2v8.MM9.2.ouUThUwulkq7Cwb/xgpZkVfKm";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 }, // 8 hours
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        // 10 attempts per 15 minutes per email
        if (!rateLimit(`login:${email}`, 10, 15 * 60_000)) return null;

        const user = await prisma.user.findUnique({ where: { email } });
        const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !user.passwordHash || !ok) return null;
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
  callbacks: {
    // The JWT "sub" is the user id. We expose ONLY the id; the organization and role are
    // always re-read from the database on every request (see lib/auth/context.ts).
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
