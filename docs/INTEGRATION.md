# Panduan Integrasi & Dokumentasi SDK SessionReplay

Panduan lengkap instalasi, konfigurasi, fitur, integrasi lintas framework, serta penerusan **Session UUID v4** ke aplikasi backend Anda. Dokumentasi interaktif dengan API key proyek yang terisi otomatis juga tersedia langsung di dashboard pada menu **Docs** (`/docs`) dan halaman **Projects** (`/projects`).

## 1. Fitur yang Tersedia

- **Visual DOM Replay (`rrweb`)**: Merekam snapshot DOM penuh dan mutasi inkremental, diputar ulang dengan kontrol `Replayer` (1x hingga 8x, *skip inactive*, zoom, fullscreen).
- **Kursor 60fps & Jejak Klik**: Kanal kursor khusus yang diinterpolasi GPU lengkap dengan jejak gerak (*trail*) dan efek riak klik.
- **Inspector DevTools Tersinkronisasi**: Log `console.*`, `window.onerror`, `unhandledrejection`, request/response `fetch` & `XMLHttpRequest` (header + payload), serta snapshot dan mutasi `localStorage` / `sessionStorage`. Tab `Summary`, `Events`, dan `DevTools` otomatis mengikuti timestamp playback aktif.
- **Deteksi Friksi Otomatis**: Rage click, dead click, navigation loop berulang, JS exception, dan HTTP 4xx/5xx lengkap dengan skor friksi di **Problem Finder**.
- **Indikator Slow Request & Slow Render**:
  - SDK memisahkan `ttfb_ms` (header tiba) dan `duration_ms` (total sampai body selesai dibaca pada `fetch` dan `loadend` pada XHR).
  - Menandai `Slow req` (`>= 1s`, kritis `>= 3s`) dan `Slow render` (DOM baru berubah setelah request in-flight benar-benar selesai dengan jeda sunyi selama menunggu) di lane timeline `Slow`, chip filter `Events`, `Summary -> Performance bottlenecks`, `DevTools -> Network`, dan pil status `Waiting render` di bar atas player.
- **Session UUID Unik untuk Korelasi Backend**: Setiap sesi otomatis membawa **RFC 4122 UUID v4** (tersimpan di `sessionStorage` selama 30 menit idle per project key) dan diteruskan melalui header `X-Session-Replay-Id`.
- **Feed Sesi Real-Time**: Halaman `/sessions` menggunakan WebSocket, dikelompokkan per tanggal dan visitor, dengan pagination keyset MariaDB dan batas waktu query 5 detik.
- **Kompresi & Retensi Hemat RAM**: Batch klien dikompresi dengan `gzip` (`sendBeacon` saat halaman ditutup), backend menyimpan frame Zstandard (`.rrz`) secara append O(1), dan worker otomatis menghapus data melewati masa retensi (1 hingga 30 hari).
- **Multi-Tenant & RBAC**: Isolasi per proyek via `pk_live_...`, allowlist origin CORS per proyek, dan peran `admin`, `developer`, serta `viewer`.

## 2. Prasyarat & Instalasi

### Langkah 1: Daftarkan Origin Aplikasi
Buka dashboard **Projects -> Edit origins** (atau buat proyek baru), lalu masukkan origin aplikasi Anda, misalnya:

```text
https://app.yourdomain.com
http://localhost:3000
```

### Langkah 2: Pilih Metode Instalasi

#### Opsi A: Drop-in `<script>` UMD (disarankan, tanpa `npm install`)
Server SessionReplay langsung menyajikan bundle UMD di:

```text
https://replay.yourdomain.com/sdk/replay.umd.js
```

Cocok untuk semua framework (HTML, Laravel, Next.js, SvelteKit, Qwik, Astro, Vue, Angular, WordPress, PHP, Go, Rails, Django).

#### Opsi B: Install `@replay/sdk` Langsung dari Git (branch `sdk-dist`)
Karena `npm` standar mewajibkan `package.json` berada di root repo/branch (tidak mendukung subfolder `sdk/`), jalankan script rilis sekali untuk meng-push `package.json` + `dist/` (sudah *prebuilt* dan *zero-dependency* karena `rrweb` sudah di-bundle) ke branch `sdk-dist` + tag `sdk-v<versi>` (branch `main` tetap bersih):

```bash
# Di dalam repositori SessionReplay (atau otomatis via .github/workflows/publish-sdk.yml saat sdk/package.json naik versi)
./scripts/publish-sdk-git.sh git@github.com:USER/SessionReplay.git

# Di dalam proyek aplikasi Anda (kompatibel npm, pnpm, yarn, dan bun)
npm install github:USER/SessionReplay#sdk-v0.1.0
# Untuk repo private via SSH / GitLab:
npm install git+ssh://git@github.com/USER/SessionReplay.git#sdk-v0.1.0
```

#### Opsi C: Tarball `npm pack` atau Path Lokal
Jika belum memakai Git remote, buat tarball dari repositori ini atau pasang dari path lokal:

```bash
# Di dalam repositori SessionReplay
cd sdk && npm install && npm run build && npm pack
# Menghasilkan file: replay-sdk-0.1.0.tgz

# Di dalam proyek aplikasi Anda
npm install ./path/to/replay-sdk-0.1.0.tgz

# Atau pasang langsung dari folder lokal / monorepo
npm install file:../SessionReplay/sdk
```

Ganti `pk_live_...` dan `https://replay.yourdomain.com` pada semua contoh di bawah dengan nilai dari proyek Anda.

## 3. Integrasi Semua Framework

### 3.1 HTML / Vanilla JS
Letakkan sebelum `</head>`:

```html
<script
  src="https://replay.yourdomain.com/sdk/replay.umd.js"
  data-project-key="pk_live_..."
  data-endpoint="https://replay.yourdomain.com/v1/ingest"
  data-propagate-origins="https://api.yourdomain.com"
  defer
></script>
<script>
  window.addEventListener('sessionreplay:ready', function (ev) {
    console.log('Replay session UUID:', ev.detail.sessionId);
  });

  // Opsional setelah login:
  // window.SessionReplay?.identify('usr_123', 'user@yourdomain.com');
</script>
```

### 3.2 Laravel (Blade, Livewire, Inertia)
Tambahkan di `resources/views/layouts/app.blade.php`:

```blade
<script
  src="https://replay.yourdomain.com/sdk/replay.umd.js"
  data-project-key="{{ config('services.replay.key', 'pk_live_...') }}"
  data-endpoint="{{ config('services.replay.endpoint', 'https://replay.yourdomain.com/v1/ingest') }}"
  @auth
    data-user-id="{{ auth()->id() }}"
    data-user-email="{{ auth()->user()->email }}"
  @endauth
  defer
></script>
```

Request same-origin dari `fetch`, `Axios`, `Livewire`, dan `Inertia` otomatis menerima header `X-Session-Replay-Id`.

Jika `captureNetwork` dimatikan (`false`), tambahkan manual di `resources/js/bootstrap.js`:

```js
window.axios?.interceptors.request.use((config) => {
  const sid = window.SessionReplay?.getSessionId();
  if (sid) config.headers['X-Session-Replay-Id'] = sid;
  return config;
});
```

### 3.3 React (Vite / SPA)
Pasang sekali di `src/main.tsx` (di luar render ganda `StrictMode`):

```tsx
import { getSessionId, identify, initReplay } from '@replay/sdk';

const sessionId = initReplay({
  projectKey: import.meta.env.VITE_REPLAY_KEY,
  endpoint: import.meta.env.VITE_REPLAY_ENDPOINT,
  propagateOrigins: ['https://api.yourdomain.com'],
});

console.debug('Session UUID:', sessionId ?? getSessionId());
// Setelah login: identify(user.id, user.email);
```

Atau gunakan komponen `ReplayProvider` dengan `useRef` guard dan cleanup `stopReplay()` saat unmount (contoh lengkap tersedia di `/docs?fw=react`).

### 3.4 Next.js (App Router & Pages Router)
Buat Client Component `app/components/ReplayProvider.tsx` lalu render di `app/layout.tsx`:

```tsx
'use client';

import { useEffect, useRef } from 'react';
import { identify, initReplay, stopReplay } from '@replay/sdk';

export function ReplayProvider({ userId, email }: { userId?: string; email?: string }) {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    initReplay({
      projectKey: process.env.NEXT_PUBLIC_REPLAY_KEY!,
      endpoint: process.env.NEXT_PUBLIC_REPLAY_ENDPOINT!,
    });
    return () => {
      started.current = false;
      stopReplay();
    };
  }, []);

  useEffect(() => {
    if (userId) identify(userId, email);
  }, [userId, email]);

  return null;
}
```

Alternatif tanpa instalasi NPM menggunakan `next/script` di `app/layout.tsx` atau `pages/_app.tsx`:

```tsx
import Script from 'next/script';

<Script
  src="https://replay.yourdomain.com/sdk/replay.umd.js"
  strategy="afterInteractive"
  data-project-key="pk_live_..."
  data-endpoint="https://replay.yourdomain.com/v1/ingest"
/>
```

### 3.5 Svelte / SvelteKit
Di `src/routes/+layout.svelte` (atau `src/hooks.client.ts` yang hanya berjalan di browser):

```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import { getSessionId, initReplay, stopReplay } from '@replay/sdk';

  onMount(() => {
    if (!browser) return;
    initReplay({
      projectKey: import.meta.env.VITE_REPLAY_KEY,
      endpoint: import.meta.env.VITE_REPLAY_ENDPOINT,
    });
    console.debug('Replay UUID:', getSessionId());
    return () => stopReplay();
  });
</script>

<slot />
```

Atau tambahkan tag `<script defer>` UMD di `src/app.html`.

### 3.6 Qwik / Qwik City
Gunakan `useVisibleTask$` dengan dynamic `import('@replay/sdk')` di `src/root.tsx` agar kode perekam tidak terbawa ke SSR:

```tsx
import { component$, useVisibleTask$ } from '@builder.io/qwik';
import { QwikCityProvider, RouterOutlet } from '@builder.io/qwik-city';

export default component$(() => {
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(
    async ({ cleanup }) => {
      const { initReplay, stopReplay } = await import('@replay/sdk');
      initReplay({
        projectKey: import.meta.env.PUBLIC_REPLAY_KEY,
        endpoint: import.meta.env.PUBLIC_REPLAY_ENDPOINT,
      });
      cleanup(() => stopReplay());
    },
    { strategy: 'document-ready' },
  );

  return (
    <QwikCityProvider>
      <head><meta charset="utf-8" /></head>
      <body><RouterOutlet /></body>
    </QwikCityProvider>
  );
});
```

Atau tempel tag `<script defer>` UMD di `src/components/router-head/router-head.tsx`.

### 3.7 Astro
Tambahkan `is:inline` di `src/layouts/Layout.astro` agar Astro tidak menghapus atribut `data-*`:

```astro
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <script
      is:inline
      src="https://replay.yourdomain.com/sdk/replay.umd.js"
      data-project-key="pk_live_..."
      data-endpoint="https://replay.yourdomain.com/v1/ingest"
      defer
    ></script>
  </head>
  <body>
    <slot />
  </body>
</html>
```

### 3.8 Vue 3 & Nuxt 3
- **Vue 3 (`src/main.ts`)**: Panggil `initReplay({ projectKey, endpoint })` sebelum `createApp(App).mount('#app')`.
- **Nuxt 3 (`plugins/replay.client.ts`)**: Akhiran `.client.ts` memastikan SDK hanya dijalankan di browser:

```ts
import { getSessionId, identify, initReplay } from '@replay/sdk';

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig();
  initReplay({
    projectKey: config.public.replayKey as string,
    endpoint: config.public.replayEndpoint as string,
  });

  return {
    provide: {
      replayIdentify: identify,
      replaySessionId: getSessionId,
    },
  };
});
```

### 3.9 Framework Lainnya (Angular, SolidJS, Remix, WordPress, PHP, Go, Rails, Django)
- **Template server (WordPress `header.php`, PHP, Django `base.html`, Rails `application.html.erb`, Go `html/template`, Angular `index.html`)**: Pasang tag `<script defer>` UMD di `<head>`.
- **SPA ESM (Angular `src/main.ts`, SolidJS `onMount`, Remix `entry.client.tsx`)**: Impor `initReplay`, `identify`, `getSessionId`, `flush`, dan `stopReplay` dari `@replay/sdk`.

## 4. Session UUID & Penerusan ke Backend

Setiap sesi menghasilkan **RFC 4122 UUID v4** melalui `crypto.randomUUID()` (dengan fallback `crypto.getRandomValues()` untuk lingkungan non-HTTPS / IP LAN) dan disimpan di `sessionStorage.__sr_session_meta__` selama 30 menit tanpa aktivitas per project key.

### Cara Meneruskan UUID
1. **Otomatis untuk same-origin**: Saat `captureNetwork` dan `propagateSessionHeader` aktif (default `true`), header `X-Session-Replay-Id: <uuid>` otomatis ditambahkan ke setiap `fetch` dan `XMLHttpRequest` same-origin.
2. **Backend cross-origin milik Anda**: Domain pihak ketiga tidak disentuh secara default agar tidak memicu error CORS preflight. Daftarkan origin backend Anda melalui `propagateOrigins: ['https://api.yourdomain.com']` (atau `data-propagate-origins` dipisah koma; mendukung wildcard subdomain `https://*.yourdomain.com`), lalu izinkan `X-Session-Replay-Id` pada `Access-Control-Allow-Headers` di backend tersebut.
3. **Manual atau UUID dari server**:
   - Baca UUID aktif: `getSessionId()` atau `window.SessionReplay?.getSessionId()`.
   - Tunggu event `window.addEventListener('sessionreplay:ready', (ev) => ev.detail.sessionId)` atau callback `onSessionReady(sessionId)`.
   - Kirim UUID buatan server sendiri via opsi `sessionId` atau atribut `data-session-id` (jika format bukan UUID valid, SDK otomatis membuat UUID v4 baru).
4. **Membuka rekaman dari log backend**: Buka langsung `https://replay.yourdomain.com/sessions/<uuid>`, atau salin UUID penuh dari tab **Visitor** pada halaman player.

### Contoh Membaca UUID di Backend

**Laravel (`app/Http/Middleware/AttachReplaySession.php`)**:
```php
$sessionId = $request->header('X-Session-Replay-Id');
if (is_string($sessionId) && \Illuminate\Support\Str::isUuid($sessionId)) {
    \Illuminate\Support\Facades\Log::withContext([
        'session_replay_id' => $sessionId,
        'session_replay_url' => 'https://replay.yourdomain.com/sessions/' . $sessionId,
    ]);
}
```
Untuk API cross-origin di Laravel, tambahkan `'X-Session-Replay-Id'` ke `allowed_headers` pada `config/cors.php`.

Contoh lengkap untuk **Node / Express**, **Go**, **Rust (Axum)**, dan **Python (FastAPI)** tersedia di halaman `/docs#uuid-backend`.

## 5. Referensi API & Konfigurasi SDK

### Method (`@replay/sdk` & `window.SessionReplay`)
- `initReplay(config)` / `init(config)` -> `string`: Memulai perekaman dan mengembalikan UUID v4 sesi (string kosong saat SSR).
- `identify(userId, userEmail?)` -> `void`: Menandai sesi dengan user ID dan email.
- `getSessionId()` -> `string | null`: Mengembalikan UUID sesi aktif, atau `null` jika belum berjalan / sudah dihentikan.
- `flush()` -> `Promise<void>`: Mengirim antrean event seketika (panggil sebelum hard redirect/logout).
- `stopReplay()` / `stop()` -> `void`: Melepas semua interceptor, mengirim sisa event via `sendBeacon`, dan mereset sesi aktif.

### Opsi Konfigurasi (`ReplayConfig`)

| Opsi (ESM) | Atribut HTML | Default | Keterangan |
| --- | --- | --- | --- |
| `projectKey` | `data-project-key` | wajib | API key proyek (`pk_live_...`). |
| `endpoint` | `data-endpoint` | wajib | URL ingest (`/v1/ingest`). |
| `sessionId` | `data-session-id` | auto UUID v4 | Override UUID dari backend (harus format UUID valid). |
| `userId` | `data-user-id` | `undefined` | User ID awal. |
| `userEmail` | `data-user-email` | `undefined` | Email user awal. |
| `propagateSessionHeader` | `data-propagate-session-header` | `true` | Inject header UUID otomatis ke `fetch`/XHR same-origin. |
| `propagateTraceContext` | `data-propagate-trace-context` | `true` | Inject header W3C `traceparent` per request dan simpan `trace_id` untuk korelasi OpenTelemetry. |
| `sessionHeaderName` | `data-session-header` | `X-Session-Replay-Id` | Nama header HTTP yang diteruskan. |
| `propagateOrigins` | `data-propagate-origins` | `[]` | Origin cross-origin tambahan (dipisah koma di HTML). |
| `onSessionReady` | event `sessionreplay:ready` | `undefined` | Callback saat sesi UUID siap. |
| `maskAllInputs` | `data-mask-inputs` | `false` | Masking semua input (`type="password"` selalu dimasking). |
| `captureConsole` | ESM saja | `true` | Rekam `console.*`, error, dan unhandled rejection. |
| `captureNetwork` | ESM saja | `true` | Rekam `fetch`/XHR (dibutuhkan untuk auto-forward header). |
| `captureNetworkBodies` | ESM saja | `true` | Rekam body teks hingga `maxBodyBytes` & durasi penuh `fetch`. |
| `captureStorage` | ESM saja | `true` | Rekam snapshot & mutasi `localStorage`/`sessionStorage`. |
| `captureFriction` | ESM saja | `true` | Deteksi rage click, dead click, dan navigasi SPA. |
| `maxBodyBytes` | ESM saja | `8192` | Batas byte per body request/response. |
| `flushIntervalMs` | ESM saja | `4000` | Interval flush otomatis (ms). |
| `maxBatchSize` | ESM saja | `40` | Flush lebih awal saat antrean mencapai jumlah ini. |
| `blockClass` | ESM saja | `sr-block` | Class CSS untuk mengganti elemen dengan placeholder kosong. |
| `ignoreClass` | ESM saja | `sr-ignore` | Class CSS untuk mengabaikan mutasi input pada elemen. |

## 6. Privasi & Troubleshooting

- **Privasi bawaan**: Input `password` selalu dimasking; gunakan class `sr-block` atau `sr-ignore` untuk area sensitif; header `authorization`, `proxy-authorization`, `cookie`, `set-cookie`, `x-api-key`, `x-project-key`, `x-csrf-token`, `x-xsrf-token` otomatis diganti `[REDACTED]`; key storage sensitif (token, secret, password) turut diredaksi.
- **HTTP 403 pada `/v1/ingest`**: Pastikan origin + port aplikasi terdaftar di **Projects -> Edit origins**.
- **CORS preflight gagal di API cross-origin**: Tambahkan `X-Session-Replay-Id` dan `traceparent` ke `Access-Control-Allow-Headers` pada server API tujuan.
- **Header UUID tidak terkirim saat `captureNetwork: false`**: Teruskan manual memakai `getSessionId()`.

## 7. Integrasi OpenTelemetry (Hybrid Collector - Opsi C)

SessionReplay menyediakan endpoint OTLP/HTTP JSON (`POST /v1/traces`, mendukung `Content-Encoding: gzip`) sehingga **OpenTelemetry Collector** dapat melakukan fan-out ke **SessionReplay** sekaligus ke **Grafana Tempo** atau **Jaeger** milik Anda.

1. **Jalankan Collector opsional** (di VPS / Docker Compose):
   ```bash
   REPLAY_PROJECT_KEY=pk_live_... docker compose --profile otel up -d
   # Atau sekalian jalankan Jaeger all-in-one lokal:
   REPLAY_PROJECT_KEY=pk_live_... docker compose --profile otel --profile otel-jaeger up -d
   ```
   Konfigurasi ada di `deploy/otel-collector-config.yaml` (wajib `encoding: json` pada exporter `otlphttp/sessionreplay`). Arahkan `OTEL_EXPORTER_OTLP_ENDPOINT` aplikasi backend Anda ke `http://127.0.0.1:4317` (gRPC) atau `http://127.0.0.1:4318` (HTTP).
2. **Korelasi otomatis**:
   - SDK browser otomatis mengirim `X-Session-Replay-Id` (UUID sesi) dan `traceparent` (W3C Trace Context per request) pada request same-origin dan `propagateOrigins`.
   - Di backend, tempel atribut `session.replay.id` (atau biarkan instrumentasi HTTP merekam `http.request.header.x_session_replay_id`) pada span aktif.
   - Untuk **dump variable**, tambahkan span event terkontrol (mis. `span.addEvent('debug.dump', { ... })`). Backend SessionReplay otomatis meredaksi key sensitif (`password`, `token`, `secret`, `authorization`, `cookie`, `api_key`, `cvv`, dll.) dan memotong field JSON di atas 32 KB.
3. **Retensi & efisiensi DB**: Span background tanpa `session.replay.id` / `trace_id` yang cocok otomatis dihapus setiap **15 menit** (tidak menumpuk di MariaDB), sedangkan span yang terhubung mengikuti retensi sesi (1-30 hari).
4. **Melihat di SessionPlayer**: Buka **DevTools -> Network**, lalu klik **Backend trace** pada kartu `POST`/`GET` untuk melihat mini waterfall (SQL query, durasi proses logic, error, dan event dump variable).
