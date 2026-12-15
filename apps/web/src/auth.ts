import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { hashSync } from "bcryptjs";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation/schemas";

// Never run in production with a missing or placeholder secret (it signs every session).
if (process.env.NODE_ENV === "production") {
  const secret = process.env.AUTH_SECRET ?? "";
  if (secret.length < 32 || secret.startsWith("replace-with")) {
    throw new Error("Set a strong, random AUTH_SECRET (at least 32 characters) before running in production.");
  }
}

// Used so "unknown email" takes as long as "wrong password" (prevents user enumeration by timing).
const DUMMY_HASH = hashSync("not-a-real-password", 12);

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
