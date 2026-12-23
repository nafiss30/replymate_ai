"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Phone,
  Sparkles,
  Store,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { clearApiClientCache } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";

const signupSchema = z
  .object({
    ownerName: z.string().trim().min(2, "Enter your full name"),
    shopName: z.string().trim().min(2, "Enter your shop name"),
    email: z.email("Enter a valid email address"),
    phone: z.string().trim().min(7, "Enter a valid phone number"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine(values => values.password === values.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type SignupValues = z.infer<typeof signupSchema>;

const benefits = [
  "Private shop workspace protected by Supabase RLS",
  "Review AI replies grounded in your shop catalog",
  "Create COD and manual payment orders safely",
];

export default function SignupPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState("");
  const [verificationNotice, setVerificationNotice] = useState("");
  const [redirecting, setRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      ownerName: "",
      shopName: "",
      email: "",
      phone: "",
      password: "",
      confirmPassword: "",
    },
  });

  const createAccount = async (values: SignupValues) => {
    setServerError("");
    setVerificationNotice("");
    clearApiClientCache();
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerName: values.ownerName,
          shopName: values.shopName,
          email: values.email,
          phone: values.phone,
          password: values.password,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        message?: string;
        requiresEmailVerification?: boolean;
      } | null;

      if (!response.ok) {
        setServerError(body?.message || "Account creation failed. Please try again.");
        return;
      }

      if (body?.requiresEmailVerification) {
        setVerificationNotice(
          body.message || "Account created! Please verify your email address before signing in.",
        );
        return;
      }

      setRedirecting(true);
      router.replace("/dashboard");
    } catch {
      setServerError("Could not reach the server. Check your connection and try again.");
    }
  };

  return (
    <main className="min-h-screen bg-[#FFF9F2] text-[#171717]">
      <div className="mx-auto grid min-h-screen max-w-6xl lg:grid-cols-[.82fr_1.18fr]">
        <aside className="relative hidden overflow-hidden bg-[#171717] p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-12">
          <div className="absolute -right-32 -top-28 h-80 w-80 rounded-full border-[58px] border-[#F97316]/20" />
          <Link href="/" className="focus-ring relative inline-flex w-fit items-center gap-2.5 rounded-xl">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#F97316]"><Sparkles size={20} /></div>
            <div><p className="text-lg font-black leading-none">ReplyMate AI</p><p className="mt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#FDBA74]">Commerce desk</p></div>
          </Link>

          <div className="relative py-10">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#FDBA74]">Owner registration</p>
            <h1 className="mt-3 max-w-md text-4xl font-black leading-tight tracking-tight">Build a calmer way to run your shop.</h1>
            <p className="mt-4 max-w-md text-sm leading-7 text-[#D6D3D1]">Create your owner account and automatically provision your isolated Supabase shop workspace.</p>
            <div className="mt-8 space-y-4">
              {benefits.map(benefit => (
                <div key={benefit} className="flex items-center gap-3 text-sm font-semibold">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F97316]/20 text-[#FDBA74]"><CheckCircle2 size={16} /></span>
                  {benefit}
                </div>
              ))}
            </div>
          </div>

          <p className="relative text-xs text-[#A8A29E]">Secured by Supabase Auth &amp; Row Level Security</p>
        </aside>

        <section className="flex items-center justify-center px-5 py-8 sm:px-10 lg:px-12">
          <div className="w-full max-w-xl">
            <div className="mb-7 flex items-center justify-between">
              <Link href="/" className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-bold text-[#57534E] transition hover:text-[#C2410C]">
                <ArrowLeft size={16} /> Back to home
              </Link>
              <p className="text-sm text-[#78716C]">Already registered? <Link href="/login" className="font-bold text-[#C2410C] hover:underline">Log in</Link></p>
            </div>

            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#EA580C]">Create an owner account</p>
            <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Set up your workspace</h2>
            <p className="mt-3 text-sm leading-6 text-[#78716C]">Enter your details to create your owner profile and shop.</p>

            {verificationNotice ? (
              <div role="status" className="mt-7 rounded-2xl border border-[#FDBA74] bg-white p-6">
                <div className="flex items-center gap-3 text-[#EA580C]">
                  <CheckCircle2 size={24} />
                  <h3 className="text-lg font-black text-[#171717]">Verify your email</h3>
                </div>
                <p className="mt-3 text-sm leading-6 text-[#57534E]">{verificationNotice}</p>
                <Link href="/login" className="mt-5 inline-flex h-11 items-center rounded-xl bg-[#F97316] px-5 text-sm font-semibold text-white">
                  Continue to login
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit(createAccount)} className="mt-7 grid gap-x-4 gap-y-5 sm:grid-cols-2" noValidate>
                {serverError ? <p role="alert" className="rounded-xl border border-[#FDBA74] bg-white px-4 py-3 text-sm font-semibold text-[#C2410C] sm:col-span-2">{serverError}</p> : null}
                <div>
                  <Label htmlFor="ownerName">Owner name</Label>
                  <div className="relative">
                    <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                    <Input id="ownerName" autoComplete="name" placeholder="Your full name" className="pl-10" {...register("ownerName")} />
                  </div>
                  {errors.ownerName ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.ownerName.message}</p> : null}
                </div>

                <div>
                  <Label htmlFor="shopName">Shop name</Label>
                  <div className="relative">
                    <Store size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                    <Input id="shopName" autoComplete="organization" placeholder="Your shop name" className="pl-10" {...register("shopName")} />
                  </div>
                  {errors.shopName ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.shopName.message}</p> : null}
                </div>

                <div>
                  <Label htmlFor="email">Email address</Label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                    <Input id="email" type="email" autoComplete="email" placeholder="owner@shop.com" className="pl-10" {...register("email")} />
                  </div>
                  {errors.email ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.email.message}</p> : null}
                </div>

                <div>
                  <Label htmlFor="phone">Phone number</Label>
                  <div className="relative">
                    <Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                    <Input id="phone" type="tel" autoComplete="tel" placeholder="01XXXXXXXXX" className="pl-10" {...register("phone")} />
                  </div>
                  {errors.phone ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.phone.message}</p> : null}
                </div>

                <div>
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <LockKeyhole size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                    <Input id="password" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="At least 8 characters" className="px-10" {...register("password")} />
                    <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(current => !current)} className="focus-ring absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#78716C] hover:bg-[#FFEDD5]">
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {errors.password ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.password.message}</p> : null}
                </div>

                <div>
                  <Label htmlFor="confirmPassword">Confirm password</Label>
                  <div className="relative">
                    <LockKeyhole size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
                    <Input id="confirmPassword" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Repeat your password" className="pl-10" {...register("confirmPassword")} />
                  </div>
                  {errors.confirmPassword ? <p className="mt-1.5 text-xs font-semibold text-[#C2410C]">{errors.confirmPassword.message}</p> : null}
                </div>

                <Button type="submit" size="lg" className="w-full sm:col-span-2" disabled={isSubmitting || redirecting}>
                  {redirecting ? "Opening dashboard…" : isSubmitting ? "Creating account…" : "Create owner account"}
                </Button>
              </form>
            )}

            <p className="mt-6 text-center text-sm text-[#78716C] sm:hidden">Already registered? <Link href="/login" className="font-bold text-[#C2410C] hover:underline">Log in</Link></p>
          </div>
        </section>
      </div>
    </main>
  );
}
