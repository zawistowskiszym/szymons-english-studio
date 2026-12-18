import { z } from "zod";

export const meetUrlSchema = z.string().regex(/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/, "Wpisz poprawny link Google Meet");
export function priceInCents(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) throw new Error("Podaj cenę z maksymalnie dwoma miejscami po przecinku");
  const cents = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(cents) || cents > 10000000) throw new Error("Cena jest zbyt wysoka");
  return cents;
}
export const money = (cents: number) => new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" }).format(cents / 100);
export const lessonTime = (value: string) => new Date(value).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
export const bookingStatus = (status: string) => ({ pending: "Czeka na akceptację", accepted: "Zaakceptowano", rejected: "Odrzucono", cancelled: "Wycofano" })[status as "pending" | "accepted" | "rejected" | "cancelled"] ?? status;
export function lessonAfterApproval(status: string): boolean { return status === "accepted"; }
export function warsawDay(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function localDay(value: Date) { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`; }
