"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Archive, Boxes, Check, Edit3, Grid2X2, List, Loader2,
  PackagePlus, Plus, RefreshCw, RotateCcw, Search, Sparkles, Trash2, X,
} from "lucide-react";
import { api, ApiError, type ProductsSource } from "@/lib/api/client";
import type { ProductInput, ProductUpdateInput, VariantCreateInput } from "@/lib/catalog";
import type { Product, ProductCatalogStatus, ProductVariant } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

type VariantDraft = {
  id: string;
  sku: string;
  colour: string;
  size: string;
  price: string;
  stock: string;
};

type FormState = {
  name: string;
  image: string;
  price: string;
  description: string;
  category: string;
  catalogStatus: ProductCatalogStatus;
};

const emptyForm: FormState = {
  name: "",
  image: "",
  price: "",
  description: "",
  category: "T-shirt",
  catalogStatus: "active",
};

const emptyVariantDraft = (): VariantDraft => ({
  id: `draft-${Math.random().toString(36).slice(2, 9)}`,
  sku: "",
  colour: "",
  size: "",
  price: "",
  stock: "0",
});

const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Please try again.";

function toVariantDraft(variant: ProductVariant): VariantDraft {
  return {
    id: variant.id,
    sku: variant.sku,
    colour: variant.colour,
    size: variant.size,
    price: variant.price === null || variant.price === undefined ? "" : String(variant.price),
    stock: String(variant.stock),
  };
}

function parseOptionalPrice(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return Number(trimmed);
}

function ProductImage({ product, className }: { product: Product; className: string }) {
  if (!product.image) return <span className={className}>{product.emoji}</span>;
  // Owner-supplied URLs from arbitrary hosts, so next/image remotePatterns can't be enumerated.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={product.image} alt={product.name} className="h-full w-full object-cover" />;
}

function catalogStatusLabel(status?: ProductCatalogStatus): string {
  if (status === "archived") return "Archived";
  if (status === "inactive") return "Inactive";
  return "Active";
}

function variantLabel(variant: ProductVariant): string {
  const parts = [variant.colour, variant.size].filter(Boolean);
  return parts.length ? parts.join(" · ") : variant.sku;
}

export function ProductManager({ initialQuery = "" }: { initialQuery?: string }) {
  const [items, setItems] = useState<Product[]>([]);
  const [dataSource, setDataSource] = useState<ProductsSource>("supabase");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [semanticSearching, setSemanticSearching] = useState(Boolean(initialQuery));
  const [semanticQuery, setSemanticQuery] = useState<string | null>(null);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticMatches, setSemanticMatches] = useState<Array<{ product: Product; similarity: number }> | null>(null);
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState<"all" | ProductCatalogStatus>("all");
  const [stockFilter, setStockFilter] = useState<"all" | "in_stock" | "low_stock" | "out_of_stock">("all");
  const [view, setView] = useState<"grid" | "list">("grid");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [initialVariants, setInitialVariants] = useState<VariantDraft[]>([]);
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([]);
  const [newVariant, setNewVariant] = useState<VariantDraft>(emptyVariantDraft);
  const [saving, setSaving] = useState(false);
  const [variantBusyId, setVariantBusyId] = useState<string | null>(null);
  const [addingVariant, setAddingVariant] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const fetchItems = useCallback(
    () =>
      api.products
        .listWithSource({ includeArchived: true })
        .then(({ products, source }) => {
          setItems(products);
          setDataSource(source);
          setLoadError(null);
        })
        .catch((error: unknown) => setLoadError(errorMessage(error)))
        .finally(() => setLoading(false)),
    [],
  );

  const runSemanticSearch = useCallback(async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setSemanticQuery(null);
      setSemanticMatches(null);
      setSemanticError(null);
      return;
    }
    setSemanticSearching(true);
    setSemanticError(null);
    try {
      const result = await api.products.search(trimmed, 12);
      setSemanticQuery(trimmed);
      setSemanticMatches(result.matches);
    } catch (error) {
      setSemanticQuery(trimmed);
      setSemanticMatches([]);
      setSemanticError(errorMessage(error));
    } finally {
      setSemanticSearching(false);
    }
  }, []);

  const clearSemanticSearch = () => {
    setQuery("");
    setSemanticQuery(null);
    setSemanticMatches(null);
    setSemanticError(null);
  };

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  useEffect(() => {
    const trimmed = initialQuery.trim();
    if (!trimmed) return;
    let active = true;
    api.products
      .search(trimmed, 12)
      .then(result => {
        if (!active) return;
        setSemanticQuery(trimmed);
        setSemanticMatches(result.matches);
        setSemanticError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setSemanticQuery(trimmed);
        setSemanticMatches([]);
        setSemanticError(errorMessage(error));
      })
      .finally(() => {
        if (active) setSemanticSearching(false);
      });
    return () => {
      active = false;
    };
  }, [initialQuery]);

  const load = () => {
    setLoading(true);
    setLoadError(null);
    void fetchItems();
  };

  const editingProduct = useMemo(
    () => (editingId ? items.find(item => item.id === editingId) ?? null : null),
    [items, editingId],
  );
  const isArchived = editingProduct?.catalogStatus === "archived";

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(items.map(item => item.category).filter(Boolean)))],
    [items],
  );

  const similarityById = useMemo(
    () => new Map((semanticMatches ?? []).map(entry => [entry.product.id, entry.similarity])),
    [semanticMatches],
  );

  const filtered = useMemo(() => {
    if (semanticMatches !== null) {
      return semanticMatches
        .map(entry => entry.product)
        .filter(item => {
          const catalogStatus = item.catalogStatus ?? "active";
          if (category !== "All" && item.category !== category) return false;
          if (statusFilter !== "all" && catalogStatus !== statusFilter) return false;
          if (stockFilter === "in_stock" && item.stock <= 0) return false;
          if (stockFilter === "low_stock" && item.status !== "Low stock") return false;
          if (stockFilter === "out_of_stock" && item.stock > 0) return false;
          return true;
        });
    }
    const q = query.trim().toLowerCase();
    return items.filter(item => {
      const catalogStatus = item.catalogStatus ?? "active";
      if (category !== "All" && item.category !== category) return false;
      if (statusFilter !== "all" && catalogStatus !== statusFilter) return false;
      if (stockFilter === "in_stock" && item.stock <= 0) return false;
      if (stockFilter === "low_stock" && item.status !== "Low stock") return false;
      if (stockFilter === "out_of_stock" && item.stock > 0) return false;
      if (!q) return true;
      const variantText = item.variants.map(v => `${v.sku} ${v.colour} ${v.size}`).join(" ");
      return `${item.name} ${item.category} ${item.description} ${variantText}`.toLowerCase().includes(q);
    });
  }, [items, query, category, statusFilter, stockFilter, semanticMatches]);

  const syncSingleProduct = async (id: string) => {
    const fresh = await api.products.get(id);
    setItems(current => current.map(item => (item.id === id ? fresh : item)));
    setVariantDrafts(fresh.variants.map(toVariantDraft));
    setForm({
      name: fresh.name,
      image: fresh.image ?? "",
      price: String(fresh.price),
      description: fresh.description,
      category: fresh.category,
      catalogStatus: fresh.catalogStatus ?? "active",
    });
  };

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm);
    setInitialVariants([]);
    setVariantDrafts([]);
    setNewVariant(emptyVariantDraft());
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    setModalOpen(true);
  };

  const openEdit = (item: Product) => {
    setEditingId(item.id);
    setForm({
      name: item.name,
      image: item.image ?? "",
      price: String(item.price),
      description: item.description,
      category: item.category,
      catalogStatus: item.catalogStatus ?? "active",
    });
    setInitialVariants([]);
    setVariantDrafts(item.variants.map(toVariantDraft));
    setNewVariant(emptyVariantDraft());
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    setModalOpen(true);
  };

  const saveProduct = async (event: FormEvent) => {
    event.preventDefault();
    if (isArchived) return;
    setSaving(true);
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    try {
      const parsedPrice = Number(form.price);
      if (editingId) {
        const payload: ProductUpdateInput = {
          name: form.name.trim(),
          image: form.image.trim(),
          price: parsedPrice,
          description: form.description.trim(),
          category: form.category.trim() || "Uncategorized",
          catalogStatus: form.catalogStatus,
        };
        const updated = await api.products.update(editingId, payload);
        setItems(current => current.map(item => (item.id === editingId ? updated : item)));
        setVariantDrafts(updated.variants.map(toVariantDraft));
        setFormNotice("Product saved.");
      } else {
        const variantsPayload = initialVariants
          .filter(v => v.sku.trim() || v.colour.trim() || v.size.trim())
          .map(v => ({
            sku: v.sku.trim(),
            colour: v.colour.trim(),
            size: v.size.trim(),
            stock: Number(v.stock),
            price: parseOptionalPrice(v.price),
          }));
        const payload: ProductInput = {
          name: form.name.trim(),
          image: form.image.trim(),
          price: parsedPrice,
          description: form.description.trim(),
          category: form.category.trim() || "Uncategorized",
          catalogStatus: form.catalogStatus === "archived" ? "active" : form.catalogStatus,
          variants: variantsPayload,
        };
        const created = await api.products.create(payload);
        setItems(current => [created, ...current]);
        setEditingId(created.id);
        setVariantDrafts(created.variants.map(toVariantDraft));
        setInitialVariants([]);
        setFormNotice("Product created. You can now add or edit variants below.");
      }
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const archiveCurrent = async () => {
    if (!editingId || isArchived) return;
    if (!window.confirm(`Archive "${form.name}"? Archived products stay in history and cannot be edited until restored.`)) return;
    setSaving(true);
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    try {
      const archived = await api.products.archive(editingId);
      setItems(current => current.map(item => (item.id === editingId ? archived : item)));
      setForm(current => ({ ...current, catalogStatus: "archived" }));
      setFormNotice("Product archived. Click Restore product anytime to undo.");
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const restoreCurrent = async () => {
    if (!editingId || !isArchived) return;
    if (!window.confirm(`Restore "${form.name}" to Active? You will be able to edit details, variants, and stock again.`)) return;
    setSaving(true);
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    try {
      const restored = await api.products.restore(editingId);
      setItems(current => current.map(item => (item.id === editingId ? restored : item)));
      setForm(current => ({ ...current, catalogStatus: restored.catalogStatus ?? "active" }));
      setFormNotice("Product restored to Active.");
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleAddVariant = async () => {
    if (!editingId || isArchived) return;
    setAddingVariant(true);
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    try {
      const payload: VariantCreateInput = {
        sku: newVariant.sku.trim(),
        colour: newVariant.colour.trim() || null,
        size: newVariant.size.trim() || null,
        stock: Number(newVariant.stock),
        price: parseOptionalPrice(newVariant.price),
      };
      await api.products.createVariant(editingId, payload);
      await syncSingleProduct(editingId);
      setNewVariant(emptyVariantDraft());
      setFormNotice(`Variant ${payload.sku} added.`);
    } catch (error) {
      const message = errorMessage(error);
      setFormError(message);
      setVariantError(message);
    } finally {
      setAddingVariant(false);
    }
  };

  const handleSaveVariant = async (draft: VariantDraft) => {
    if (!editingId || isArchived) return;
    const original = editingProduct?.variants.find(item => item.id === draft.id);
    if (!original) return;
    setVariantBusyId(draft.id);
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    try {
      const nextStock = Number(draft.stock);
      const nextPrice = parseOptionalPrice(draft.price);
      const onlyStockChanged =
        draft.sku.trim() === original.sku
        && draft.colour.trim() === original.colour
        && draft.size.trim() === original.size
        && nextPrice === (original.price ?? null);

      if (onlyStockChanged) {
        await api.products.updateVariantStock(editingId, draft.id, nextStock);
      } else {
        await api.products.updateVariant(editingId, draft.id, {
          sku: draft.sku.trim(),
          colour: draft.colour.trim() || null,
          size: draft.size.trim() || null,
          price: nextPrice,
          stock: nextStock,
        });
      }
      await syncSingleProduct(editingId);
      setFormNotice(`Updated variant ${draft.sku.trim()}.`);
    } catch (error) {
      const message = errorMessage(error);
      setFormError(message);
      setVariantError(message);
    } finally {
      setVariantBusyId(null);
    }
  };

  const handleRemoveVariant = async (draft: VariantDraft) => {
    if (!editingId || isArchived) return;
    if (!window.confirm(`Remove variant "${draft.sku}"?`)) return;
    setVariantBusyId(draft.id);
    setFormError(null);
    setVariantError(null);
    setFormNotice(null);
    try {
      await api.products.removeVariant(editingId, draft.id);
      await syncSingleProduct(editingId);
      setFormNotice(`Removed variant ${draft.sku}.`);
    } catch (error) {
      const message = errorMessage(error);
      setFormError(message);
      setVariantError(message);
    } finally {
      setVariantBusyId(null);
    }
  };

  const updateVariantDraft = (id: string, patch: Partial<VariantDraft>) =>
    setVariantDrafts(current => current.map(item => (item.id === id ? { ...item, ...patch } : item)));

  const updateInitialVariant = (id: string, patch: Partial<VariantDraft>) =>
    setInitialVariants(current => current.map(item => (item.id === id ? { ...item, ...patch } : item)));

  return (
    <>
      {dataSource === "mock-fallback" ? (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-2xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-3 text-xs font-semibold text-[#9A3412]">
          <AlertTriangle size={16} className="shrink-0" />
          <span>Mock fallback active: Supabase server credentials are not configured, so product changes will not persist after restart.</span>
        </div>
      ) : null}

      <Card className="mb-5 p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <form
            onSubmit={event => {
              event.preventDefault();
              void runSemanticSearch(query);
            }}
            className="flex flex-1 items-center gap-2"
          >
            <div className="relative flex-1">
              <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
              <Input
                value={query}
                onChange={event => {
                  const next = event.target.value;
                  setQuery(next);
                  if (semanticQuery !== null) {
                    setSemanticQuery(null);
                    setSemanticMatches(null);
                    setSemanticError(null);
                  }
                }}
                placeholder="Search products, Bangla/Roman Bangla, or synonyms…"
                className="pl-10 pr-8"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear product search"
                  onClick={clearSemanticSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A8A29E] hover:text-[#57534E]"
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>
            <Button type="submit" variant="secondary" disabled={semanticSearching || !query.trim()} className="shrink-0">
              {semanticSearching ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} className="text-[#EA580C]" />}
              AI Search
            </Button>
          </form>
          <Select aria-label="Filter category" value={category} onChange={event => setCategory(event.target.value)} className="lg:w-40">
            {categories.map(item => <option key={item} value={item}>{item}</option>)}
          </Select>
          <Select aria-label="Filter catalog status" value={statusFilter} onChange={event => setStatusFilter(event.target.value as "all" | ProductCatalogStatus)} className="lg:w-36">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
          </Select>
          <Select aria-label="Filter stock" value={stockFilter} onChange={event => setStockFilter(event.target.value as "all" | "in_stock" | "low_stock" | "out_of_stock")} className="lg:w-36">
            <option value="all">All stock</option>
            <option value="in_stock">In stock</option>
            <option value="low_stock">Low stock</option>
            <option value="out_of_stock">Out of stock</option>
          </Select>
          <div className="flex rounded-xl border border-[#FED7AA] bg-white p-1">
            <button aria-label="Grid view" onClick={() => setView("grid")} className={`grid h-8 w-9 place-items-center rounded-lg ${view === "grid" ? "bg-[#171717] text-white" : "text-[#78716C]"}`}><Grid2X2 size={15} /></button>
            <button aria-label="List view" onClick={() => setView("list")} className={`grid h-8 w-9 place-items-center rounded-lg ${view === "list" ? "bg-[#171717] text-white" : "text-[#78716C]"}`}><List size={16} /></button>
          </div>
          <Button onClick={openAdd} disabled={loading || !!loadError}><PackagePlus size={16} />Add product</Button>
        </div>
        {semanticQuery ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-3.5 py-2 text-xs">
            <span className="font-semibold text-[#9A3412]">
              {semanticError
                ? `AI Search failed: ${semanticError}`
                : `AI Search (pgvector): ${filtered.length} match${filtered.length === 1 ? "" : "es"} for "${semanticQuery}"`}
            </span>
            <button type="button" onClick={clearSemanticSearch} className="font-black text-[#EA580C] hover:underline">
              Show all products
            </button>
          </div>
        ) : null}
      </Card>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {[1, 2, 3].map(item => <div key={item} className="h-80 animate-pulse rounded-2xl bg-[#FFEDD5]" />)}
        </div>
      ) : loadError ? (
        <Card className="grid min-h-56 place-items-center p-8 text-center">
          <div>
            <AlertTriangle size={28} className="mx-auto text-[#EA580C]" />
            <h3 className="mt-3 font-black">Couldn&apos;t load products</h3>
            <p className="mt-1 text-sm text-[#78716C]">{loadError}</p>
            <Button variant="secondary" className="mt-4" onClick={load}><RefreshCw size={15} />Try again</Button>
          </div>
        </Card>
      ) : (
        <>
          {view === "grid" ? (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {filtered.map(item => {
                const catalogStatus = item.catalogStatus ?? "active";
                return (
                  <Card key={item.id} className={`group overflow-hidden ${catalogStatus === "archived" ? "opacity-80" : ""}`}>
                    <div className="relative grid h-40 place-items-center overflow-hidden bg-[#FFEDD5]">
                      <ProductImage product={item} className="text-7xl transition group-hover:scale-110" />
                      <div className="absolute left-4 top-4 flex flex-wrap gap-1.5">
                        <Badge tone={item.status === "Out of stock" ? "dark" : item.status === "Low stock" ? "danger" : "orange"}>{item.status}</Badge>
                        {similarityById.has(item.id) ? (
                          <Badge tone="cream">{Math.round((similarityById.get(item.id) ?? 0) * 100)}% match</Badge>
                        ) : null}
                        {catalogStatus !== "active" ? (
                          <Badge tone={catalogStatus === "archived" ? "dark" : "cream"}>{catalogStatusLabel(catalogStatus)}</Badge>
                        ) : null}
                      </div>
                      <button
                        aria-label={`Edit ${item.name}`}
                        onClick={() => openEdit(item)}
                        className="focus-ring absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-xl bg-white text-[#171717] shadow-sm"
                      >
                        <Edit3 size={15} />
                      </button>
                    </div>
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">{item.category}</p>
                          <h3 className="mt-1 font-black leading-5">{item.name}</h3>
                        </div>
                        <p className="whitespace-nowrap text-lg font-black">{formatCurrency(item.price)}</p>
                      </div>
                      {item.description ? <p className="mt-2 line-clamp-2 text-xs leading-5 text-[#57534E]">{item.description}</p> : null}
                      <div className="mt-4 border-t border-[#FFEDD5] pt-4">
                        <div className="mb-2 flex justify-between text-xs">
                          <span className="font-bold text-[#57534E]">Variants ({item.variants.length})</span>
                          <span className="text-[#78716C]">{item.stock} in stock</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {item.variants.length ? (
                            item.variants.map(variant => (
                              <span key={variant.id} title={`SKU: ${variant.sku}`} className="rounded-lg bg-[#FFF7ED] px-2 py-1 text-[10px] font-bold">
                                {variantLabel(variant)} · {variant.stock}
                                {variant.price !== null && variant.price !== undefined ? ` · ${formatCurrency(variant.price)}` : ""}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-[#78716C]">No variants yet — click Edit to add SKUs and stock.</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left">
                <thead className="bg-[#FFF7ED] text-[10px] uppercase tracking-wider text-[#78716C]">
                  <tr>
                    <th className="px-6 py-3">Product</th>
                    <th className="px-4 py-3">Base price</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Variants & SKUs</th>
                    <th className="px-4 py-3">Stock</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#FFEDD5]">
                  {filtered.map(item => {
                    const catalogStatus = item.catalogStatus ?? "active";
                    return (
                      <tr key={item.id} className="hover:bg-[#FFF7ED]">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="grid h-11 w-11 place-items-center overflow-hidden rounded-xl bg-[#FFEDD5] text-2xl">
                              <ProductImage product={item} className="" />
                            </div>
                            <div>
                              <p className="text-sm font-black">{item.name}</p>
                              <p className="text-xs text-[#78716C]">{item.category}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-sm font-black">{formatCurrency(item.price)}</td>
                        <td className="px-4 py-4">
                          <Badge tone={catalogStatus === "active" ? "orange" : catalogStatus === "archived" ? "dark" : "cream"}>
                            {catalogStatusLabel(catalogStatus)}
                          </Badge>
                        </td>
                        <td className="px-4 py-4 text-xs text-[#57534E]">
                          {item.variants.length ? item.variants.map(v => `${v.sku} (${variantLabel(v)}: ${v.stock})`).join(", ") : "No variants"}
                        </td>
                        <td className="px-4 py-4">
                          <Badge tone={item.status === "Active" ? "orange" : item.status === "Low stock" ? "danger" : "dark"}>{item.stock} units</Badge>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Button size="sm" variant="secondary" onClick={() => openEdit(item)}><Edit3 size={14} />{catalogStatus === "archived" ? "View" : "Edit"}</Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}

          {filtered.length === 0 ? (
            <Card className="grid min-h-56 place-items-center p-8 text-center">
              <div>
                <Boxes size={28} className="mx-auto text-[#EA580C]" />
                <h3 className="mt-3 font-black">{items.length ? "No matching products" : "No products yet"}</h3>
                <p className="mt-1 text-sm text-[#78716C]">
                  {items.length
                    ? "Adjust search or filters to see more products."
                    : "Add your first product and variants so your shop catalog is saved in Supabase."}
                </p>
                {!items.length ? (
                  <Button className="mt-4" onClick={openAdd}><PackagePlus size={16} />Add first product</Button>
                ) : null}
              </div>
            </Card>
          ) : null}
        </>
      )}

      {modalOpen ? (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-4">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#FFF7ED] shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-[#FED7AA] px-5 py-4">
              <div>
                <h2 className="text-lg font-black">{editingId ? (isArchived ? "Archived product" : "Edit product & inventory") : "Add product"}</h2>
                <p className="text-xs text-[#78716C]">
                  {dataSource === "mock-fallback"
                    ? "Mock fallback active: changes last until the server restarts."
                    : "Changes are saved directly to your Supabase catalog."}
                </p>
              </div>
              <button aria-label="Close modal" onClick={() => setModalOpen(false)} className="grid h-9 w-9 place-items-center rounded-xl hover:bg-[#FFEDD5]"><X size={18} /></button>
            </div>

            {formError || formNotice ? (
              <div className="shrink-0 space-y-2 border-b border-[#FED7AA] bg-[#FFF7ED] px-5 py-3">
                {formError ? (
                  <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-2.5 text-sm font-semibold text-[#9A3412]">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={16} className="shrink-0" />
                      <span>{formError}</span>
                    </div>
                    <button type="button" aria-label="Dismiss error" onClick={() => { setFormError(null); setVariantError(null); }} className="rounded-lg p-1 hover:bg-[#FED7AA]"><X size={14} /></button>
                  </div>
                ) : null}
                {formNotice ? (
                  <div role="status" className="flex items-center justify-between gap-2 rounded-xl border border-[#FED7AA] bg-white px-4 py-2.5 text-sm font-semibold text-[#171717]">
                    <div className="flex items-center gap-2">
                      <Check size={16} className="shrink-0 text-[#EA580C]" />
                      <span>{formNotice}</span>
                    </div>
                    <button type="button" aria-label="Dismiss notice" onClick={() => setFormNotice(null)} className="rounded-lg p-1 hover:bg-[#FFEDD5]"><X size={14} /></button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {isArchived ? (
                <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6D3D1] bg-white px-4 py-3 text-sm font-semibold text-[#44403C]">
                  <div className="flex items-center gap-2">
                    <Archive size={16} className="shrink-0" />
                    <span>This product is archived. Details, variants, and stock are locked.</span>
                  </div>
                  <Button type="button" size="sm" onClick={() => void restoreCurrent()} disabled={saving}>
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                    Restore product
                  </Button>
                </div>
              ) : null}

              <form onSubmit={saveProduct} className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="product-name">Product name</Label>
                  <Input id="product-name" required minLength={2} maxLength={160} disabled={isArchived} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="product-image">Image URL (optional)</Label>
                  <Input id="product-image" type="url" placeholder="https://…" disabled={isArchived} value={form.image} onChange={event => setForm({ ...form, image: event.target.value })} />
                </div>
                <div>
                  <Label htmlFor="product-price">Base price (BDT)</Label>
                  <Input id="product-price" required type="number" min="0" step="0.01" disabled={isArchived} value={form.price} onChange={event => setForm({ ...form, price: event.target.value })} />
                </div>
                <div>
                  <Label htmlFor="product-category">Category</Label>
                  <Input id="product-category" required disabled={isArchived} value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="product-status">Catalog status</Label>
                  <Select
                    id="product-status"
                    disabled={isArchived}
                    value={form.catalogStatus}
                    onChange={event => setForm({ ...form, catalogStatus: event.target.value as ProductCatalogStatus })}
                  >
                    <option value="active">Active (visible & sellable)</option>
                    <option value="inactive">Inactive (hidden from active sales)</option>
                    {isArchived ? <option value="archived">Archived</option> : null}
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="product-description">Description</Label>
                  <Textarea id="product-description" className="min-h-20" disabled={isArchived} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} />
                </div>

                {!editingId ? (
                  <div className="space-y-3 rounded-2xl border border-[#FED7AA] bg-white p-4 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-black">Initial variants (optional)</p>
                        <p className="text-xs text-[#78716C]">Add SKUs, sizes, colours, and stock now or right after saving.</p>
                      </div>
                      <Button type="button" size="sm" variant="secondary" onClick={() => setInitialVariants(current => [...current, emptyVariantDraft()])}>
                        <Plus size={14} />Add row
                      </Button>
                    </div>
                    {initialVariants.map(row => (
                      <div key={row.id} className="grid gap-2 rounded-xl border border-[#FFEDD5] bg-[#FFF7ED] p-3 sm:grid-cols-12">
                        <div className="sm:col-span-3"><Label>SKU</Label><Input required placeholder="SKU-BLK-L" value={row.sku} onChange={e => updateInitialVariant(row.id, { sku: e.target.value })} /></div>
                        <div className="sm:col-span-2"><Label>Colour</Label><Input placeholder="Black" value={row.colour} onChange={e => updateInitialVariant(row.id, { colour: e.target.value })} /></div>
                        <div className="sm:col-span-2"><Label>Size</Label><Input placeholder="L" value={row.size} onChange={e => updateInitialVariant(row.id, { size: e.target.value })} /></div>
                        <div className="sm:col-span-2"><Label>Price</Label><Input type="number" min="0" step="0.01" placeholder="Base" value={row.price} onChange={e => updateInitialVariant(row.id, { price: e.target.value })} /></div>
                        <div className="sm:col-span-2"><Label>Stock</Label><Input type="number" min="0" step="1" required value={row.stock} onChange={e => updateInitialVariant(row.id, { stock: e.target.value })} /></div>
                        <div className="flex items-end sm:col-span-1">
                          <Button type="button" size="sm" variant="ghost" aria-label="Remove row" onClick={() => setInitialVariants(current => current.filter(item => item.id !== row.id))}><Trash2 size={14} /></Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2 border-t border-[#FED7AA] pt-4 sm:col-span-2">
                  {editingId ? (
                    isArchived ? (
                      <Button type="button" onClick={() => void restoreCurrent()} disabled={saving}>
                        {saving ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
                        Restore product
                      </Button>
                    ) : (
                      <Button type="button" variant="danger" onClick={() => void archiveCurrent()} disabled={saving}>
                        <Archive size={15} />Archive product
                      </Button>
                    )
                  ) : <span />}
                  <div className="flex gap-2">
                    <Button type="button" variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>Close</Button>
                    {!isArchived ? (
                      <Button type="submit" disabled={saving}>
                        {saving ? <Loader2 size={15} className="animate-spin" /> : null}
                        {editingId ? "Save product" : "Create product"}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </form>

              {editingId ? (
                <div className="space-y-4 border-t border-[#FED7AA] pt-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-black">Variants & stock ({variantDrafts.length})</h3>
                      <p className="text-xs text-[#78716C]">Total inventory is calculated automatically from variant stock quantities.</p>
                    </div>
                    <Badge tone="orange">{editingProduct?.stock ?? 0} total units</Badge>
                  </div>

                  {variantDrafts.length ? (
                    <div className="space-y-3">
                      {variantDrafts.map(draft => {
                        const busy = variantBusyId === draft.id;
                        return (
                          <div key={draft.id} className="grid gap-2 rounded-xl border border-[#FED7AA] bg-white p-3 sm:grid-cols-12">
                            <div className="sm:col-span-3">
                              <Label htmlFor={`sku-${draft.id}`}>SKU</Label>
                              <Input id={`sku-${draft.id}`} disabled={isArchived || busy} value={draft.sku} onChange={e => updateVariantDraft(draft.id, { sku: e.target.value })} />
                            </div>
                            <div className="sm:col-span-2">
                              <Label htmlFor={`colour-${draft.id}`}>Colour</Label>
                              <Input id={`colour-${draft.id}`} disabled={isArchived || busy} value={draft.colour} onChange={e => updateVariantDraft(draft.id, { colour: e.target.value })} />
                            </div>
                            <div className="sm:col-span-2">
                              <Label htmlFor={`size-${draft.id}`}>Size</Label>
                              <Input id={`size-${draft.id}`} disabled={isArchived || busy} value={draft.size} onChange={e => updateVariantDraft(draft.id, { size: e.target.value })} />
                            </div>
                            <div className="sm:col-span-2">
                              <Label htmlFor={`price-${draft.id}`}>Price</Label>
                              <Input id={`price-${draft.id}`} type="number" min="0" step="0.01" placeholder="Base" disabled={isArchived || busy} value={draft.price} onChange={e => updateVariantDraft(draft.id, { price: e.target.value })} />
                            </div>
                            <div className="sm:col-span-3">
                              <Label htmlFor={`stock-${draft.id}`}>Stock</Label>
                              <div className="flex gap-1.5">
                                <Input id={`stock-${draft.id}`} type="number" min="0" step="1" disabled={isArchived || busy} value={draft.stock} onChange={e => updateVariantDraft(draft.id, { stock: e.target.value })} />
                                {!isArchived ? (
                                  <>
                                    <Button type="button" size="sm" onClick={() => void handleSaveVariant(draft)} disabled={busy} title="Save variant / stock">
                                      {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                                    </Button>
                                    <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${draft.sku}`} onClick={() => void handleRemoveVariant(draft)} disabled={busy}>
                                      <Trash2 size={14} />
                                    </Button>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-[#FED7AA] bg-white p-4 text-center text-xs text-[#78716C]">
                      No variants yet. Add your first SKU (e.g. Black / L) below.
                    </p>
                  )}

                  {!isArchived ? (
                    <div className="rounded-2xl border border-[#FED7AA] bg-white p-4">
                      <p className="mb-3 text-xs font-black uppercase tracking-wider text-[#EA580C]">Add new variant</p>
                      {variantError ? (
                        <div role="alert" className="mb-3 flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-3.5 py-2.5 text-xs font-semibold text-[#9A3412]">
                          <AlertTriangle size={15} className="shrink-0" />
                          <span>{variantError}</span>
                        </div>
                      ) : null}
                      <div className="grid gap-2 sm:grid-cols-12">
                        <div className="sm:col-span-3">
                          <Label htmlFor="new-variant-sku">SKU</Label>
                          <Input id="new-variant-sku" placeholder="HDY-BLK-L" value={newVariant.sku} onChange={e => setNewVariant({ ...newVariant, sku: e.target.value })} />
                        </div>
                        <div className="sm:col-span-2">
                          <Label htmlFor="new-variant-colour">Colour</Label>
                          <Input id="new-variant-colour" placeholder="Black" value={newVariant.colour} onChange={e => setNewVariant({ ...newVariant, colour: e.target.value })} />
                        </div>
                        <div className="sm:col-span-2">
                          <Label htmlFor="new-variant-size">Size</Label>
                          <Input id="new-variant-size" placeholder="L" value={newVariant.size} onChange={e => setNewVariant({ ...newVariant, size: e.target.value })} />
                        </div>
                        <div className="sm:col-span-2">
                          <Label htmlFor="new-variant-price">Price</Label>
                          <Input id="new-variant-price" type="number" min="0" step="0.01" placeholder="Base" value={newVariant.price} onChange={e => setNewVariant({ ...newVariant, price: e.target.value })} />
                        </div>
                        <div className="sm:col-span-3">
                          <Label htmlFor="new-variant-stock">Stock</Label>
                          <div className="flex gap-1.5">
                            <Input id="new-variant-stock" type="number" min="0" step="1" value={newVariant.stock} onChange={e => setNewVariant({ ...newVariant, stock: e.target.value })} />
                            <Button type="button" size="sm" onClick={() => void handleAddVariant()} disabled={addingVariant || !newVariant.sku.trim()}>
                              {addingVariant ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                              Add
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
