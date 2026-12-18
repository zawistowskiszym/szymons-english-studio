import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { pl } from "date-fns/locale";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { bookingStatus, lessonTime, localDay, meetUrlSchema, money, priceInCents, warsawDay } from "@/lib/lesson-rules";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function useLessonAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (work: () => PromiseLike<{ error: { message: string } | null }>) => { const { error } = await work(); if (error) throw new Error(error.message); },
    onSuccess: () => { for (const key of ["panel-lessons", "lessons", "open-slots", "booking-requests", "billing-summary", "billing-lessons"]) void qc.invalidateQueries({ queryKey: [key] }); toast.success("Zapisano"); },
    onError: (error) => toast.error(error.message),
  });
}
function DateTimeFields({ prefix }: { prefix: string }) {
  const [date, setDate] = useState<Date>();
  return <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2"><div className="min-w-0"><Label htmlFor={`${prefix}-date`}>Data</Label><Popover><PopoverTrigger asChild><Button id={`${prefix}-date`} type="button" variant="outline" className="w-full justify-start">{date ? date.toLocaleDateString("pl-PL") : "Wybierz datę"}</Button></PopoverTrigger><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" locale={pl} selected={date} onSelect={setDate} className="pointer-events-auto" /></PopoverContent></Popover><input type="hidden" name="when" value={date ? localDay(date) : ""} /></div><div><Label htmlFor={`${prefix}-time`}>Godzina</Label><Input id={`${prefix}-time`} name="time" type="time" required /></div></div>;
}
function LessonForms({ students }: { students: Tables<"profiles">[] }) {
  const action = useLessonAction();
  const [reset, setReset] = useState(0);
  const [kind, setKind] = useState("slot");
  return <form key={reset} className="space-y-3 rounded-xl border bg-card p-5" onSubmit={(e) => {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
    try {
      if (!f.get("when")) throw new Error("Wybierz datę");
      const start = `${String(f.get("when"))}T${String(f.get("time"))}:00`;
      const price = priceInCents(String(f.get("price")));
      if (kind === "slot") action.mutate(() => supabase.rpc("add_availability_slot", { p_start: start, p_duration: Number(f.get("duration")), p_price_cents: price }), { onSuccess: () => setReset((r) => r + 1) });
      else {
        const meet = String(f.get("meet")).trim();
        if (meet) meetUrlSchema.parse(meet);
        action.mutate(() => supabase.rpc("create_lesson_series", { p_student_id: String(f.get("student")), p_start: start, p_duration: Number(f.get("duration")), p_count: Number(f.get("count")), p_price_cents: price, p_topic: String(f.get("topic")), ...(meet ? { p_meet_url: meet } : {}) }), { onSuccess: () => setReset((r) => r + 1) });
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : "Sprawdź dane"); }
  }}>
    <h3 className="text-xl">Zaplanuj lekcje</h3><p className="text-xs text-muted-foreground">Wszystkie godziny według czasu w Polsce.</p>
    <div><Label htmlFor="lesson-kind">Rodzaj terminu</Label><select id="lesson-kind" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value)}><option value="slot">Wolny termin do zapisów</option><option value="lesson">Lekcja lub stała seria</option></select></div>
    {kind === "lesson" && <div><Label htmlFor="series-student">Uczeń</Label><select id="series-student" name="student" required className="h-10 w-full rounded-md border bg-background px-2 text-sm"><option value="">Wybierz ucznia…</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name || s.email}</option>)}</select></div>}
    <DateTimeFields prefix="plan" />
    <div className="grid grid-cols-2 gap-2"><div><Label htmlFor="plan-duration">Czas (min)</Label><Input id="plan-duration" name="duration" type="number" min={15} max={240} defaultValue={60} required /></div><div><Label htmlFor="plan-price">Cena lekcji (zł)</Label><Input id="plan-price" name="price" inputMode="decimal" placeholder="Podaj cenę" required /></div></div>
    {kind === "lesson" && <><div><Label htmlFor="plan-count">Liczba lekcji co tydzień</Label><Input id="plan-count" name="count" type="number" min={1} max={52} defaultValue={1} required /><p className="mt-1 text-xs text-muted-foreground">1 = pojedyncza lekcja. Cała seria zapisuje się tylko wtedy, gdy wszystkie terminy są wolne.</p></div><div><Label htmlFor="plan-topic">Temat</Label><Input id="plan-topic" name="topic" /></div><div><Label htmlFor="plan-meet">Link Google Meet (opcjonalnie)</Label><Input id="plan-meet" name="meet" type="url" placeholder="https://meet.google.com/…" /><p className="mt-1 text-xs text-muted-foreground">Automatyczne tworzenie Meet nie jest połączone. Wklej istniejący link.</p></div></>}
    <Button className="w-full" disabled={action.isPending}>{action.isPending ? "Zapisywanie…" : kind === "slot" ? "Udostępnij termin" : "Zapisz lekcje"}</Button>
  </form>;
}

export function LessonCalendar({ tutor, students = [] }: { tutor: boolean; students?: Tables<"profiles">[] }) {
  const [month, setMonth] = useState(() => new Date());
  const [day, setDay] = useState<Date>();
  const action = useLessonAction();
  const name = (id: string) => students.find((s) => s.id === id)?.full_name || "Uczeń";
  const start = new Date(Date.UTC(month.getFullYear(), month.getMonth(), 0)).toISOString();
  const end = new Date(Date.UTC(month.getFullYear(), month.getMonth() + 1, 2)).toISOString();
  const lessons = useQuery({ queryKey: ["panel-lessons", start, end], queryFn: async () => {
    const all: Tables<"lessons">[] = []; let offset = 0;
    for (;;) {
      const { data, error } = await supabase.from("lessons").select("*").is("cancelled_at", null).gte("starts_at", start).lt("starts_at", end).order("starts_at").order("id").range(offset, offset + 199);
      if (error) throw error; if (!data?.length) break; all.push(...data); offset += data.length;
    }
    return all;
  }});
  const slots = useQuery({ queryKey: ["open-slots"], queryFn: async () => { const { data, error } = await supabase.rpc("list_open_slots"); if (error) throw error; return data; } });
  const requests = useQuery({ queryKey: ["booking-requests"], queryFn: async () => { const { data, error } = await supabase.rpc("list_booking_requests"); if (error) throw error; return data; } });
  const selected = day ? localDay(day) : undefined;
  const inMonth = (date: string) => warsawDay(date).startsWith(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2,"0")}-`);
  const visibleLessons = (lessons.data ?? []).filter((l) => selected ? warsawDay(l.starts_at) === selected : inMonth(l.starts_at));
  const visibleSlots = (slots.data ?? []).filter((s) => selected ? warsawDay(s.starts_at) === selected : inMonth(s.starts_at));
  const pending = (requests.data ?? []).filter((r) => r.status === "pending");
  const [meetDrafts, setMeetDrafts] = useState<Record<string, string>>({});
  return <div className="space-y-7">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-3xl">{tutor ? "Kalendarz lekcji" : "Mój kalendarz"}</h2><p className="mt-1 text-sm text-muted-foreground">{tutor ? "Udostępniaj terminy i zatwierdzaj prośby uczniów." : "Wybierz wolny termin. Lekcja pojawi się po akceptacji Szymona."}</p></div><Badge variant="secondary">Czas w Polsce</Badge></div>
    <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]"><aside className="space-y-5"><div className="rounded-xl border bg-card p-2"><Calendar mode="single" locale={pl} month={month} onMonthChange={(m) => { setMonth(m); setDay(undefined); }} selected={day} onSelect={setDay} modifiers={{ lesson: (d) => (lessons.data ?? []).some((l) => warsawDay(l.starts_at) === localDay(d)), free: (d) => (slots.data ?? []).some((s) => warsawDay(s.starts_at) === localDay(d)) }} modifiersClassNames={{ lesson: "font-bold underline decoration-primary decoration-2 underline-offset-4", free: "bg-secondary" }} className="mx-auto pointer-events-auto" /><p className="px-3 pb-2 text-xs text-muted-foreground">Podkreślone: lekcje · tło: wolne terminy</p></div>{selected && <Button variant="outline" className="w-full" onClick={() => setDay(undefined)}>Pokaż cały miesiąc</Button>}{tutor && <LessonForms students={students} />}</aside>
    <div className="min-w-0 space-y-6">
      {(lessons.isError || slots.isError || requests.isError) && <div role="alert" className="rounded-lg border p-4"><p>Nie udało się wczytać kalendarza.</p><Button variant="outline" onClick={() => { void lessons.refetch(); void slots.refetch(); void requests.refetch(); }}>Spróbuj ponownie</Button></div>}
      <section aria-label="Zaplanowane lekcje"><h3 className="mb-3 text-xl">{selected ? `Lekcje: ${day?.toLocaleDateString("pl-PL")}` : "Lekcje w tym miesiącu"}</h3>{lessons.isPending ? <p role="status">Wczytywanie lekcji…</p> : !lessons.isError && visibleLessons.length === 0 ? <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Brak lekcji w wybranym okresie.</p> : <ul className="space-y-3">{visibleLessons.map((l) => <li key={l.id} className="space-y-3 rounded-xl border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{lessonTime(l.starts_at)}</p><p className="text-sm text-muted-foreground">{tutor && `${name(l.student_id)} · `}{l.duration_min} min{l.topic && ` · ${l.topic}`}</p></div>{l.series_id && <Badge variant="secondary">Stała seria</Badge>}</div><div className="flex flex-wrap gap-2">{l.meet_url && <Button variant="outline" size="sm" asChild><a href={l.meet_url} target="_blank" rel="noreferrer">Dołącz do Google Meet</a></Button>}{tutor && <Button variant="ghost" size="sm" disabled={action.isPending} onClick={() => { if (window.confirm("Anulować tę lekcję? Historia rozliczenia zostanie zachowana.")) action.mutate(() => supabase.from("lessons").update({ cancelled_at: new Date().toISOString() }).eq("id", l.id)); }}>Anuluj lekcję</Button>}</div>{tutor && <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const value = (meetDrafts[l.id] ?? l.meet_url ?? "").trim(); if (value && !meetUrlSchema.safeParse(value).success) { toast.error("Wpisz poprawny link Google Meet"); return; } action.mutate(() => supabase.from("lessons").update({ meet_url: value || null }).eq("id", l.id)); }}><Input aria-label={`Link Google Meet — ${lessonTime(l.starts_at)}`} type="url" className="min-w-0 flex-1" placeholder="Link Google Meet" value={meetDrafts[l.id] ?? l.meet_url ?? ""} onChange={(e) => setMeetDrafts({ ...meetDrafts, [l.id]: e.target.value })} /><Button size="sm" variant="outline" disabled={action.isPending}>Zapisz link</Button></form>}</li>)}</ul>}</section>
      <section aria-label="Wolne terminy"><h3 className="mb-3 text-xl">Wolne terminy</h3>{slots.isPending ? <p role="status">Wczytywanie terminów…</p> : !slots.isError && visibleSlots.length === 0 ? <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">{tutor ? "Udostępnij pierwszy wolny termin w formularzu." : "Brak wolnych terminów w wybranym okresie. Sprawdź inny miesiąc."}</p> : <ul className="space-y-2">{visibleSlots.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"><div><p className="font-medium">{lessonTime(s.starts_at)}</p><p className="text-sm text-muted-foreground">{s.duration_min} min · {money(s.price_cents)}</p></div><Button size="sm" variant={tutor ? "ghost" : "default"} disabled={action.isPending} onClick={() => tutor ? action.mutate(() => supabase.from("availability_slots").delete().eq("id", s.id)) : action.mutate(() => supabase.rpc("request_lesson", { p_slot_id: s.id }))}>{tutor ? "Usuń termin" : "Poproś o termin"}</Button></li>)}</ul>}</section>
    </div></div>
    <section aria-label="Prośby o terminy" className="rounded-xl border bg-card p-5"><div className="mb-4 flex items-center gap-3"><h3 className="text-xl">{tutor ? "Zapisy do akceptacji" : "Moje prośby o terminy"}</h3><Badge variant="secondary">{pending.length}</Badge></div><p className="mb-4 text-xs text-muted-foreground">Prośba blokuje termin do rozpatrzenia. Historia obejmuje ostatnie 300 próśb.</p>{requests.isPending ? <p role="status">Wczytywanie próśb…</p> : !requests.isError && requests.data?.length === 0 ? <p className="text-sm text-muted-foreground">Brak próśb o terminy.</p> : <ul className="space-y-3">{requests.data?.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"><div><p className="font-medium">{lessonTime(r.starts_at)}</p><p className="text-sm text-muted-foreground">{tutor && `${name(r.student_id)} · `}{r.duration_min} min · {money(r.price_cents)}</p><p className="mt-1 text-sm">{bookingStatus(r.status)}</p></div>{r.status === "pending" && <div className="flex gap-2">{tutor ? <><Button size="sm" disabled={action.isPending || new Date(r.starts_at) <= new Date()} onClick={() => action.mutate(() => supabase.rpc("review_booking", { p_request_id: r.id, p_accept: true }))}>Akceptuj</Button><Button size="sm" variant="outline" disabled={action.isPending} onClick={() => action.mutate(() => supabase.rpc("review_booking", { p_request_id: r.id, p_accept: false }))}>Odrzuć</Button></> : <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => action.mutate(() => supabase.rpc("cancel_booking", { p_request_id: r.id }))}>Wycofaj prośbę</Button>}</div>}</li>)}</ul>}</section>
  </div>;
}

export function BillingPanel({ tutor, students = [] }: { tutor: boolean; students?: Tables<"profiles">[] }) {
  const [page, setPage] = useState(0);
  const action = useLessonAction();
  const summary = useQuery({ queryKey: ["billing-summary"], queryFn: async () => { const { data, error } = await supabase.rpc("billing_summary"); if (error) throw error; return data; } });
  const rows = useQuery({ queryKey: ["billing-lessons", page], queryFn: async () => { const { data, error, count } = await supabase.from("lessons").select("*", { count: "exact" }).order("starts_at", { ascending: false }).order("id").range(page * 20, page * 20 + 19); if (error) throw error; return { lessons: data ?? [], count: count ?? 0 }; } });
  const total = (summary.data ?? []).reduce((acc, row) => ({ unpaid: acc.unpaid + Number(row.unpaid_cents), paid: acc.paid + Number(row.paid_cents), unpriced: acc.unpriced + Number(row.unpriced_count) }), { unpaid: 0, paid: 0, unpriced: 0 });
  return <div className="space-y-6"><div><h2 className="text-3xl">{tutor ? "Rozliczenia" : "Moje rozliczenia"}</h2><p className="mt-1 text-sm text-muted-foreground">Ręczna ewidencja wpłat za minione i zaplanowane lekcje. Bez płatności online.</p></div>
    {summary.isPending ? <p role="status">Wczytywanie rozliczeń…</p> : summary.isError ? <p role="alert">Nie udało się pobrać podsumowania.</p> : <><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border bg-card p-5"><p className="text-sm text-muted-foreground">Do zapłaty</p><p className="mt-2 font-display text-3xl">{money(total.unpaid)}</p></div><div className="rounded-xl border bg-secondary p-5"><p className="text-sm">Wpłaty potwierdzone</p><p className="mt-2 font-display text-3xl">{money(total.paid)}</p></div></div>{total.unpriced > 0 && <p className="text-sm">Lekcje bez ustalonej ceny: {total.unpriced}. Nie są wliczone do podsumowania.</p>}{tutor && <ul className="space-y-2">{summary.data?.map((s) => <li key={s.student_id} className="flex flex-wrap justify-between gap-2 rounded-md border p-3"><span>{students.find((p) => p.id === s.student_id)?.full_name || "Uczeń"}</span><span className="text-sm">Do zapłaty: {money(Number(s.unpaid_cents))}</span></li>)}</ul>}</>}
    <section><h3 className="mb-3 text-xl">Historia lekcji i wpłat</h3>{rows.isPending ? <p role="status">Wczytywanie historii…</p> : rows.isError ? <p role="alert">Nie udało się pobrać historii.</p> : rows.data?.lessons.length === 0 ? <p className="text-muted-foreground">Brak lekcji do rozliczenia.</p> : <ul className="space-y-3">{rows.data?.lessons.map((l) => <li key={l.id} className="rounded-xl border bg-card p-4"><div className="flex flex-wrap justify-between gap-3"><div><p className="font-medium">{lessonTime(l.starts_at)}</p><p className="text-sm text-muted-foreground">{tutor && `${students.find((s) => s.id === l.student_id)?.full_name || "Uczeń"} · `}{l.topic || "Lekcja angielskiego"}</p></div><div className="text-sm"><p>{l.price_cents === null ? "Cena nieustalona" : money(l.price_cents)}</p><Badge variant="secondary">{l.cancelled_at ? "Anulowana — poza saldem" : l.paid_at ? "Opłacona" : "Nieopłacona"}</Badge></div></div>{l.paid_at && <p className="mt-2 text-xs text-muted-foreground">Wpłata potwierdzona: {lessonTime(l.paid_at)}</p>}{tutor && !l.cancelled_at && <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); try { const cents = priceInCents(String(f.get("price"))); action.mutate(() => supabase.from("lessons").update({ price_cents: cents }).eq("id", l.id)); } catch (error) { toast.error(error instanceof Error ? error.message : "Sprawdź cenę"); } }}><Input aria-label={`Cena lekcji — ${lessonTime(l.starts_at)}`} name="price" inputMode="decimal" className="w-28" placeholder="Cena (zł)" defaultValue={l.price_cents === null ? "" : (l.price_cents / 100).toFixed(2)} required /><Button size="sm" variant="outline" disabled={action.isPending || !!l.paid_at}>Zapisz cenę</Button><Button type="button" size="sm" disabled={action.isPending || l.price_cents === null} onClick={() => action.mutate(() => supabase.from("lessons").update({ paid_at: l.paid_at ? null : new Date().toISOString() }).eq("id", l.id))}>{l.paid_at ? "Cofnij oznaczenie wpłaty" : "Oznacz jako opłaconą"}</Button></form>}</li>)}</ul>}</section>
    {rows.data && rows.data.count > 20 && <div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Poprzednia strona</Button><span className="text-sm">Strona {page + 1}</span><Button variant="outline" disabled={(page + 1) * 20 >= rows.data.count} onClick={() => setPage((p) => p + 1)}>Następna strona</Button></div>}
  </div>;
}
