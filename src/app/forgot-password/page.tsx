"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, CheckCircle2, Mail, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";

const schema = z.object({
  email: z.email("Enter a valid email address"),
});

type FormValues = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sentMessage, setSentMessage] = useState("");
  const [serverError, setServerError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const submit = async (values: FormValues) => {
    setServerError("");
    setSentMessage("");
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        setServerError(body?.message || "Could not send reset email. Please try again.");
        return;
      }
      setSentMessage(body?.message || "If an account exists for that email, a password reset link has been sent.");
    } catch {
      setServerError("Could not reach the server. Please try again.");
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[#FFF7ED] p-5 text-[#171717]">
      <Card className="w-full max-w-md p-7 sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <Link href="/login" className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-bold text-[#57534E] hover:text-[#C2410C]">
            <ArrowLeft size={16} /> Back to login
          </Link>
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F97316] text-white"><Sparkles size={18} /></div>
        </div>

        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#EA580C]">Account recovery</p>
        <h1 className="mt-2 text-2xl font-black">Reset your password</h1>
        <p className="mt-2 text-sm leading-6 text-[#78716C]">
          Enter your owner email address and we&apos;ll send a secure Supabase password reset link.
        </p>

        {sentMessage ? (
          <div role="status" className="mt-6 rounded-xl border border-[#FDBA74] bg-[#FFF7ED] p-4 text-sm text-[#9A3412]">
            <div className="flex items-center gap-2 font-black"><CheckCircle2 size={18} />Check your email</div>
            <p className="mt-2 leading-6">{sentMessage}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit(submit)} className="mt-6 space-y-4" noValidate>
            {serverError ? <p role="alert" className="rounded-xl border border-[#FDBA74] bg-white px-4 py-3 text-sm font-semibold text-[#C2410C]">{serverError}</p> : null}
            <div>
              <Label htmlFor="reset-email">Email address</Label>
              <div className="relative">
                <Mail size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                <Input id="reset-email" type="email" autoComplete="email" placeholder="owner@shop.com" className="pl-10" {...register("email")} />
              </div>
              {errors.email ? <p className="mt-2 text-xs font-semibold text-[#C2410C]">{errors.email.message}</p> : null}
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? "Sending link…" : "Send reset link"}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
