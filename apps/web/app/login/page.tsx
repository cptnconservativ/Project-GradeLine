import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · GradeLine" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">GradeLine</h1>
        <p className="mb-6 text-sm text-slate-600">Professional Excavating · Boom Construction</p>
        <LoginForm />
      </div>
    </main>
  );
}
