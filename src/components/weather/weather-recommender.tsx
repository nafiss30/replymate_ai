"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { CloudRain, CloudSun, Clock, Droplets, MapPin, RefreshCw, Search, Sparkles, ThermometerSun, Umbrella } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Product, WeatherRecommendation } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { formatBdDateTime, formatCurrency } from "@/lib/utils";

const QUICK_CITIES = ["Dhaka", "Chattogram", "Sylhet", "Rajshahi", "Rangpur"] as const;

export function WeatherRecommender() {
  const [city, setCity] = useState("Dhaka");
  const [weather, setWeather] = useState<WeatherRecommendation | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchCityWeather = useCallback(async (targetCity: string) => {
    const trimmed = targetCity.trim();
    if (!trimmed) return;
    setLoading(true);
    setError("");
    try {
      const result = await api.weather.recommend(trimmed);
      setWeather(result);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Live weather could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.products.list(), api.weather.recommend("Dhaka")])
      .then(([productsRes, weatherRes]) => {
        if (!active) return;
        if (productsRes.status === "fulfilled") setProducts(productsRes.value);
        else setError("Catalog could not be loaded.");

        if (weatherRes.status === "fulfilled") setWeather(weatherRes.value);
        else setError("Live weather could not be loaded right now.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    await fetchCityWeather(city);
  };

  const selectQuickCity = (targetCity: string) => {
    setCity(targetCity);
    void fetchCityWeather(targetCity);
  };

  const recommended = weather
    ? weather.productIds
        .map(id => products.find(product => product.id === id))
        .filter((product): product is Product => Boolean(product))
    : [];

  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <form onSubmit={search} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label htmlFor="city">Bangladeshi city or location</Label>
            <div className="relative">
              <MapPin size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#EA580C]" />
              <Input
                id="city"
                value={city}
                onChange={event => setCity(event.target.value)}
                placeholder="e.g. Dhaka, Sylhet, Rangpur"
                className="pl-10"
              />
            </div>
          </div>
          <Button type="submit" disabled={loading}>
            <Search size={16} />
            {loading ? "Checking…" : "Get live weather"}
          </Button>
          {weather ? (
            <Button type="button" variant="secondary" disabled={loading} onClick={() => void fetchCityWeather(city)}>
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              Refresh
            </Button>
          ) : null}
        </form>
        {error ? <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p> : null}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
          <span>Try:</span>
          {QUICK_CITIES.map(item => (
            <button
              key={item}
              type="button"
              onClick={() => selectQuickCity(item)}
              className="rounded-lg bg-[#FFF7ED] px-2.5 py-1 font-bold text-[#C2410C] transition hover:bg-[#FFEDD5]"
            >
              {item}
            </button>
          ))}
        </div>
      </Card>

      {loading && !weather ? (
        <div className="grid gap-5 lg:grid-cols-[.85fr_1.15fr]">
          <div className="h-72 animate-pulse rounded-2xl bg-[#292524]/90" />
          <div className="h-72 animate-pulse rounded-2xl bg-[#FFEDD5]" />
        </div>
      ) : weather ? (
        <div className="grid gap-5 lg:grid-cols-[.85fr_1.15fr]">
          <Card className="overflow-hidden bg-[#171717] p-6 text-white">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[.2em] text-[#FDBA74]">Current live weather</p>
                <h2 className="mt-2 text-2xl font-black">{weather.city}</h2>
                {weather.observedAt ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#A8A29E]">
                    <Clock size={12} className="text-[#FDBA74]" />
                    Updated {formatBdDateTime(weather.observedAt)} (BST)
                  </p>
                ) : null}
              </div>
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-[#FDBA74]">
                {weather.chanceOfRain > 50 ? <CloudRain size={25} /> : <CloudSun size={25} />}
              </div>
            </div>
            <div className="mt-7 flex items-end gap-3">
              <p className="text-6xl font-black">{weather.temperature}°</p>
              <p className="pb-2 text-sm text-[#D6D3D1]">Feels like {weather.feelsLike}°C</p>
            </div>
            <p className="mt-3 text-sm">{weather.condition}</p>
            <div className="mt-6 grid grid-cols-3 gap-2.5">
              <WeatherFact icon={ThermometerSun} label="Feels-like" value={`${weather.feelsLike}°C`} />
              <WeatherFact icon={Umbrella} label="Next 6h rain" value={`${weather.chanceOfRain}%`} />
              <WeatherFact icon={Droplets} label="Humidity" value={weather.humidity !== undefined ? `${weather.humidity}%` : "—"} />
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {weather.tags.map(tag => (
                <Badge key={tag} className="border-white/10 bg-white/10 text-white">{tag}</Badge>
              ))}
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-[#EA580C]" />
              <h2 className="font-black">How recommendations work</h2>
            </div>
            <p className="mt-3 text-sm leading-6 text-[#57534E]">
              Live readings come directly from Open-Meteo for the selected city (temperature, feels-like, humidity, and next-6-hour rain probability). The server matches those conditions against your shop&apos;s active in-stock products in Supabase.
            </p>
            <div className="mt-5 space-y-1.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-sm">
              <p>• <b>28°C+ (Warm / Summer):</b> Light cotton &amp; breathable summer items rank first.</p>
              <p>• <b>20°C or below (Cool / Winter):</b> Warm hoodies, jackets &amp; fleece items rank first.</p>
              <p>• <b>40%+ rain chance:</b> Rain-ready &amp; windbreaker items get boosted.</p>
              <p>• <b>Out-of-stock items</b> are automatically excluded.</p>
            </div>
          </Card>
        </div>
      ) : null}

      {weather ? (
        <div>
          <h2 className="mb-4 text-xl font-black">Recommended for {weather.city}</h2>
          {loading ? (
            <div className="h-64 animate-pulse rounded-2xl bg-[#FFEDD5]" />
          ) : recommended.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {recommended.map(product => (
                <Card key={product.id} className="overflow-hidden">
                  <div className="grid h-36 place-items-center bg-[#FFEDD5] text-6xl">{product.emoji}</div>
                  <div className="p-5">
                    <p className="text-xs font-bold uppercase text-[#EA580C]">{product.category}</p>
                    <div className="mt-1 flex justify-between gap-3">
                      <h3 className="font-black">{product.name}</h3>
                      <b>{formatCurrency(product.price)}</b>
                    </div>
                    <p className="mt-2 text-xs text-[#78716C]">
                      {[product.season, product.warmth, product.fabric, `${product.stock} in stock`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="p-8 text-center text-sm text-[#78716C]">
              No active in-stock products in your shop match these weather conditions yet.
            </Card>
          )}
        </div>
      ) : null}
    </div>
  );
}

function WeatherFact({ icon: Icon, label, value }: { icon: typeof ThermometerSun; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/[0.07] p-3">
      <Icon size={17} className="text-[#FDBA74]" />
      <p className="mt-2 text-[11px] text-[#A8A29E]">{label}</p>
      <p className="font-black">{value}</p>
    </div>
  );
}
