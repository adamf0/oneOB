export type FrameworkId =
  | 'html'
  | 'laravel'
  | 'react'
  | 'nextjs'
  | 'svelte'
  | 'qwik'
  | 'astro'
  | 'vue'
  | 'other';

export type BackendId = 'laravel' | 'node' | 'go' | 'rust' | 'python';

export interface SnippetContext {
  apiKey: string;
  origin: string;
}

export interface FrameworkGuide {
  id: FrameworkId;
  label: string;
  fullName: string;
  mode: 'Script tag (zero install)' | 'ESM (@replay/sdk)' | 'Script tag or ESM';
  filePath: string;
  note: string;
  quickCode: (ctx: SnippetContext) => string;
  altTitle?: string;
  altFilePath?: string;
  altCode?: (ctx: SnippetContext) => string;
}

export interface BackendGuide {
  id: BackendId;
  label: string;
  filePath: string;
  code: (ctx: SnippetContext) => string;
}

export const SDK_GIT_PUBLISH_CMD = `# Once inside SessionReplay repo (or automatically via .github/workflows/publish-sdk.yml)
./scripts/publish-sdk-git.sh git@github.com:USER/SessionReplay.git

# Inside your application repo (works with npm, pnpm, yarn, and bun)
npm install github:USER/SessionReplay#sdk-v0.1.0
# Private repo via SSH / GitLab:
# npm install git+ssh://git@github.com/USER/SessionReplay.git#sdk-v0.1.0`;

export const SDK_NPM_PACK_CMD = `# Inside the SessionReplay repository (once per release)
cd sdk && npm install && npm run build && npm pack
# Produces: replay-sdk-0.1.0.tgz

# Inside your application repository
npm install ./path/to/replay-sdk-0.1.0.tgz`;

export const SDK_NPM_FILE_CMD = `# Or install directly from a sibling checkout / monorepo
npm install file:../SessionReplay/sdk`;

export const FRAMEWORK_GUIDES: FrameworkGuide[] = [
  {
    id: 'html',
    label: 'HTML',
    fullName: 'Plain HTML / Vanilla JS',
    mode: 'Script tag (zero install)',
    filePath: 'index.html (before </head>)',
    note: 'Auto-starts recording and attaches X-Session-Replay-Id (UUID v4) on all same-origin fetch and XHR calls.',
    quickCode: ({ apiKey, origin }) => `<script
  src="${origin}/sdk/replay.umd.js"
  data-project-key="${apiKey}"
  data-endpoint="${origin}/v1/ingest"
  data-propagate-origins="https://api.yourdomain.com"
  defer
></script>
<script>
  window.addEventListener('sessionreplay:ready', function (ev) {
    var sessionId = ev.detail.sessionId;
    console.log('Replay session UUID:', sessionId);
  });

  // Optional: attach user identity after login
  // window.SessionReplay?.identify('usr_123', 'user@yourdomain.com');
</script>`,
  },
  {
    id: 'laravel',
    label: 'Laravel',
    fullName: 'Laravel (Blade, Livewire, Inertia)',
    mode: 'Script tag (zero install)',
    filePath: 'resources/views/layouts/app.blade.php',
    note: 'Passes the authenticated user from Blade and automatically sends X-Session-Replay-Id on same-origin Axios, fetch, Livewire, and Inertia requests.',
    quickCode: ({ apiKey, origin }) => `<script
  src="${origin}/sdk/replay.umd.js"
  data-project-key="{{ config('services.replay.key', '${apiKey}') }}"
  data-endpoint="{{ config('services.replay.endpoint', '${origin}/v1/ingest') }}"
  @auth
    data-user-id="{{ auth()->id() }}"
    data-user-email="{{ auth()->user()->email }}"
  @endauth
  defer
></script>`,
    altTitle: 'Optional: read UUID manually in Inertia / Axios (resources/js/bootstrap.js)',
    altFilePath: 'resources/js/bootstrap.js',
    altCode: () => `// Same-origin Axios/XHR requests already receive X-Session-Replay-Id automatically.
// Use this only if captureNetwork is false or you want to attach it to custom clients:
window.axios?.interceptors.request.use((config) => {
  const sid = window.SessionReplay?.getSessionId();
  if (sid) {
    config.headers['X-Session-Replay-Id'] = sid;
  }
  return config;
});`,
  },
  {
    id: 'react',
    label: 'React',
    fullName: 'React (Vite / SPA)',
    mode: 'ESM (@replay/sdk)',
    filePath: 'src/main.tsx',
    note: 'Initialize once at app startup (outside StrictMode render double-calls) or inside a useRef-guarded effect.',
    quickCode: ({ apiKey, origin }) => `import { initReplay, identify, getSessionId } from '@replay/sdk';

const sessionId = initReplay({
  projectKey: import.meta.env.VITE_REPLAY_KEY ?? '${apiKey}',
  endpoint: import.meta.env.VITE_REPLAY_ENDPOINT ?? '${origin}/v1/ingest',
  // Add cross-origin backend APIs you own (same-origin is automatic):
  propagateOrigins: ['https://api.yourdomain.com'],
});

console.log('Session UUID:', sessionId ?? getSessionId());

// Call after your auth store resolves:
// identify(user.id, user.email);`,
    altTitle: 'Alternative: React provider component',
    altFilePath: 'src/components/ReplayProvider.tsx',
    altCode: ({ apiKey, origin }) => `import { useEffect, useRef } from 'react';
import { identify, initReplay, stopReplay } from '@replay/sdk';

export function ReplayProvider({ user }: { user?: { id: string; email?: string } | null }) {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    initReplay({
      projectKey: '${apiKey}',
      endpoint: '${origin}/v1/ingest',
    });
    return () => {
      started.current = false;
      stopReplay();
    };
  }, []);

  useEffect(() => {
    if (user?.id) identify(user.id, user.email);
  }, [user?.id, user?.email]);

  return null;
}`,
  },
  {
    id: 'nextjs',
    label: 'Next.js',
    fullName: 'Next.js (App & Pages Router)',
    mode: 'Script tag or ESM',
    filePath: 'app/components/ReplayProvider.tsx',
    note: 'Keep initReplay inside a Client Component ("use client") so it never runs during SSR.',
    quickCode: ({ apiKey, origin }) => `'use client';

import { useEffect, useRef } from 'react';
import { getSessionId, identify, initReplay, stopReplay } from '@replay/sdk';

export function ReplayProvider({ userId, email }: { userId?: string; email?: string }) {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const sid = initReplay({
      projectKey: process.env.NEXT_PUBLIC_REPLAY_KEY ?? '${apiKey}',
      endpoint: process.env.NEXT_PUBLIC_REPLAY_ENDPOINT ?? '${origin}/v1/ingest',
    });
    if (sid) console.debug('Replay UUID:', sid ?? getSessionId());
    return () => {
      started.current = false;
      stopReplay();
    };
  }, []);

  useEffect(() => {
    if (userId) identify(userId, email);
  }, [userId, email]);

  return null;
}`,
    altTitle: 'Zero-install option in app/layout.tsx or pages/_app.tsx (next/script)',
    altFilePath: 'app/layout.tsx',
    altCode: ({ apiKey, origin }) => `import Script from 'next/script';

// Render inside <body> in RootLayout:
<Script
  src="${origin}/sdk/replay.umd.js"
  strategy="afterInteractive"
  data-project-key="${apiKey}"
  data-endpoint="${origin}/v1/ingest"
/>`,
  },
  {
    id: 'svelte',
    label: 'Svelte',
    fullName: 'Svelte / SvelteKit',
    mode: 'Script tag or ESM',
    filePath: 'src/hooks.client.ts (or +layout.svelte)',
    note: 'Guard with browser from $app/environment (or use src/hooks.client.ts, which runs strictly in the browser).',
    quickCode: ({ apiKey, origin }) => `// src/routes/+layout.svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import { getSessionId, initReplay, stopReplay } from '@replay/sdk';

  onMount(() => {
    if (!browser) return;
    initReplay({
      projectKey: import.meta.env.VITE_REPLAY_KEY ?? '${apiKey}',
      endpoint: import.meta.env.VITE_REPLAY_ENDPOINT ?? '${origin}/v1/ingest',
    });
    console.debug('Replay UUID:', getSessionId());
    return () => stopReplay();
  });
</script>

<slot />`,
    altTitle: 'Zero-install option in src/app.html',
    altFilePath: 'src/app.html',
    altCode: ({ apiKey, origin }) => `<script
  src="${origin}/sdk/replay.umd.js"
  data-project-key="${apiKey}"
  data-endpoint="${origin}/v1/ingest"
  defer
></script>`,
  },
  {
    id: 'qwik',
    label: 'Qwik',
    fullName: 'Qwik / Qwik City',
    mode: 'Script tag or ESM',
    filePath: 'src/root.tsx',
    note: 'Use useVisibleTask$ with a dynamic import so Qwik keeps the initial server bundle free of browser-only recorder code.',
    quickCode: ({ apiKey, origin }) => `import { component$, useVisibleTask$ } from '@builder.io/qwik';
import { QwikCityProvider, RouterOutlet } from '@builder.io/qwik-city';

export default component$(() => {
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(
    async ({ cleanup }) => {
      const { initReplay, stopReplay } = await import('@replay/sdk');
      initReplay({
        projectKey: import.meta.env.PUBLIC_REPLAY_KEY ?? '${apiKey}',
        endpoint: import.meta.env.PUBLIC_REPLAY_ENDPOINT ?? '${origin}/v1/ingest',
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
});`,
    altTitle: 'Zero-install option inside src/components/router-head/router-head.tsx',
    altFilePath: 'src/components/router-head/router-head.tsx',
    altCode: ({ apiKey, origin }) => `<script
  src="${origin}/sdk/replay.umd.js"
  data-project-key="${apiKey}"
  data-endpoint="${origin}/v1/ingest"
  defer
/>`,
  },
  {
    id: 'astro',
    label: 'Astro',
    fullName: 'Astro',
    mode: 'Script tag or ESM',
    filePath: 'src/layouts/Layout.astro',
    note: 'Add is:inline so Astro preserves the external script URL and data-* attributes without bundling them away.',
    quickCode: ({ apiKey, origin }) => `---
// src/layouts/Layout.astro
---
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <script
      is:inline
      src="${origin}/sdk/replay.umd.js"
      data-project-key="${apiKey}"
      data-endpoint="${origin}/v1/ingest"
      defer
    ></script>
  </head>
  <body>
    <slot />
  </body>
</html>`,
    altTitle: 'ESM option (works with Astro client script bundling)',
    altFilePath: 'src/layouts/Layout.astro',
    altCode: ({ apiKey, origin }) => `<script>
  import { getSessionId, initReplay } from '@replay/sdk';

  if (!getSessionId()) {
    initReplay({
      projectKey: import.meta.env.PUBLIC_REPLAY_KEY ?? '${apiKey}',
      endpoint: import.meta.env.PUBLIC_REPLAY_ENDPOINT ?? '${origin}/v1/ingest',
    });
  }
</script>`,
  },
  {
    id: 'vue',
    label: 'Vue / Nuxt',
    fullName: 'Vue 3 / Nuxt 3',
    mode: 'ESM (@replay/sdk)',
    filePath: 'src/main.ts (Vue) or plugins/replay.client.ts (Nuxt)',
    note: 'In Nuxt 3, the .client.ts suffix ensures the plugin executes strictly in the browser.',
    quickCode: ({ apiKey, origin }) => `// Vue 3 (src/main.ts)
import { createApp } from 'vue';
import { initReplay, identify } from '@replay/sdk';
import App from './App.vue';

initReplay({
  projectKey: import.meta.env.VITE_REPLAY_KEY ?? '${apiKey}',
  endpoint: import.meta.env.VITE_REPLAY_ENDPOINT ?? '${origin}/v1/ingest',
});

// identify(user.id, user.email);
createApp(App).mount('#app');`,
    altTitle: 'Nuxt 3 client-only plugin',
    altFilePath: 'plugins/replay.client.ts',
    altCode: ({ apiKey, origin }) => `import { getSessionId, identify, initReplay } from '@replay/sdk';

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig();
  initReplay({
    projectKey: (config.public.replayKey as string) || '${apiKey}',
    endpoint: (config.public.replayEndpoint as string) || '${origin}/v1/ingest',
  });

  return {
    provide: {
      replayIdentify: identify,
      replaySessionId: getSessionId,
    },
  };
});`,
  },
  {
    id: 'other',
    label: 'Other',
    fullName: 'Angular, Solid, Remix, WordPress, PHP, Go, Rails',
    mode: 'Script tag or ESM',
    filePath: 'Any HTML shell or client entry point',
    note: 'Drop the UMD script into any server-rendered layout (index.html, header.php, base.html, application.html.erb, Go html/template) or import @replay/sdk in your client entry.',
    quickCode: ({ apiKey, origin }) => `<!-- Works in Angular (index.html), WordPress, PHP, Django, Rails, Go templates -->
<script
  src="${origin}/sdk/replay.umd.js"
  data-project-key="${apiKey}"
  data-endpoint="${origin}/v1/ingest"
  defer
></script>

<!-- SolidJS (onMount), Remix (entry.client.tsx), or Angular (src/main.ts):
import { initReplay, getSessionId, identify } from '@replay/sdk';

initReplay({
  projectKey: '${apiKey}',
  endpoint: '${origin}/v1/ingest',
});
-->`,
    altTitle: 'Optional TypeScript global declaration when using the UMD script tag',
    altFilePath: 'src/types/session-replay.d.ts',
    altCode: () => `interface Window {
  SessionReplay?: {
    init: (config: Record<string, unknown>) => string;
    initReplay: (config: Record<string, unknown>) => string;
    identify: (userId: string, userEmail?: string) => void;
    getSessionId: () => string | null;
    flush: () => Promise<void>;
    stop: () => void;
    stopReplay: () => void;
  };
}`,
  },
];

export const BACKEND_GUIDES: BackendGuide[] = [
  {
    id: 'laravel',
    label: 'Laravel',
    filePath: 'app/Http/Middleware/AttachReplaySession.php',
    code: ({ origin }) => `<?php

namespace App\\Http\\Middleware;

use Closure;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\Log;
use Illuminate\\Support\\Str;

class AttachReplaySession
{
    public function handle(Request $request, Closure $next)
    {
        $sessionId = $request->header('X-Session-Replay-Id');
        if (is_string($sessionId) && Str::isUuid($sessionId)) {
            Log::withContext([
                'session_replay_id' => $sessionId,
                'session_replay_url' => '${origin}/sessions/' . $sessionId,
            ]);
            $request->attributes->set('session_replay_id', $sessionId);
        }

        return $next($request);
    }
}`,
  },
  {
    id: 'node',
    label: 'Node / Express',
    filePath: 'src/middleware/replaySession.ts',
    code: ({ origin }) => `import type { NextFunction, Request, Response } from 'express';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function attachReplaySession(req: Request, res: Response, next: NextFunction) {
  const raw = req.header('x-session-replay-id');
  if (raw && UUID_RE.test(raw)) {
    res.locals.sessionReplayId = raw;
    res.locals.sessionReplayUrl = \`${origin}/sessions/\${raw}\`;
    // Pass res.locals.sessionReplayId to pino/winston or Sentry tags
  }
  next();
}`,
  },
  {
    id: 'go',
    label: 'Go',
    filePath: 'internal/middleware/replay.go',
    code: ({ origin }) => `package middleware

import (
\t"context"
\t"log/slog"
\t"net/http"
\t"regexp"
)

type ctxKey string

const ReplaySessionKey ctxKey = "session_replay_id"

var uuidRe = regexp.MustCompile("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")

func AttachReplaySession(next http.Handler) http.Handler {
\treturn http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
\t\tsid := r.Header.Get("X-Session-Replay-Id")
\t\tif uuidRe.MatchString(sid) {
\t\t\tslog.Info("request", "session_replay_id", sid, "replay_url", "${origin}/sessions/"+sid)
\t\t\tr = r.WithContext(context.WithValue(r.Context(), ReplaySessionKey, sid))
\t\t}
\t\tnext.ServeHTTP(w, r)
\t})
}`,
  },
  {
    id: 'rust',
    label: 'Rust (Axum)',
    filePath: 'src/middleware/replay.rs',
    code: ({ origin }) => `use axum::{extract::Request, middleware::Next, response::Response};

pub async fn attach_replay_session(req: Request, next: Next) -> Response {
    if let Some(sid) = req
        .headers()
        .get("x-session-replay-id")
        .and_then(|v| v.to_str().ok())
    {
        tracing::info!(
            session_replay_id = sid,
            replay_url = %format!("${origin}/sessions/{sid}"),
            "incoming request"
        );
    }
    next.run(req).await
}`,
  },
  {
    id: 'python',
    label: 'Python (FastAPI)',
    filePath: 'app/middleware/replay.py',
    code: ({ origin }) => `import logging
import uuid
from fastapi import Request

logger = logging.getLogger(__name__)

async def attach_replay_session(request: Request, call_next):
    raw = request.headers.get("x-session-replay-id")
    if raw:
        try:
            sid = str(uuid.UUID(raw))
            request.state.session_replay_id = sid
            logger.info("replay_id=%s url=${origin}/sessions/%s", sid, sid)
        except ValueError:
            pass
    return await call_next(request)`,
  },
];

export function getFrameworkGuide(id: FrameworkId): FrameworkGuide {
  return FRAMEWORK_GUIDES.find((g) => g.id === id) ?? FRAMEWORK_GUIDES[0];
}
