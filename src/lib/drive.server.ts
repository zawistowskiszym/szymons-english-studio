export type DriveFile = { id: string; name: string; mimeType: string; webViewLink?: string };
export async function searchDriveFiles(input: { query: string; pageToken?: string }): Promise<{ files: DriveFile[]; nextPageToken: string | null; error: string | null; status: number | null }> {
  const apiKey = process.env["LOVABLE_API_KEY"], connectionKey = process.env["GOOGLE_DRIVE_API_KEY"];
  if (!apiKey || !connectionKey) return { files: [], nextPageToken: null, error: "Google Drive nie jest połączony.", status: null };
  const term = input.query.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const params = new URLSearchParams({ pageSize: "20", fields: "files(id,name,mimeType,webViewLink),nextPageToken", q: `trashed = false and mimeType != 'application/vnd.google-apps.folder'${term ? ` and name contains '${term}'` : ""}`, orderBy: "modifiedTime desc" });
  if (input.pageToken) params.set("pageToken", input.pageToken);
  try {
    const response = await fetch(`https://connector-gateway.lovable.dev/google_drive/drive/v3/files?${params}`, { headers: { Authorization: `Bearer ${apiKey}`, "X-Connection-Api-Key": connectionKey } });
    if (!response.ok) {
      const body = await response.text();
      console.error(`Google Drive [${response.status}]: ${body}`);
      return { files: [], nextPageToken: null, status: response.status, error: `Google Drive odrzucił odczyt (${response.status}). Sprawdź połączenie w ustawieniach usług.` };
    }
    const body = await response.json() as { files?: DriveFile[]; nextPageToken?: string };
    return { files: body.files ?? [], nextPageToken: body.nextPageToken ?? null, error: null, status: 200 };
  } catch (error) {
    console.error("Google Drive connection failed", error);
    return { files: [], nextPageToken: null, error: "Nie można teraz odczytać Google Drive. Spróbuj ponownie.", status: null };
  }
}
