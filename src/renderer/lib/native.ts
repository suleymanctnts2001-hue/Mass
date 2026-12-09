// Electron köprüsü. Tarayıcıda (geliştirme / test) çalışırken yedek davranışlar kullanılır.
export interface NativeApi {
  printPdf(html: string, defaultName: string): Promise<string | null>;
  openFile(name: string, data: Uint8Array): Promise<void>;
  saveFile(name: string, data: Uint8Array): Promise<string | null>;
  version(): Promise<string>;
  /** Güncelleme durumunu dinler; dinlemeyi bırakan fonksiyonu döndürür */
  onUpdateStatus(cb: (s: UpdateStatus) => void): () => void;
  checkForUpdates(): Promise<UpdateStatus>;
  installUpdate(): void;
  openReleasePage(): void;
}

export type UpdateStatus =
  | { state: 'idle' | 'checking' | 'none' }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'ready'; version: string }
  | { state: 'manual'; version: string; url: string; message: string }
  | { state: 'error'; message: string };

declare global {
  interface Window { api?: NativeApi }
}

function downloadBlob(name: string, data: Uint8Array | string, type: string) {
  const blob = new Blob([data as any], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const native: NativeApi = window.api ?? {
  async printPdf(html, name) {
    const w = window.open('', '_blank');
    if (!w) { downloadBlob(name.replace(/\.pdf$/, '.html'), html, 'text/html'); return null; }
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
    return null;
  },
  async openFile(name, data) { downloadBlob(name, data, 'application/octet-stream'); },
  async saveFile(name, data) { downloadBlob(name, data, 'application/octet-stream'); return name; },
  async version() { return 'web'; },
  onUpdateStatus() { return () => {}; },
  async checkForUpdates() { return { state: 'none' }; },
  installUpdate() {},
  openReleasePage() {},
};

/** PDF çıktıları için ortak yazdırma şablonu */
export function printDoc(title: string, body: string, footer = ''): string {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${title}</title><style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: -apple-system, 'Segoe UI', Arial, sans-serif; font-size: 10.5pt; color: #1b2235; }
  h1 { font-family: Georgia, 'Times New Roman', serif; font-size: 18pt; margin: 0 0 4px; }
  .muted { color: #6b6f7a; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; }
  th { text-align: left; font-weight: 600; font-size: 9pt; color: #555; border-bottom: 1.5px solid #1b2235; padding: 6px 4px; }
  td { padding: 6px 4px; border-bottom: 1px solid #ddd; vertical-align: top; }
  td.r, th.r { text-align: right; white-space: nowrap; }
  tr.total td { font-weight: 700; border-top: 1.5px solid #1b2235; border-bottom: none; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1b2235; padding-bottom: 10px; margin-bottom: 8px; }
  .foot { margin-top: 28px; font-size: 8.5pt; color: #777; }
  </style></head><body>${body}<div class="foot">${footer}</div></body></html>`;
}
