import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import SignupForm from "@/components/auth/SignupForm";
import { getContext } from "@/lib/auth/context";

export default function SignupPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading...</p>}>
      <SignupContent />
    </Suspense>
  );
}

async function SignupContent() {
  await io();

  if (await getContext()) redirect("/dashboard");

  return (
    <>
      <h1 className="mb-5 text-xl font-semibold">
        Create your organization
      </h1>
      <SignupForm />
      <p className="mt-5 text-sm text-muted">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-medium text-accent hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}