"use client";

import { FormEvent, useEffect, useState } from "react";
import { CloudRain, CloudSun, MapPin, Search, Sparkles, ThermometerSun, Umbrella } from "lucide-react";
import { defaultWeather } from "@/data/mock-data";
import { api, ApiError } from "@/lib/api/client";
import type { Product } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

export function WeatherRecommender() {
  const [city, setCity] = useState("Dhaka");
  const [weather, setWeather] = useState(defaultWeather);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api.products.list().then(setProducts).catch(() => setError("Catalog could not be loaded.")); }, []);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (!city.trim()) return;
    setLoading(true);
    setError("");
    try { setWeather(await api.weather.recommend(city)); }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : "Weather recommendation failed."); }
    finally { setLoading(false); }
  };
  const recommended = products.filter(product => weather.productIds.includes(product.id));

  return <div className="space-y-5"><Card className="p-5 sm:p-6"><form onSubmit={search} className="flex flex-col gap-3 sm:flex-row sm:items-end"><div className="flex-1"><Label htmlFor="city">Bangladeshi city or location</Label><div className="relative"><MapPin size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#EA580C]" /><Input id="city" value={city} onChange={event => setCity(event.target.value)} placeholder="e.g. Dhaka, Sylhet, Rangpur" className="pl-10" /></div></div><Button type="submit" disabled={loading}><Search size={16} />{loading ? "Checking…" : "Get recommendation"}</Button></form>{error ? <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p> : null}<div className="mt-3 flex flex-wrap gap-2 text-xs text-[#78716C]"><span>Try:</span>{["Dhaka", "Chattogram", "Sylhet", "Rajshahi", "Rangpur"].map(item => <button key={item} onClick={() => setCity(item)} className="font-bold text-[#C2410C] hover:underline">{item}</button>)}</div></Card>
    <div className="grid gap-5 lg:grid-cols-[.85fr_1.15fr]"><Card className="overflow-hidden bg-[#171717] p-6 text-white"><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-[#FDBA74]">Current live weather</p><h2 className="mt-2 text-2xl font-black">{weather.city}</h2></div><div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-[#FDBA74]">{weather.chanceOfRain > 50 ? <CloudRain size={25} /> : <CloudSun size={25} />}</div></div><div className="mt-8 flex items-end gap-3"><p className="text-6xl font-black">{weather.temperature}°</p><p className="pb-2 text-sm text-[#D6D3D1]">Feels like {weather.feelsLike}°C</p></div><p className="mt-4 text-sm">{weather.condition}</p><div className="mt-6 grid grid-cols-2 gap-3"><WeatherFact icon={ThermometerSun} label="Feels-like" value={`${weather.feelsLike}°C`} /><WeatherFact icon={Umbrella} label="Rain chance" value={`${weather.chanceOfRain}%`} /></div><div className="mt-5 flex flex-wrap gap-2">{weather.tags.map(tag => <Badge key={tag} className="border-white/10 bg-white/10 text-white">{tag}</Badge>)}</div></Card>
      <Card className="p-5 sm:p-6"><div className="flex items-center gap-2"><Sparkles size={18} className="text-[#EA580C]" /><h2 className="font-black">How recommendations work</h2></div><p className="mt-3 text-sm leading-6 text-[#57534E]">Open-Meteo supplies the current temperature, apparent temperature, weather code, and rain probability. The server maps those conditions to catalog weather tags, fabric, warmth, and season.</p><div className="mt-5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-sm"><p>• Light items score higher in warm weather.</p><p>• Warm items score higher in cooler weather.</p><p>• Rain-ready tags score higher when showers are likely.</p></div></Card></div>
    <div><h2 className="mb-4 text-xl font-black">Recommended for {weather.city}</h2>{loading ? <div className="h-64 animate-pulse rounded-2xl bg-[#FFEDD5]" /> : recommended.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{recommended.map(product => <Card key={product.id} className="overflow-hidden"><div className="grid h-36 place-items-center bg-[#FFEDD5] text-6xl">{product.emoji}</div><div className="p-5"><p className="text-xs font-bold uppercase text-[#EA580C]">{product.category}</p><div className="mt-1 flex justify-between gap-3"><h3 className="font-black">{product.name}</h3><b>{formatCurrency(product.price)}</b></div><p className="mt-2 text-xs text-[#78716C]">{product.fabric} · {product.warmth}</p></div></Card>)}</div> : <Card className="p-8 text-center text-sm text-[#78716C]">No catalog item matches these conditions yet.</Card>}</div>
  </div>;
}

function WeatherFact({ icon: Icon, label, value }: { icon: typeof ThermometerSun; label: string; value: string }) {
  return <div className="rounded-xl bg-white/[0.07] p-3"><Icon size={17} className="text-[#FDBA74]" /><p className="mt-2 text-xs text-[#A8A29E]">{label}</p><p className="font-black">{value}</p></div>;
}
