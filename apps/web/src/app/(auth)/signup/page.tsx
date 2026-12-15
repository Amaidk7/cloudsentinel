import Link from "next/link";
import { redirect } from "next/navigation";
import SignupForm from "@/components/auth/SignupForm";
import { getContext } from "@/lib/auth/context";

export default async function SignupPage() {
  if (await getContext()) redirect("/dashboard");
  return (
    <>
      <h1 className="mb-5 text-xl font-semibold">Create your organization</h1>
      <SignupForm />
      <p className="mt-5 text-sm text-muted">
        Already have an account? <Link href="/login" className="font-medium text-accent hover:underline">Sign in</Link>
      </p>
    </>
  );
}
