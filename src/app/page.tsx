import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Check,
  Inbox,
  PackageCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const features = [
  {
    icon: Inbox,
    title: "One smart inbox",
    description: "Keep every customer message and AI draft in one clear workspace.",
  },
  {
    icon: ShieldCheck,
    title: "Owner-approved AI",
    description: "Review sensitive or uncertain replies before they reach a customer.",
  },
  {
    icon: PackageCheck,
    title: "Orders from chat",
    description: "Turn conversations into organized orders without losing context.",
  },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F97316] text-white shadow-sm">
        <Sparkles size={18} />
      </div>
      <div>
        <p className="text-base font-black leading-none">ReplyMate AI</p>
        <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.18em] text-[#C2410C]">Commerce desk</p>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#FFF9F2] text-[#171717]">
      <header className="border-b border-[#FED7AA]/70 bg-[#FFF9F2]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="ReplyMate AI home" className="focus-ring rounded-xl">
            <Brand />
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-6 md:flex">
            <Link href="/dashboard" className="text-sm font-semibold text-[#57534E] transition hover:text-[#C2410C]">
              Features
            </Link>
            <Link href="/simulator" className="text-sm font-semibold text-[#57534E] transition hover:text-[#C2410C]">
              Chat demo
            </Link>
            <Link href="/track" className="text-sm font-semibold text-[#57534E] transition hover:text-[#C2410C]">
              Track order
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link href="/login" className="focus-ring inline-flex h-9 items-center rounded-xl px-3 text-sm font-bold text-[#57534E] transition hover:bg-[#FFEDD5]">
              Log in
            </Link>
            <Link href="/signup" className="focus-ring inline-flex h-9 items-center rounded-xl bg-[#171717] px-4 text-sm font-bold text-white transition hover:bg-[#292524]">
              Sign up
            </Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-[#FED7AA]/70">
        <div className="absolute -right-28 top-4 h-72 w-72 rounded-full border-[54px] border-[#F97316]/10" />
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.03fr_.97fr] lg:items-center lg:px-8 lg:py-24">
          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#FDBA74] bg-white px-3 py-1.5 text-xs font-bold text-[#9A3412]">
              <span className="h-2 w-2 rounded-full bg-[#F97316]" />
              Built for growing online shops
            </span>
            <h1 className="mt-5 text-4xl font-black leading-[1.06] tracking-[-0.04em] sm:text-5xl lg:text-[3.6rem]">
              Messages, replies, and orders—together.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-[#57534E] sm:text-lg">
              ReplyMate helps shop owners answer faster, review AI replies, and manage orders from one simple dashboard.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/signup" className="focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#F97316] px-5 text-sm font-bold text-white shadow-lg shadow-orange-900/10 transition hover:bg-[#EA580C]">
                Create owner account <ArrowRight size={16} />
              </Link>
              <Link href="/dashboard" className="focus-ring inline-flex h-11 items-center justify-center rounded-xl border border-[#FED7AA] bg-white px-5 text-sm font-bold transition hover:bg-[#FFEDD5]">
                Explore features
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[#57534E]">
              <span className="flex items-center gap-1.5"><Check size={15} className="text-[#EA580C]" />Free demo</span>
              <span className="flex items-center gap-1.5"><Check size={15} className="text-[#EA580C]" />No Meta setup needed</span>
              <span className="flex items-center gap-1.5"><Check size={15} className="text-[#EA580C]" />Owner stays in control</span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-lg">
            <div className="absolute -inset-3 rounded-[1.75rem] bg-[#F97316]/10" />
            <div className="relative overflow-hidden rounded-3xl border border-[#FDBA74] bg-white shadow-[0_24px_70px_rgba(120,53,15,0.14)]">
              <div className="flex items-center justify-between border-b border-[#FFEDD5] px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#171717] text-white"><Bot size={17} /></div>
                  <div><p className="text-sm font-black">AI reply review</p><p className="mt-0.5 text-[11px] text-[#78716C]">New customer message</p></div>
                </div>
                <span className="rounded-full bg-[#FFEDD5] px-2.5 py-1 text-[10px] font-bold text-[#C2410C]">Needs approval</span>
              </div>
              <div className="space-y-3 bg-[#FFFDF9] p-5">
                <div className="max-w-[82%] rounded-2xl rounded-tl-sm border border-[#FED7AA] bg-white px-4 py-3 text-sm leading-6">
                  Is the black hoodie available in large?
                </div>
                <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-[#171717] px-4 py-3 text-sm leading-6 text-white">
                  Yes, the black hoodie is available in large. Eight items are currently in stock.
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  {[["Intent", "Stock"], ["Tone", "Friendly"], ["Confidence", "94%"]].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-[#FFEDD5] px-2 py-2.5">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-[#78716C]">{label}</p>
                      <p className="mt-1 text-xs font-black">{value}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-[#FFEDD5] p-4">
                <button className="focus-ring h-10 rounded-xl bg-[#F97316] text-xs font-bold text-white transition hover:bg-[#EA580C]">Approve reply</button>
                <button className="focus-ring h-10 rounded-xl border border-[#FED7AA] bg-white text-xs font-bold transition hover:bg-[#FFF7ED]">Edit draft</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#EA580C]">Core features</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Everything you need. Nothing you do not.</h2>
          </div>
          <Link href="/dashboard" className="focus-ring inline-flex w-fit items-center gap-1.5 rounded-lg text-sm font-bold text-[#C2410C] hover:underline">
            View the dashboard <ArrowRight size={15} />
          </Link>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {features.map((feature) => (
            <article key={feature.title} className="rounded-2xl border border-[#FED7AA] bg-white p-5">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#FFEDD5] text-[#EA580C]"><feature.icon size={19} /></div>
              <h3 className="mt-4 text-base font-black">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-[#57534E]">{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="px-4 pb-14 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-3xl bg-[#171717] px-6 py-8 text-white sm:flex-row sm:items-center sm:px-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#FDBA74]">Owner access</p>
            <h2 className="mt-2 text-2xl font-black">Ready to set up your shop?</h2>
            <p className="mt-2 text-sm text-[#D6D3D1]">Create an owner account, or log in if you are already registered.</p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Link href="/login" className="focus-ring inline-flex h-11 items-center justify-center rounded-xl border border-white/20 px-5 text-sm font-bold transition hover:bg-white/10">Log in</Link>
            <Link href="/signup" className="focus-ring inline-flex h-11 items-center justify-center rounded-xl bg-[#F97316] px-5 text-sm font-bold transition hover:bg-[#EA580C]">Register now</Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#FED7AA] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <Brand />
          <p className="text-xs text-[#78716C]">Demo workspace · No real customer or payment data</p>
        </div>
      </footer>
    </main>
  );
}
