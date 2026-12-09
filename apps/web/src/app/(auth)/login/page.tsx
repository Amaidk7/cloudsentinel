
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import LoginForm from "@/components/auth/LoginForm";
import { getContext } from "@/lib/auth/context";

export default function LoginPage() {
  return (
    <Suspense fallback={<p>Loading sign in...</p>}>
      <LoginContent />
    </Suspense>
  );
}

async function LoginContent() {
  await io();

  if (await getContext()) redirect("/dashboard");

  return (
    <>
      <h1 className="mb-5 text-xl font-semibold">Sign in</h1>
      <LoginForm />
      <p className="mt-5 text-sm text-muted">
        New here?{" "}
        <Link href="/signup" className="font-medium text-accent hover:underline">
          Create an organization
        </Link>
      </p>
    </>
  );
}
