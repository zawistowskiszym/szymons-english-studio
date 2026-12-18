import { describe, expect, it } from "vitest";
import { lessonAfterApproval, priceInCents, meetUrlSchema, warsawDay } from "@/lib/lesson-rules";

describe("Zasady lekcji Szymona", () => {
  it("prośba nie jest lekcją, dopóki korepetytor jej nie zaakceptuje", () => {
    expect(lessonAfterApproval("pending")).toBe(false);
    expect(lessonAfterApproval("accepted")).toBe(true);
    expect(lessonAfterApproval("rejected")).toBe(false);
  });
  it("ręczna cena w złotych jest zapisywana bez utraty groszy", () => {
    expect(priceInCents("75,50")).toBe(7550);
    expect(priceInCents("0")).toBe(0);
    expect(() => priceInCents("-10")).toThrow();
    expect(() => priceInCents("75.501")).toThrow();
  });
  it("link do lekcji prowadzi wyłącznie do Google Meet", () => {
    expect(meetUrlSchema.safeParse("https://meet.google.com/abc-defg-hij").success).toBe(true);
    expect(meetUrlSchema.safeParse("https://meet.google.com.evil.test/abc-defg-hij").success).toBe(false);
  });
  it("kalendarz pokazuje polską datę także dla zapisu w UTC", () => {
    expect(warsawDay("2027-06-01T22:30:00Z")).toBe("2027-06-02");
  });
});
