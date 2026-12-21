import { z } from "zod";
import { listProducts, type OwnerRepoContext } from "@/lib/data/catalog-repository";
import { HttpError } from "@/lib/api/route-helpers";
import type { Product, WeatherRecommendation } from "@/types";

const citySchema = z.string().trim().min(2).max(100);
const REQUEST_TIMEOUT_MS = 10_000;

type GeocodingResponse = { results?: Array<{ name: string; admin1?: string; country?: string; latitude: number; longitude: number }> };
type ForecastResponse = {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    weather_code?: number;
  };
  hourly?: {
    time?: string[];
    precipitation_probability?: number[];
  };
};

const weatherConditions: Record<number, string> = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Foggy", 48: "Rime fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 80: "Rain showers", 81: "Rain showers", 82: "Heavy rain showers",
  95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Heavy thunderstorm with hail",
};

function weatherTags(temperature: number, rainChance: number): string[] {
  const tags = new Set<string>();
  if (temperature >= 28) ["hot", "light", "humid"].forEach(tag => tags.add(tag));
  else if (temperature <= 20) ["cold", "warm", "cozy"].forEach(tag => tags.add(tag));
  else ["mild", "medium", "versatile"].forEach(tag => tags.add(tag));
  if (rainChance >= 40) ["rainy", "rain-ready", "windy"].forEach(tag => tags.add(tag));
  else tags.add("dry");
  return [...tags];
}

function scoreProduct(product: Product, tags: string[]): number {
  const searchable = [...product.weatherTags, product.season, product.warmth, product.fabric].join(" ").toLowerCase();
  return tags.reduce((score, tag) => score + (searchable.includes(tag) ? 2 : 0), 0) + (product.stock > 0 ? 1 : -100);
}

async function fetchJson<T>(url: URL): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new HttpError(502, "Weather provider is unavailable. Please try again.");
  }
  if (!response.ok) throw new HttpError(502, "Weather provider returned an error.");
  return response.json() as Promise<T>;
}

export async function recommendForCity(rawCity: unknown, ownerCtx?: OwnerRepoContext): Promise<WeatherRecommendation> {
  const city = citySchema.parse(rawCity);
  const geocodeUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
  geocodeUrl.search = new URLSearchParams({ name: city, count: "1", language: "en", format: "json" }).toString();
  const geocode = await fetchJson<GeocodingResponse>(geocodeUrl);
  const place = geocode.results?.[0];
  if (!place) throw new HttpError(404, `No weather location found for "${city}"`);

  const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast");
  forecastUrl.search = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code",
    hourly: "precipitation_probability",
    forecast_days: "1",
    timezone: "auto",
  }).toString();
  const forecast = await fetchJson<ForecastResponse>(forecastUrl);
  const temperature = Math.round(forecast.current?.temperature_2m ?? 0);
  const feelsLike = Math.round(forecast.current?.apparent_temperature ?? temperature);
  const humidity =
    typeof forecast.current?.relative_humidity_2m === "number"
      ? Math.round(forecast.current.relative_humidity_2m)
      : undefined;

  // Use rain probability for the current + next 6 hours rather than already-passed hours of the day.
  const hourlyTimes = forecast.hourly?.time ?? [];
  const hourlyProbs = forecast.hourly?.precipitation_probability ?? [];
  const currentTimePrefix = (forecast.current?.time ?? "").slice(0, 13);
  const startIdx = currentTimePrefix ? Math.max(0, hourlyTimes.findIndex(t => t.startsWith(currentTimePrefix))) : 0;
  const upcomingProbs = hourlyProbs.slice(startIdx, startIdx + 6);
  const chanceOfRain = Math.round(Math.max(0, ...(upcomingProbs.length ? upcomingProbs : [0])));

  const tags = weatherTags(temperature, chanceOfRain);
  const products = await listProducts({}, ownerCtx);
  const productIds = products
    .map(product => ({ id: product.id, score: scoreProduct(product, tags) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(item => item.id);
  const label = [place.name, place.admin1, place.country].filter(Boolean).slice(0, 2).join(", ");

  return {
    city: label,
    temperature,
    feelsLike,
    humidity,
    condition: weatherConditions[forecast.current?.weather_code ?? -1] ?? "Current conditions",
    chanceOfRain,
    observedAt: new Date().toISOString(),
    timezone: forecast.timezone,
    tags,
    productIds,
  };
}
