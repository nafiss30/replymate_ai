"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Boxes, Edit3, Grid2X2, List, Loader2, PackagePlus, RefreshCw, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { api, ApiError, demoMode } from "@/lib/api/client";
import type { ProductInput } from "@/lib/catalog";
import type { Product, ProductVariant } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

type FormState = {
  name: string; image: string; price: string; description: string; sizes: string; colours: string; stock: string;
  category: string; fabric: string; season: string; warmth: Product["warmth"]; variants: ProductVariant[];
};

const emptyForm: FormState = { name: "", image: "", price: "", description: "", sizes: "", colours: "", stock: "0", category: "T-shirt", fabric: "", season: "All season", warmth: "Light", variants: [] };

const splitList = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);
const errorMessage = (error: unknown) => error instanceof ApiError ? error.message : "Something went wrong. Please try again.";

function ProductImage({ product, className }: { product: Product; className: string }) {
  if (!product.image) return <span className={className}>{product.emoji}</span>;
  // Owner-supplied URLs from arbitrary hosts, so next/image remotePatterns can't be enumerated.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={product.image} alt={product.name} className="h-full w-full object-cover" />;
}

export function ProductManager() {
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // State is only set after the request settles, so the initial load can run from an effect.
  const fetchItems = useCallback(() => api.products.list()
    .then(data => { setItems(data); setLoadError(null); })
    .catch((error: unknown) => setLoadError(errorMessage(error)))
    .finally(() => setLoading(false)), []);

  useEffect(() => { void fetchItems(); }, [fetchItems]);
  const load = () => { setLoading(true); setLoadError(null); void fetchItems(); };

  const filtered = useMemo(() => items.filter(item => (category === "All" || item.category === category) && `${item.name} ${item.category} ${item.fabric} ${item.description}`.toLowerCase().includes(query.toLowerCase())), [items, query, category]);
  const categories = ["All", ...Array.from(new Set(items.map(item => item.category)))];
  const hasVariants = form.variants.length > 0;

  const openAdd = () => { setEditingId(null); setForm(emptyForm); setFormError(null); setModalOpen(true); };
  const openEdit = (item: Product) => {
    setEditingId(item.id);
    setForm({ name: item.name, image: item.image ?? "", price: String(item.price), description: item.description, sizes: item.sizes.join(", "), colours: item.colours.join(", "), stock: String(item.stock), category: item.category, fabric: item.fabric, season: item.season, warmth: item.warmth, variants: item.variants });
    setFormError(null);
    setModalOpen(true);
  };
  const setVariantStock = (id: string, stock: string) => setForm(current => ({ ...current, variants: current.variants.map(variant => variant.id === id ? { ...variant, stock: Math.max(0, Math.floor(Number(stock) || 0)) } : variant) }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim() || form.price === "") return;
    const payload: ProductInput = {
      name: form.name, image: form.image.trim(), price: Number(form.price), description: form.description,
      category: form.category, fabric: form.fabric, season: form.season, warmth: form.warmth,
      sizes: splitList(form.sizes), colours: splitList(form.colours), stock: Number(form.stock) || 0, variants: form.variants,
    };
    if (!editingId) payload.weatherTags = [form.warmth.toLowerCase(), form.season.toLowerCase()];
    setSaving(true);
    setFormError(null);
    try {
      if (editingId) {
        const updated = await api.products.update(editingId, payload);
        setItems(current => current.map(item => item.id === editingId ? updated : item));
      } else {
        const created = await api.products.create(payload);
        setItems(current => [created, ...current]);
      }
      setModalOpen(false);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editingId || !window.confirm(`Delete "${form.name}"? The AI will no longer be able to reference it.`)) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.products.remove(editingId);
      setItems(current => current.filter(item => item.id !== editingId));
      setModalOpen(false);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card className="mb-5 p-3 sm:p-4"><div className="flex flex-col gap-3 lg:flex-row lg:items-center"><div className="relative flex-1"><Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" /><Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search products, fabric, or category…" className="pl-10" /></div><Select aria-label="Filter category" value={category} onChange={event => setCategory(event.target.value)} className="lg:w-48">{categories.map(item => <option key={item}>{item}</option>)}</Select><Button variant="secondary"><SlidersHorizontal size={16} />Stock filter</Button><div className="flex rounded-xl border border-[#FED7AA] bg-white p-1"><button aria-label="Grid view" onClick={() => setView("grid")} className={`grid h-8 w-9 place-items-center rounded-lg ${view === "grid" ? "bg-[#171717] text-white" : "text-[#78716C]"}`}><Grid2X2 size={15} /></button><button aria-label="List view" onClick={() => setView("list")} className={`grid h-8 w-9 place-items-center rounded-lg ${view === "list" ? "bg-[#171717] text-white" : "text-[#78716C]"}`}><List size={16} /></button></div><Button onClick={openAdd} disabled={loading || !!loadError}><PackagePlus size={16} />Add product</Button></div></Card>

      {loading ? <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{[1, 2, 3].map(item => <div key={item} className="h-80 animate-pulse rounded-2xl bg-[#FFEDD5]" />)}</div>
      : loadError ? <Card className="grid min-h-56 place-items-center p-8 text-center"><div><AlertTriangle size={28} className="mx-auto text-[#EA580C]" /><h3 className="mt-3 font-black">Couldn&apos;t load products</h3><p className="mt-1 text-sm text-[#78716C]">{loadError}</p><Button variant="secondary" className="mt-4" onClick={load}><RefreshCw size={15} />Try again</Button></div></Card>
      : <>
        {view === "grid" ? <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{filtered.map(item => <Card key={item.id} className="group overflow-hidden"><div className="relative grid h-40 place-items-center overflow-hidden bg-[#FFEDD5]"><ProductImage product={item} className="text-7xl transition group-hover:scale-110" /><Badge tone={item.status === "Out of stock" ? "dark" : item.status === "Low stock" ? "danger" : "orange"} className="absolute left-4 top-4">{item.status}</Badge><button aria-label={`Edit ${item.name}`} onClick={() => openEdit(item)} className="focus-ring absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-xl bg-white text-[#171717] shadow-sm"><Edit3 size={15} /></button></div><div className="p-5"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">{item.category}</p><h3 className="mt-1 font-black leading-5">{item.name}</h3></div><p className="whitespace-nowrap text-lg font-black">{formatCurrency(item.price)}</p></div>{item.description ? <p className="mt-2 line-clamp-2 text-xs leading-5 text-[#57534E]">{item.description}</p> : null}<p className="mt-3 text-xs leading-5 text-[#78716C]">{item.fabric || "Fabric not set"} · {item.season} · {item.warmth}</p><div className="mt-4 flex flex-wrap gap-1.5">{item.weatherTags.map(tag => <Badge key={tag}>{tag}</Badge>)}</div><div className="mt-4 border-t border-[#FFEDD5] pt-4"><div className="mb-2 flex justify-between text-xs"><span className="font-bold text-[#57534E]">{item.variants.length ? "Variants" : "Sizes & colours"}</span><span className="text-[#78716C]">{item.stock} in stock</span></div><div className="flex flex-wrap gap-1.5">{item.variants.length ? item.variants.map(variant => <span key={variant.id} title={variant.sku} className="rounded-lg bg-[#FFF7ED] px-2 py-1 text-[10px] font-bold">{variant.colour} · {variant.size} · {variant.stock}</span>) : [...item.sizes, ...item.colours].map(value => <span key={value} className="rounded-lg bg-[#FFF7ED] px-2 py-1 text-[10px] font-bold">{value}</span>)}</div></div></div></Card>)}</div> : <Card className="overflow-x-auto"><table className="w-full min-w-[850px] text-left"><thead className="bg-[#FFF7ED] text-[10px] uppercase tracking-wider text-[#78716C]"><tr><th className="px-6 py-3">Product</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Fabric / season</th><th className="px-4 py-3">Sizes / colours</th><th className="px-4 py-3">Stock</th><th className="px-6 py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-[#FFEDD5]">{filtered.map(item => <tr key={item.id} className="hover:bg-[#FFF7ED]"><td className="px-6 py-4"><div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center overflow-hidden rounded-xl bg-[#FFEDD5] text-2xl"><ProductImage product={item} className="" /></div><div><p className="text-sm font-black">{item.name}</p><p className="text-xs text-[#78716C]">{item.category}</p></div></div></td><td className="px-4 py-4 text-sm font-black">{formatCurrency(item.price)}</td><td className="px-4 py-4 text-xs text-[#57534E]">{item.fabric}<br />{item.season}</td><td className="px-4 py-4 text-xs">{item.sizes.join(", ") || "—"}<br /><span className="text-[#78716C]">{item.colours.join(", ") || "—"}</span></td><td className="px-4 py-4"><Badge tone={item.status === "Active" ? "orange" : "danger"}>{item.stock} units</Badge></td><td className="px-6 py-4 text-right"><Button size="sm" variant="secondary" onClick={() => openEdit(item)}><Edit3 size={14} />Edit</Button></td></tr>)}</tbody></table></Card>}
        {filtered.length === 0 ? <Card className="grid min-h-56 place-items-center p-8 text-center"><div><Boxes size={28} className="mx-auto text-[#EA580C]" /><h3 className="mt-3 font-black">{items.length ? "No matching products" : "No products yet"}</h3><p className="mt-1 text-sm text-[#78716C]">{items.length ? "Adjust search or filters to see more products." : "Add your first product so the AI can answer price and stock questions."}</p></div></Card> : null}
      </>}

      {modalOpen ? <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-4"><div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#FFF7ED] shadow-2xl"><div className="flex items-center justify-between border-b border-[#FED7AA] px-5 py-4"><div><h2 className="text-lg font-black">{editingId ? "Edit product" : "Add product"}</h2><p className="text-xs text-[#78716C]">{demoMode ? "Demo mode: changes last until you reload the page." : "Changes are saved to the shop catalog."}</p></div><button aria-label="Close modal" onClick={() => setModalOpen(false)} className="grid h-9 w-9 place-items-center rounded-xl hover:bg-[#FFEDD5]"><X size={18} /></button></div><form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2">
        {formError ? <div role="alert" className="flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#9A3412] sm:col-span-2"><AlertTriangle size={16} />{formError}</div> : null}
        <div className="sm:col-span-2"><Label htmlFor="product-name">Product name</Label><Input id="product-name" required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor="product-image">Image URL</Label><Input id="product-image" type="url" placeholder="https://…" value={form.image} onChange={event => setForm({ ...form, image: event.target.value })} /></div>
        <div><Label htmlFor="product-price">Price (BDT)</Label><Input id="product-price" required type="number" min="0" value={form.price} onChange={event => setForm({ ...form, price: event.target.value })} /></div>
        <div><Label htmlFor="product-category">Category</Label><Input id="product-category" value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor="product-description">Description</Label><Textarea id="product-description" className="min-h-20" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></div>
        {hasVariants ? <div className="sm:col-span-2"><Label>Stock per variant</Label><p className="-mt-1 mb-2 text-xs text-[#78716C]">Total stock, sizes, and colours are calculated from these variants.</p><div className="grid gap-2 sm:grid-cols-2">{form.variants.map(variant => <label key={variant.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#FED7AA] bg-white px-3 py-2 text-xs font-bold">{variant.colour} · {variant.size}<Input aria-label={`Stock for ${variant.colour} ${variant.size}`} type="number" min="0" value={variant.stock} onChange={event => setVariantStock(variant.id, event.target.value)} className="h-9 w-20" /></label>)}</div></div> : <>
          <div><Label htmlFor="product-sizes">Sizes</Label><Input id="product-sizes" placeholder="S, M, L, XL" value={form.sizes} onChange={event => setForm({ ...form, sizes: event.target.value })} /></div>
          <div><Label htmlFor="product-colours">Colours</Label><Input id="product-colours" placeholder="Black, White" value={form.colours} onChange={event => setForm({ ...form, colours: event.target.value })} /></div>
          <div><Label htmlFor="product-stock">Stock (units)</Label><Input id="product-stock" type="number" min="0" step="1" value={form.stock} onChange={event => setForm({ ...form, stock: event.target.value })} /></div>
        </>}
        <div className={hasVariants ? "sm:col-span-2" : ""}><Label htmlFor="product-fabric">Fabric</Label><Input id="product-fabric" value={form.fabric} onChange={event => setForm({ ...form, fabric: event.target.value })} /></div>
        <div><Label htmlFor="product-season">Season</Label><Select id="product-season" value={form.season} onChange={event => setForm({ ...form, season: event.target.value })}><option>Summer</option><option>Winter</option><option>Monsoon</option><option>All season</option></Select></div>
        <div><Label htmlFor="product-warmth">Warmth</Label><Select id="product-warmth" value={form.warmth} onChange={event => setForm({ ...form, warmth: event.target.value as Product["warmth"] })}><option>Light</option><option>Medium</option><option>Warm</option></Select></div>
        <div className="flex items-center justify-between gap-2 border-t border-[#FED7AA] pt-4 sm:col-span-2">{editingId ? <Button variant="danger" onClick={() => void remove()} disabled={saving}><Trash2 size={15} />Delete</Button> : <span />}<div className="flex gap-2"><Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? <Loader2 size={15} className="animate-spin" /> : null}{editingId ? "Save changes" : "Add product"}</Button></div></div>
      </form></div></div> : null}
    </>
  );
}
