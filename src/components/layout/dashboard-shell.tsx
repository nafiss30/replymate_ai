"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import {
  BarChart3, Bell, Boxes, ChevronDown, CloudSun, FileText, Inbox, Loader2, LogOut,
  LayoutDashboard, Menu, MessageCircleMore, PackageCheck, Search, Settings, ShieldCheck, ShoppingCart, Sparkles, X,
} from "lucide-react";
import { api, ApiError, clearApiClientCache } from "@/lib/api/client";
import type { Product } from "@/types";
import { cn, formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface DashboardOwnerInfo {
  name: string;
  initials: string;
  email: string;
}

export interface DashboardShopInfo {
  name: string;
  slug: string;
}

const navigation = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "AI Inbox", href: "/inbox", icon: Inbox },
  { label: "Chat simulator", href: "/simulator", icon: MessageCircleMore },
  { label: "Products", href: "/products", icon: Boxes },
  { label: "Policies", href: "/policies", icon: FileText },
  { label: "Orders", href: "/orders", icon: PackageCheck },
  { label: "Cart", href: "/cart", icon: ShoppingCart },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Weather guide", href: "/weather", icon: CloudSun },
  { label: "Settings", href: "/settings", icon: Settings },
];

function SidebarContent({ shop, onNavigate }: { shop: DashboardShopInfo; onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const logout = async () => {
    clearApiClientCache();
    await fetch("/api/auth/logout", { method: "POST" });
    onNavigate?.();
    router.replace("/login");
  };
  return (
    <div className="flex h-full flex-col bg-[#171717] text-white">
      <div className="flex h-20 items-center gap-3 border-b border-white/10 px-5">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#F97316] shadow-lg shadow-orange-950/30"><Sparkles size={21} /></div>
        <div><p className="text-lg font-black leading-none">ReplyMate</p><p className="mt-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#FDBA74]">AI Commerce Desk</p></div>
      </div>
      <div className="mx-4 mt-5 rounded-xl border border-white/10 bg-white/[0.06] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{shop.name}</p>
            <p className="mt-0.5 truncate text-xs text-[#A8A29E]">/{shop.slug}</p>
          </div>
          <ChevronDown size={16} className="shrink-0 text-[#FDBA74]" />
        </div>
      </div>
      <nav aria-label="Dashboard navigation" className="mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {navigation.map(item => {
          const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
          return (
            <Link key={item.href} href={item.href} onClick={onNavigate} className={cn("focus-ring flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition", active ? "bg-[#F97316] text-white" : "text-[#D6D3D1] hover:bg-white/[0.07] hover:text-white")}>
              <item.icon size={18} strokeWidth={2.1} />
              <span className="flex-1">{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-[#292524] px-3 py-2.5 text-xs text-[#D6D3D1]">
          <ShieldCheck size={16} className="text-[#FDBA74]" />
          <span>Supabase Auth · RLS active</span>
        </div>
        <button type="button" onClick={logout} className="focus-ring mb-3 flex w-full items-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-sm font-semibold text-[#D6D3D1] transition hover:bg-white/[0.07] hover:text-white">
          <LogOut size={16} className="text-[#FDBA74]" />Log out
        </button>
        <p className="text-[10px] uppercase tracking-wider text-[#78716C]">ReplyMate AI · v0.1</p>
      </div>
    </div>
  );
}

export function DashboardShell({
  owner,
  shop,
  children,
}: {
  owner: DashboardOwnerInfo;
  shop: DashboardShopInfo;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Array<{ product: Product; similarity: number }>>([]);
  const [lastSearchedQuery, setLastSearchedQuery] = useState("");

  const handleHeaderSearch = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchOpen(false);
      setSearchResults([]);
      setSearchError(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    setSearchOpen(true);
    setLastSearchedQuery(trimmed);
    try {
      const response = await api.products.search(trimmed, 6);
      setSearchResults(response.matches);
    } catch (error) {
      setSearchResults([]);
      setSearchError(error instanceof ApiError ? error.message : "Product search failed. Please try again.");
    } finally {
      setSearching(false);
    }
  };

  const openInProductsPage = () => {
    const trimmed = searchQuery.trim();
    setSearchOpen(false);
    router.push(trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : "/products");
  };

  return (
    <div className="min-h-screen bg-[#FFF7ED]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block"><SidebarContent shop={shop} /></aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="Close navigation overlay" className="absolute inset-0 bg-black/45" onClick={() => setMobileOpen(false)} />
          <aside className="relative h-full w-[min(85vw,288px)] shadow-2xl">
            <SidebarContent shop={shop} onNavigate={() => setMobileOpen(false)} />
            <button aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-lg bg-white/10"><X size={19} /></button>
          </aside>
        </div>
      ) : null}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[#FED7AA]/80 bg-[#FFF7ED]/95 px-4 backdrop-blur sm:px-6 lg:h-20 lg:px-8">
          <Button variant="secondary" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => { setMobileOpen(true); setNotificationsOpen(false); }}><Menu size={19} /></Button>
          <form onSubmit={handleHeaderSearch} className="relative flex max-w-lg flex-1 items-center gap-2">
            <div className="relative flex-1">
              <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
              <input
                aria-label="Search products with AI"
                value={searchQuery}
                onChange={event => {
                  setSearchQuery(event.target.value);
                  if (!event.target.value.trim()) {
                    setSearchOpen(false);
                    setSearchResults([]);
                    setSearchError(null);
                  }
                }}
                placeholder="Search products in English, Bangla, or Roman Bangla…"
                className="focus-ring h-11 w-full rounded-xl border border-[#FED7AA] bg-white pl-10 pr-8 text-sm placeholder:text-[#A8A29E]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchOpen(false);
                    setSearchResults([]);
                    setSearchError(null);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A8A29E] hover:text-[#57534E]"
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>
            <Button type="submit" size="sm" disabled={searching || !searchQuery.trim()} className="h-11 shrink-0 px-3.5">
              {searching ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              <span className="hidden sm:inline">Search</span>
            </Button>
            {searchOpen ? (
              <div className="absolute left-0 right-0 top-13 z-50 overflow-hidden rounded-2xl border border-[#FED7AA] bg-white shadow-[0_20px_55px_rgba(41,37,36,0.18)]">
                <div className="flex items-center justify-between border-b border-[#FFEDD5] px-4 py-2.5">
                  <p className="text-xs font-bold text-[#57534E]">
                    {searching ? `Searching "${lastSearchedQuery}"…` : `AI Product Search · "${lastSearchedQuery}"`}
                  </p>
                  <button type="button" aria-label="Close search results" onClick={() => setSearchOpen(false)} className="rounded-lg p-1 text-[#78716C] hover:bg-[#FFF7ED]">
                    <X size={14} />
                  </button>
                </div>
                {searching ? (
                  <div className="flex items-center gap-2 p-4 text-xs text-[#78716C]">
                    <Loader2 size={14} className="animate-spin text-[#F97316]" />Searching catalog with pgvector…
                  </div>
                ) : searchError ? (
                  <p className="p-4 text-xs font-semibold text-red-700">{searchError}</p>
                ) : searchResults.length ? (
                  <div className="max-h-72 divide-y divide-[#FFEDD5] overflow-y-auto">
                    {searchResults.map(({ product, similarity }) => (
                      <button
                        key={product.id}
                        type="button"
                        onClick={openInProductsPage}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#FFF7ED]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-[#171717]">{product.name}</p>
                          <p className="mt-0.5 truncate text-xs text-[#78716C]">
                            {product.category} · {product.stock} in stock · {Math.round(similarity * 100)}% match
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-black text-[#EA580C]">{formatCurrency(product.price)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="p-4 text-xs text-[#78716C]">No matching active products found in your shop.</p>
                )}
                <button
                  type="button"
                  onClick={openInProductsPage}
                  className="block w-full border-t border-[#FFEDD5] bg-[#FFFDF9] px-4 py-2.5 text-center text-xs font-black text-[#C2410C] hover:bg-[#FFF7ED]"
                >
                  View results in Products
                </button>
              </div>
            ) : null}
          </form>
          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <Button variant="secondary" size="icon" aria-label="Open notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen(current => !current)} className="relative">
                <Bell size={18} />
              </Button>
              {notificationsOpen ? (
                <div className="absolute right-0 top-12 z-50 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#FED7AA] bg-white shadow-[0_20px_55px_rgba(41,37,36,0.18)]">
                  <div className="flex items-center justify-between border-b border-[#FFEDD5] px-4 py-3.5">
                    <div><p className="text-sm font-black">Workspace alerts</p><p className="mt-0.5 text-[11px] text-[#78716C]">{shop.name}</p></div>
                    <button aria-label="Close notifications" onClick={() => setNotificationsOpen(false)} className="focus-ring grid h-8 w-8 place-items-center rounded-lg text-[#78716C] hover:bg-[#FFF7ED]"><X size={15} /></button>
                  </div>
                  <div className="p-4 text-xs text-[#57534E]">
                    Pending AI approvals and new customer orders appear live in your Inbox and Orders pages.
                  </div>
                  <Link href="/inbox" onClick={() => setNotificationsOpen(false)} className="focus-ring block border-t border-[#FFEDD5] bg-[#FFFDF9] px-4 py-3 text-center text-xs font-black text-[#C2410C] hover:bg-[#FFF7ED]">Open AI Inbox</Link>
                </div>
              ) : null}
            </div>
            <Link href="/dashboard" aria-label="Go to main dashboard" className="focus-ring ml-1 flex items-center gap-2 rounded-xl px-1.5 py-1 transition hover:bg-[#FFEDD5]">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#171717] text-xs font-black text-white">{owner.initials}</div>
              <div className="hidden md:block">
                <p className="text-sm font-bold leading-none">{owner.name}</p>
                <p className="mt-1 text-xs text-[#78716C]">{owner.email}</p>
              </div>
            </Link>
          </div>
        </header>
        <main className="p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
