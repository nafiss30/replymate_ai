"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, LockKeyhole, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";

const schema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine(values => values.password === values.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type FormValues = z.infer<typeof schema>;

export default function ResetPasswordPage() {
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const submit = async (values: FormValues) => {
    setServerError("");
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        setServerError(body?.message || "Password reset failed. Request a fresh link.");
        return;
      }
      setDone(true);
    } catch {
      setServerError("Could not reach the server. Please try again.");
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[#FFF7ED] p-5 text-[#171717]">
      <Card className="w-full max-w-md p-7 sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F97316] text-white"><Sparkles size={18} /></div>
            <span className="font-black">ReplyMate AI</span>
          </div>
        </div>

        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#EA580C]">Set new password</p>
        <h1 className="mt-2 text-2xl font-black">Choose a new password</h1>

        {done ? (
          <div role="status" className="mt-6 space-y-4">
            <div className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED] p-4 text-sm text-[#9A3412]">
              <div className="flex items-center gap-2 font-black"><CheckCircle2 size={18} />Password updated</div>
              <p className="mt-2 leading-6">Your owner password has been updated securely.</p>
            </div>
            <Link href="/dashboard" className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#F97316] px-4 text-sm font-semibold text-white">
              Open dashboard
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(submit)} className="mt-6 space-y-4" noValidate>
            {serverError ? <p role="alert" className="rounded-xl border border-[#FDBA74] bg-white px-4 py-3 text-sm font-semibold text-[#C2410C]">{serverError}</p> : null}
            <div>
              <Label htmlFor="new-password">New password</Label>
              <div className="relative">
                <LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                <Input id="new-password" type="password" autoComplete="new-password" placeholder="At least 8 characters" className="pl-10" {...register("password")} />
              </div>
              {errors.password ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.password.message}</p> : null}
            </div>
            <div>
              <Label htmlFor="confirm-new-password">Confirm new password</Label>
              <div className="relative">
                <LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                <Input id="confirm-new-password" type="password" autoComplete="new-password" placeholder="Repeat new password" className="pl-10" {...register("confirmPassword")} />
              </div>
              {errors.confirmPassword ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.confirmPassword.message}</p> : null}
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? "Updating…" : "Update password"}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
