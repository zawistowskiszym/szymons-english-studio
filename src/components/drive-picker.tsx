import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { searchDrive } from "@/lib/drive.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";

export function DrivePicker({ onPick }: { onPick: (file: { title: string; url: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [token, setToken] = useState<string | undefined>();
  const search = useServerFn(searchDrive);
  const result = useQuery({ queryKey: ["drive-files", term, token], queryFn: () => search({ data: { query: term, ...(token ? { pageToken: token } : {}) } }), enabled: open, retry: false });
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button type="button" variant="outline" className="w-full">Wybierz z Google Drive</Button></DialogTrigger>
    <DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Materiały z Google Drive</DialogTitle><DialogDescription>Wybierz plik z połączonego konta. Dostęp ucznia do pliku ustawiasz w Google Drive — nie zmieniamy udostępniania.</DialogDescription></DialogHeader>
      <div className="flex gap-2"><Input aria-label="Szukaj plików na Google Drive" placeholder="Nazwa pliku" value={query} onChange={(e) => setQuery(e.target.value)} /><Button type="button" onClick={() => { setTerm(query); setToken(undefined); }}>Szukaj</Button></div>
      {result.isPending && <p role="status">Wczytywanie plików…</p>}
      {(result.isError || result.data?.error) && <div role="alert" className="space-y-2"><p>{result.data?.error ?? "Nie udało się pobrać plików."}</p><Button type="button" variant="outline" onClick={() => void result.refetch()}>Spróbuj ponownie</Button></div>}
      {result.data && !result.data.error && result.data.files.length === 0 && <p>Nie znaleziono plików.</p>}
      <ul className="space-y-2">{result.data?.files.map((file) => <li key={file.id} className="flex items-center justify-between gap-3 rounded-md border p-3"><span className="min-w-0 break-words text-sm">{file.name}</span><Button type="button" size="sm" variant="outline" aria-label={`Wybierz ${file.name}`} onClick={() => { onPick({ title: file.name, url: file.webViewLink ?? `https://drive.google.com/file/d/${encodeURIComponent(file.id)}/view` }); setOpen(false); }}>Wybierz</Button></li>)}</ul>
      <div className="flex gap-2">{token && <Button type="button" variant="outline" onClick={() => setToken(undefined)}>Pierwsza strona</Button>}{result.data?.nextPageToken && <Button type="button" variant="outline" onClick={() => setToken(result.data?.nextPageToken ?? undefined)}>Kolejne pliki</Button>}</div>
    </DialogContent></Dialog>;
}
