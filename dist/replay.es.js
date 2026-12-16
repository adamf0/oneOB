var ks = Object.defineProperty;
var Ns = (e, r, o) => r in e ? ks(e, r, { enumerable: !0, configurable: !0, writable: !0, value: o }) : e[r] = o;
var k = (e, r, o) => Ns(e, typeof r != "symbol" ? r + "" : r, o);
const Ls = ["log", "info", "warn", "error", "debug"];
function sr(e, r = 0) {
  if (e === null) return "null";
  if (e === void 0) return "undefined";
  if (typeof e == "string") return e.slice(0, 1024);
  if (typeof e == "number" || typeof e == "boolean" || typeof e == "bigint")
    return String(e);
  if (e instanceof Error)
    return `${e.name}: ${e.message}${e.stack ? `
${e.stack}` : ""}`.slice(0, 1024);
  if (r >= 2) return "[Object]";
  try {
    const o = /* @__PURE__ */ new WeakSet();
    return (JSON.stringify(e, (f, m) => {
      if (typeof m == "object" && m !== null) {
        if (o.has(m)) return "[Circular]";
        o.add(m);
      }
      return m;
    }) ?? String(e)).slice(0, 1024);
  } catch {
    return String(e).slice(0, 1024);
  }
}
function Ps(e) {
  const r = /* @__PURE__ */ new Map();
  for (const f of Ls) {
    const m = console[f];
    typeof m == "function" && (r.set(f, m.bind(console)), console[f] = (...p) => {
      try {
        const h = p.map((g) => sr(g));
        e("console", {
          kind: "console",
          level: f,
          message: h.join(" ").slice(0, 2048),
          args: h,
          url: window.location.href
        });
      } catch {
      }
      r.get(f)?.(...p);
    });
  }
  const o = (f) => {
    e("console", {
      kind: "exception",
      level: "error",
      message: f.message || "Uncaught window error",
      filename: f.filename || "",
      lineno: f.lineno || 0,
      colno: f.colno || 0,
      stack: f.error instanceof Error ? (f.error.stack ?? "").slice(0, 4096) : "",
      url: window.location.href
    });
  }, c = (f) => {
    const m = f.reason, p = m instanceof Error ? `${m.name}: ${m.message}` : sr(m);
    e("console", {
      kind: "unhandledrejection",
      level: "error",
      message: p.slice(0, 2048),
      stack: m instanceof Error ? (m.stack ?? "").slice(0, 4096) : "",
      url: window.location.href
    });
  };
  return window.addEventListener("error", o), window.addEventListener("unhandledrejection", c), () => {
    for (const [f, m] of r.entries())
      console[f] = m;
    window.removeEventListener("error", o), window.removeEventListener("unhandledrejection", c);
  };
}
const Ts = 800, Ds = 3, Us = 36, Bs = 1200, Fs = 900;
function $s(e) {
  if (!e) return "";
  if (e.id) return `#${e.id}`;
  const r = [];
  let o = e, c = 0;
  for (; o && c < 4 && o !== document.body && o !== document.documentElement; ) {
    let f = o.tagName.toLowerCase();
    const m = o.getAttribute("data-testid");
    if (m) {
      r.unshift(`${f}[data-testid="${m}"]`);
      break;
    }
    if (o.className && typeof o.className == "string") {
      const p = o.className.trim().split(/\s+/).filter((h) => h && !h.startsWith("sr-")).slice(0, 2);
      p.length > 0 && (f += `.${p.join(".")}`);
    }
    r.unshift(f), o = o.parentElement, c += 1;
  }
  return r.join(" > ").slice(0, 240);
}
function Ws(e) {
  const r = e.closest(
    'a, button, input[type="button"], input[type="submit"], [role="button"], [role="link"], [role="tab"], [tabindex]'
  );
  if (r)
    return !(r.disabled || r.getAttribute("aria-disabled") === "true");
  try {
    return window.getComputedStyle(e).cursor === "pointer";
  } catch {
    return !1;
  }
}
function zs(e) {
  let r = [], o = 0, c = 0, f = 0, m = window.location.href;
  const p = /* @__PURE__ */ new Set();
  e("nav", { url: window.location.href, trigger: "init" });
  const h = (a) => {
    const t = window.location.href;
    t !== m && (m = t, e("nav", { url: t, trigger: a }));
  }, g = history.pushState.bind(history), y = history.replaceState.bind(history);
  history.pushState = (...a) => {
    const t = g(...a);
    return h("pushState"), t;
  }, history.replaceState = (...a) => {
    const t = y(...a);
    return h("replaceState"), t;
  };
  const S = () => h("popstate"), l = () => h("hashchange");
  window.addEventListener("popstate", S), window.addEventListener("hashchange", l);
  let i = null;
  typeof MutationObserver < "u" && document.documentElement && (i = new MutationObserver(() => {
    c = Date.now();
  }), i.observe(document.documentElement, {
    subtree: !0,
    childList: !0,
    attributes: !0,
    characterData: !0
  }));
  const s = (a) => {
    const t = a.target instanceof Element ? a.target : null;
    if (!t) return;
    const n = Date.now(), u = $s(t), d = (t.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    r = r.filter((w) => n - w.ts <= Ts), r.push({ ts: n, x: a.clientX, y: a.clientY, selector: u });
    const b = r.filter(
      (w) => Math.hypot(w.x - a.clientX, w.y - a.clientY) <= Us
    );
    if (b.length >= Ds && n - o > Bs) {
      o = n, e(
        "friction",
        {
          kind: "rage_click",
          selector: u,
          text: d,
          x: Math.round(a.clientX),
          y: Math.round(a.clientY),
          count: b.length,
          url: window.location.href
        },
        n
      );
      return;
    }
    if (!Ws(t)) return;
    const v = window.location.href, E = window.scrollX, O = window.scrollY, x = window.setTimeout(() => {
      p.delete(x);
      const w = c >= n, C = f >= n, M = window.location.href !== v, A = window.scrollX !== E || window.scrollY !== O, R = o >= n;
      !w && !C && !M && !A && !R && e(
        "friction",
        {
          kind: "dead_click",
          selector: u,
          text: d,
          x: Math.round(a.clientX),
          y: Math.round(a.clientY),
          url: v
        },
        n
      );
    }, Fs);
    p.add(x);
  };
  return document.addEventListener("click", s, !0), {
    notifyNetworkActivity() {
      f = Date.now();
    },
    stop() {
      document.removeEventListener("click", s, !0), window.removeEventListener("popstate", S), window.removeEventListener("hashchange", l), history.pushState = g, history.replaceState = y, i?.disconnect();
      for (const a of p)
        window.clearTimeout(a);
      p.clear();
    }
  };
}
const js = /* @__PURE__ */ new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-project-key",
  "x-csrf-token",
  "x-xsrf-token"
]);
function Le(e) {
  const r = {};
  for (const [o, c] of e) {
    const f = o.toLowerCase();
    r[f] = js.has(f) ? "[REDACTED]" : c.slice(0, 512);
  }
  return r;
}
function Hs(e) {
  return e ? e instanceof Headers ? Le(e.entries()) : Array.isArray(e) ? Le(e) : Le(Object.entries(e)) : {};
}
function qs(e) {
  const r = [];
  for (const o of e.split(/\r?\n/)) {
    const c = o.indexOf(":");
    c > 0 && r.push([o.slice(0, c).trim(), o.slice(c + 1).trim()]);
  }
  return Le(r);
}
function ir(e) {
  if (!e) return !0;
  const r = e.toLowerCase();
  return r.includes("json") || r.includes("text/") || r.includes("xml") || r.includes("x-www-form-urlencoded") || r.includes("graphql");
}
function nr(e, r) {
  if (e != null) {
    if (typeof e == "string") return e.slice(0, r);
    if (e instanceof URLSearchParams) return e.toString().slice(0, r);
    if (typeof FormData < "u" && e instanceof FormData) {
      const o = [];
      return e.forEach((c, f) => {
        o.push(`${f}=${typeof c == "string" ? c.slice(0, 128) : "[File]"}`);
      }), o.join("&").slice(0, r);
    }
    return "[Binary payload]";
  }
}
function or(e, r) {
  if (!e) return !1;
  try {
    const o = new URL(e, window.location.href), c = new URL(r, window.location.href);
    return o.origin === c.origin && o.pathname === c.pathname;
  } catch {
    return e.includes(r);
  }
}
function ar(e, r) {
  if (!e) return !1;
  try {
    const o = new URL(e, window.location.href);
    if (o.origin === window.location.origin) return !0;
    for (const c of r) {
      const f = c.trim();
      if (!f) continue;
      if (f === "*" || o.origin === f) return !0;
      const m = f.match(/^(https?):\/\/\*\.(.+)$/i);
      if (m && o.protocol.toLowerCase() === `${m[1].toLowerCase()}:`) {
        const p = `.${m[2].toLowerCase()}`;
        if (o.hostname.toLowerCase().endsWith(p)) return !0;
      }
    }
    return !1;
  } catch {
    return !1;
  }
}
const Vs = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/i;
function Xe(e) {
  const r = new Uint8Array(e);
  if (typeof crypto < "u" && typeof crypto.getRandomValues == "function")
    crypto.getRandomValues(r);
  else
    for (let o = 0; o < e; o += 1)
      r[o] = Math.random() * 256 | 0;
  return r.every((o) => o === 0) && (r[e - 1] = 1), Array.from(r, (o) => o.toString(16).padStart(2, "0")).join("");
}
function Ot(e) {
  if (!e) return;
  const r = e.trim().match(Vs);
  return r ? r[1].toLowerCase() : void 0;
}
function Gs(e, r) {
  const o = window.fetch ? window.fetch.bind(window) : void 0, c = XMLHttpRequest.prototype.open, f = XMLHttpRequest.prototype.send, m = XMLHttpRequest.prototype.setRequestHeader;
  o && (window.fetch = async (h, g) => {
    const y = typeof h == "string" ? h : h instanceof URL ? h.toString() : h.url;
    if (or(y, r.ingestEndpoint))
      return o(h, g);
    r.onActivity?.();
    const S = Date.now(), l = (g?.method ?? (typeof h == "object" && "method" in h ? h.method : "GET")).toUpperCase(), i = g?.headers ?? (typeof h == "object" && "headers" in h ? h.headers : void 0);
    let s = g, a = i, t;
    if (ar(y, r.propagateOrigins ?? []) && (r.sessionId && r.sessionHeaderName || r.propagateTraceContext)) {
      const b = new Headers(i);
      if (r.sessionId && r.sessionHeaderName && !b.has(r.sessionHeaderName) && b.set(r.sessionHeaderName, r.sessionId), r.propagateTraceContext) {
        const v = Ot(b.get("traceparent"));
        v ? t = v : b.has("traceparent") || (t = Xe(16), b.set("traceparent", `00-${t}-${Xe(8)}-01`));
      }
      s = { ...g, headers: b }, a = b;
    } else i && (t = Ot(new Headers(i).get("traceparent")));
    const u = Hs(a), d = r.captureBodies ? nr(g?.body, r.maxBodyBytes) : void 0;
    try {
      const b = await o(h, s), v = Date.now() - S, E = Le(b.headers.entries());
      let O;
      if (r.captureBodies && ir(b.headers.get("content-type")))
        try {
          O = (await b.clone().text()).slice(0, r.maxBodyBytes);
        } catch {
        }
      const x = Date.now() - S;
      return e("network", {
        transport: "fetch",
        method: l,
        url: y,
        page_url: window.location.href,
        status: b.status,
        duration_ms: x,
        ttfb_ms: v,
        trace_id: t,
        request_headers: u,
        response_headers: E,
        request_body: d,
        response_body: O
      }, S), b;
    } catch (b) {
      throw e("network", {
        transport: "fetch",
        method: l,
        url: y,
        page_url: window.location.href,
        status: 0,
        duration_ms: Date.now() - S,
        trace_id: t,
        request_headers: u,
        request_body: d,
        error: b instanceof Error ? b.message : String(b)
      }, S), b;
    }
  });
  const p = /* @__PURE__ */ new WeakMap();
  return XMLHttpRequest.prototype.open = function(h, g, y, S, l) {
    const i = typeof g == "string" ? g : g.toString();
    return p.set(this, {
      method: h.toUpperCase(),
      url: i,
      headers: [],
      started: 0,
      skip: or(i, r.ingestEndpoint)
    }), c.call(this, h, g, y ?? !0, S ?? null, l ?? null);
  }, XMLHttpRequest.prototype.setRequestHeader = function(h, g) {
    const y = p.get(this);
    return y && !y.skip && y.headers.push([h, g]), m.call(this, h, g);
  }, XMLHttpRequest.prototype.send = function(h) {
    const g = p.get(this);
    if (g && !g.skip) {
      r.onActivity?.(), g.started = Date.now();
      const y = ar(g.url, r.propagateOrigins ?? []);
      if (y && r.sessionId && r.sessionHeaderName) {
        const s = r.sessionHeaderName.toLowerCase();
        if (!g.headers.some(([a]) => a.toLowerCase() === s))
          try {
            m.call(this, r.sessionHeaderName, r.sessionId), g.headers.push([r.sessionHeaderName, r.sessionId]);
          } catch {
          }
      }
      const S = g.headers.find(([s]) => s.toLowerCase() === "traceparent")?.[1];
      if (g.traceId = Ot(S), y && r.propagateTraceContext && !S) {
        const s = Xe(16), a = `00-${s}-${Xe(8)}-01`;
        try {
          m.call(this, "traceparent", a), g.headers.push(["traceparent", a]), g.traceId = s;
        } catch {
        }
      }
      const l = r.captureBodies ? nr(h, r.maxBodyBytes) : void 0;
      let i;
      this.addEventListener("readystatechange", () => {
        this.readyState === XMLHttpRequest.HEADERS_RECEIVED && i === void 0 && (i = Date.now() - g.started);
      }), this.addEventListener("loadend", () => {
        const s = qs(this.getAllResponseHeaders() || ""), a = this.getResponseHeader("content-type");
        let t;
        if (r.captureBodies && ir(a))
          try {
            !this.responseType || this.responseType === "text" ? t = (this.responseText || "").slice(0, r.maxBodyBytes) : this.responseType === "json" && this.response !== void 0 && (t = JSON.stringify(this.response).slice(0, r.maxBodyBytes));
          } catch {
          }
        e("network", {
          transport: "xhr",
          method: g.method,
          url: g.url,
          page_url: window.location.href,
          status: this.status,
          duration_ms: Date.now() - g.started,
          ttfb_ms: i,
          trace_id: g.traceId,
          request_headers: Le(g.headers),
          response_headers: s,
          request_body: l,
          response_body: t
        }, g.started);
      });
    }
    return f.call(this, h);
  }, () => {
    o && (window.fetch = o), XMLHttpRequest.prototype.open = c, XMLHttpRequest.prototype.send = f, XMLHttpRequest.prototype.setRequestHeader = m;
  };
}
var Js = Object.create, _r = Object.defineProperty, Xs = Object.getOwnPropertyDescriptor, Ys = Object.getOwnPropertyNames, Ks = Object.getPrototypeOf, Qs = Object.prototype.hasOwnProperty, z = (e, r) => () => (r || (e((r = { exports: {} }).exports, r, r.exports), e = null), r.exports), Zs = (e, r, o, c) => {
  if (r && typeof r == "object" || typeof r == "function") for (var f = Ys(r), m = 0, p = f.length, h; m < p; m++)
    h = f[m], !Qs.call(e, h) && h !== o && _r(e, h, {
      get: ((g) => r[g]).bind(null, h),
      enumerable: !(c = Xs(r, h)) || c.enumerable
    });
  return e;
}, ei = (e, r, o) => (o = e != null ? Js(Ks(e)) : {}, Zs(_r(o, "default", {
  value: e,
  enumerable: !0
}), e)), Z = /* @__PURE__ */ (function(e) {
  return e[e.Document = 0] = "Document", e[e.DocumentType = 1] = "DocumentType", e[e.Element = 2] = "Element", e[e.Text = 3] = "Text", e[e.CDATA = 4] = "CDATA", e[e.Comment = 5] = "Comment", e;
})({}), lr = {
  Node: [
    "childNodes",
    "parentNode",
    "parentElement",
    "textContent",
    "ownerDocument",
    "firstChild",
    "lastChild",
    "nextSibling",
    "previousSibling"
  ],
  ShadowRoot: ["host", "styleSheets"],
  Element: [
    "shadowRoot",
    "querySelector",
    "querySelectorAll"
  ],
  MutationObserver: []
}, ur = {
  Node: ["contains", "getRootNode"],
  ShadowRoot: ["getSelection"],
  Element: [],
  MutationObserver: ["constructor"]
}, Ue = {}, _t = {}, cr = 0;
function ti(e) {
  const r = globalThis?.Zone?.__symbol__?.(e);
  if (r && globalThis[r]) return globalThis[r];
}
function zt(e) {
  if (Ue[e]) return Ue[e];
  const r = (ti(e) || globalThis[e]).prototype, o = e in lr ? lr[e] : void 0, c = !!(o && o.every((h) => !!Object.getOwnPropertyDescriptor(r, h)?.get?.toString().includes("[native code]"))), f = e in ur ? ur[e] : void 0, m = !!(f && f.every((h) => typeof r[h] == "function" && r[h]?.toString().includes("[native code]")));
  if (c && m)
    return Ue[e] = r, r;
  let p;
  try {
    p = document.createElement("iframe"), p.style.display = "none", document.body.appendChild(p);
    const h = p.contentWindow[e].prototype;
    if (!h) throw new Error("no prototype on untainted constructor");
    const g = navigator.userAgent;
    return g.includes("Safari") && !g.includes("Chrome") ? (p.classList.add("rr-block"), p.setAttribute("__rrwebUntaintedMutationObserver", ""), _t[e] = () => p?.remove()) : p.remove(), Ue[e] = h, h;
  } catch {
    return p?.remove(), r;
  }
}
var Ye = {};
function fe(e, r, o) {
  const c = Ye[e]?.[o];
  if (c) return c.call(r);
  const f = zt(e), m = Object.getOwnPropertyDescriptor(f, o)?.get;
  return m ? ((Ye[e] || (Ye[e] = {}))[o] = m, m.call(r)) : r[o];
}
var Et = {};
function kr(e, r, o) {
  const c = `${e}.${String(o)}`;
  if (Et[c]) return Et[c].bind(r);
  const f = zt(e)[o];
  return typeof f != "function" ? r[o] : (Et[c] = f, f.bind(r));
}
function ri(e) {
  return fe("Node", e, "ownerDocument");
}
function si(e) {
  return fe("Node", e, "childNodes");
}
function ii(e) {
  return fe("Node", e, "parentNode");
}
function ni(e) {
  return fe("Node", e, "parentElement");
}
function oi(e) {
  return fe("Node", e, "textContent");
}
function ai(e) {
  return fe("Node", e, "firstChild");
}
function li(e) {
  return fe("Node", e, "lastChild");
}
function ui(e) {
  return fe("Node", e, "nextSibling");
}
function ci(e) {
  return fe("Node", e, "previousSibling");
}
function fi(e, r) {
  return kr("Node", e, "contains")(r);
}
function hi(e) {
  return kr("Node", e, "getRootNode")();
}
function di(e) {
  return !e || !("host" in e) ? null : fe("ShadowRoot", e, "host");
}
function pi(e) {
  return e.styleSheets;
}
function mi(e) {
  return !e || !("shadowRoot" in e) ? null : fe("Element", e, "shadowRoot");
}
function gi(e, r) {
  return fe("Element", e, "querySelector")(r);
}
function yi(e, r) {
  return fe("Element", e, "querySelectorAll")(r);
}
function wi() {
  const e = zt("MutationObserver");
  cr++;
  let r = !1;
  return [e.constructor, () => {
    if (r || (r = !0, --cr !== 0)) return;
    const o = _t.MutationObserver;
    if (o)
      try {
        o();
      } finally {
        delete Ue.MutationObserver, delete _t.MutationObserver;
      }
  }];
}
var Nr = Date.now;
/* @__PURE__ */ /[1-9][0-9]{12}/.test(Date.now().toString()) || (Nr = () => (/* @__PURE__ */ new Date()).getTime());
function vi(e, r, o) {
  try {
    if (!(r in e)) return () => {
    };
    const c = e[r], f = o(c);
    return typeof f == "function" && (f.prototype = f.prototype || {}, Object.defineProperties(f, { __rrweb_original__: {
      enumerable: !1,
      value: c
    } })), e[r] = f, () => {
      e[r] = c;
    };
  } catch {
    return () => {
    };
  }
}
var re = {
  ownerDocument: ri,
  childNodes: si,
  parentNode: ii,
  parentElement: ni,
  textContent: oi,
  firstChild: ai,
  lastChild: li,
  nextSibling: ui,
  previousSibling: ci,
  contains: fi,
  getRootNode: hi,
  host: di,
  styleSheets: pi,
  shadowRoot: mi,
  querySelector: gi,
  querySelectorAll: yi,
  nowTimestamp: Nr,
  mutationObserverCtor: wi,
  patch: vi
};
function Lr(e) {
  return e.nodeType === e.ELEMENT_NODE;
}
function Fe(e) {
  const r = e && "host" in e && "mode" in e && re.host(e) || null;
  return !!(r && "shadowRoot" in r && re.shadowRoot(r) === e);
}
function $e(e) {
  return Object.prototype.toString.call(e) === "[object ShadowRoot]";
}
function bi(e) {
  return e.includes(" background-clip: text;") && !e.includes(" -webkit-background-clip: text;") && (e = e.replace(/\sbackground-clip:\s*text;/g, " -webkit-background-clip: text; background-clip: text;")), e;
}
function Si(e) {
  const { cssText: r } = e;
  if (r.split('"').length < 3) return r;
  const o = ["@import", `url(${JSON.stringify(e.href)})`];
  return e.layerName === "" ? o.push("layer") : e.layerName && o.push(`layer(${e.layerName})`), e.supportsText && o.push(`supports(${e.supportsText})`), e.media.length && o.push(e.media.mediaText), o.join(" ") + ";";
}
function kt(e) {
  try {
    const r = e.rules || e.cssRules;
    if (!r) return null;
    let o = e.href;
    return !o && e.ownerNode && (o = e.ownerNode.baseURI), bi(Array.from(r, (c) => Pr(c, o)).join(""));
  } catch {
    return null;
  }
}
function Pr(e, r) {
  if (Ci(e)) {
    let o;
    try {
      o = kt(e.styleSheet) || Si(e);
    } catch {
      o = e.cssText;
    }
    return e.styleSheet.href ? at(o, e.styleSheet.href) : o;
  } else {
    let o = e.cssText;
    return Oi(e) && e.selectorText.includes(":") && (o = xi(o)), r ? at(o, r) : o;
  }
}
function xi(e) {
  return e.replace(/(\[(?:[\w-]+)[^\\])(:(?:[\w-]+)\])/gm, "$1\\$2");
}
function Ci(e) {
  return "styleSheet" in e;
}
function Oi(e) {
  return "selectorText" in e;
}
var Tr = class {
  constructor() {
    k(this, "idNodeMap", /* @__PURE__ */ new Map());
    k(this, "nodeMetaMap", /* @__PURE__ */ new WeakMap());
  }
  getId(e) {
    return e ? this.getMeta(e)?.id ?? -1 : -1;
  }
  getNode(e) {
    return this.idNodeMap.get(e) || null;
  }
  getIds() {
    return Array.from(this.idNodeMap.keys());
  }
  getMeta(e) {
    return this.nodeMetaMap.get(e) || null;
  }
  removeNodeFromMap(e) {
    const r = this.getId(e);
    this.idNodeMap.delete(r), e.childNodes && e.childNodes.forEach((c) => this.removeNodeFromMap(c));
    const o = re.shadowRoot(e);
    o && this.removeNodeFromMap(o);
  }
  has(e) {
    return this.idNodeMap.has(e);
  }
  hasNode(e) {
    return this.nodeMetaMap.has(e);
  }
  add(e, r) {
    const o = r.id;
    this.idNodeMap.set(o, e), this.nodeMetaMap.set(e, r);
  }
  replace(e, r) {
    const o = this.getNode(e);
    if (o) {
      const c = this.nodeMetaMap.get(o);
      c && this.nodeMetaMap.set(r, c);
    }
    this.idNodeMap.set(e, r);
  }
  reset() {
    this.idNodeMap = /* @__PURE__ */ new Map(), this.nodeMetaMap = /* @__PURE__ */ new WeakMap();
  }
};
function Ei() {
  return new Tr();
}
function nt({ element: e, maskInputOptions: r, tagName: o, type: c, value: f, maskInputFn: m }) {
  let p = f || "";
  const h = c && Ce(c);
  return (r[o.toLowerCase()] || h && r[h]) && (m ? p = m(p, e) : p = "*".repeat(p.length)), p;
}
function Ce(e) {
  return e.toLowerCase();
}
var fr = "__rrweb_original__";
function Mi(e) {
  const r = e.getContext("2d");
  if (!r) return !0;
  const o = 50;
  for (let c = 0; c < e.width; c += o) for (let f = 0; f < e.height; f += o) {
    const m = r.getImageData, p = fr in m ? m[fr] : m;
    if (new Uint32Array(p.call(r, c, f, Math.min(o, e.width - c), Math.min(o, e.height - f)).data.buffer).some((h) => h !== 0)) return !1;
  }
  return !0;
}
function ot(e) {
  const r = e.type;
  return e.hasAttribute("data-rr-is-password") ? "password" : r ? Ce(r) : null;
}
function Dr(e, r) {
  let o;
  try {
    o = new URL(e, r ?? window.location.href);
  } catch {
    return null;
  }
  return o.pathname.match(/\.([0-9a-z]+)(?:$)/i)?.[1] ?? null;
}
function Ri(e) {
  let r = "";
  return e.indexOf("//") > -1 ? r = e.split("/").slice(0, 3).join("/") : r = e.split("/")[0], r = r.split("?")[0], r;
}
var Ii = /url\((?:(')([^']*)'|(")(.*?)"|([^)]*))\)/gm, Ai = /^(?:[a-z+]+:)?\/\//i, _i = /^www\..*/i, ki = /^(data:)([^,]*),(.*)/i, Ni = /^blob:/i;
function at(e, r) {
  return (e || "").replace(Ii, (o, c, f, m, p, h) => {
    const g = f || p || h, y = c || m || "";
    if (!g) return o;
    if (Ai.test(g) || _i.test(g)) return `url(${y}${g}${y})`;
    if (ki.test(g) || Ni.test(g)) return `url(${y}${g}${y})`;
    if (g[0] === "#") return `url(${y}${g}${y})`;
    if (g[0] === "/") return `url(${y}${Ri(r) + g}${y})`;
    const S = g.split("#")[0], l = g.substring(S.length), i = r.split("#")[0].split("/"), s = S.split("/");
    i.pop();
    for (const a of s) a !== "." && (a === ".." ? i.pop() : i.push(a));
    return `url(${y}${i.join("/")}${l}${y})`;
  });
}
var Ur = "(?:/\\*[^*]*\\*/)|[\\s;]", Li = new RegExp(`${Ur}|\\b(0)px?`, "g"), Pi = new RegExp(Ur, "g");
function Ke(e, r = !1) {
  return r ? e.replace(Pi, "") : e.replace(Li, "$1");
}
function Ti(e, r, o = !1) {
  const c = Array.from(r.childNodes), f = [];
  let m = 0;
  if (c.length > 1 && e && typeof e == "string") {
    let p = Ke(e, o);
    const h = p.length / e.length;
    for (let g = 1; g < c.length; g++) if (c[g].textContent && typeof c[g].textContent == "string") {
      const y = Ke(c[g].textContent, o), S = 100;
      let l = 3;
      for (; l < y.length && (y[l].match(/[a-zA-Z0-9]/) || y.indexOf(y.substring(0, l), 1) !== -1); l++)
        ;
      for (; l < y.length; l++) {
        let i = y.substring(0, l), s = p.split(i), a = -1;
        if (s.length === 2) a = s[0].length;
        else if (s.length > 2 && s[0] === "" && c[g - 1].textContent !== "") a = p.indexOf(i, 1);
        else if (s.length === 1) {
          if (i = i.substring(0, i.length - 1), s = p.split(i), s.length <= 1)
            return f.push(e), f;
          l = 101;
        } else l === y.length - 1 && (a = p.indexOf(i));
        if (s.length >= 2 && l > S) {
          const t = c[g - 1].textContent;
          if (t && typeof t == "string") {
            const n = Ke(t).length;
            a = p.indexOf(i, n);
          }
          a === -1 && (a = s[0].length);
        }
        if (a !== -1) {
          let t = Math.floor(a / h);
          for (; t > 0 && t < e.length; ) {
            if (m += 1, m > 50 * c.length)
              return f.push(e), f;
            const n = Ke(e.substring(0, t), o);
            if (n.length === a) {
              f.push(e.substring(0, t)), e = e.substring(t), p = p.substring(a);
              break;
            } else n.length < a ? t += Math.max(1, Math.floor((a - n.length) / h)) : t -= Math.max(1, Math.floor((n.length - a) * h));
          }
          break;
        }
      }
    }
  }
  return f.push(e), f;
}
function Di(e, r) {
  return Ti(e, r).join("/* rr_split */");
}
var Ui = 1, Bi = /* @__PURE__ */ new RegExp("[^a-z0-9-_:]");
function Br() {
  return Ui++;
}
function Fi(e) {
  if (e instanceof HTMLFormElement) return "form";
  const r = Ce(e.tagName);
  return Bi.test(r) ? "div" : r;
}
var Ie, hr, $i = /^[^ \t\n\r\u000c]+/, Wi = /^[, \t\n\r\u000c]+/;
function zi(e, r) {
  if (r.trim() === "") return r;
  let o = 0;
  function c(m) {
    let p;
    const h = m.exec(r.substring(o));
    return h ? (p = h[0], o += p.length, p) : "";
  }
  const f = [];
  for (; c(Wi), !(o >= r.length); ) {
    let m = c($i);
    if (m.slice(-1) === ",")
      m = _e(e, m.substring(0, m.length - 1)), f.push(m);
    else {
      let p = "";
      m = _e(e, m);
      let h = !1;
      for (; ; ) {
        const g = r.charAt(o);
        if (g === "") {
          f.push((m + p).trim());
          break;
        } else if (h)
          g === ")" && (h = !1);
        else if (g === ",") {
          o += 1, f.push((m + p).trim());
          break;
        } else g === "(" && (h = !0);
        p += g, o += 1;
      }
    }
  }
  return f.join(", ");
}
var dr = /* @__PURE__ */ new WeakMap();
function _e(e, r) {
  return !r || r.trim() === "" ? r : jt(e, r);
}
function ji(e) {
  return !!(e.tagName === "svg" || e.ownerSVGElement);
}
function jt(e, r) {
  let o = dr.get(e);
  if (o || (o = e.createElement("a"), dr.set(e, o)), !r) r = "";
  else if (r.startsWith("blob:") || r.startsWith("data:")) return r;
  return o.setAttribute("href", r), o.href;
}
function Fr(e, r, o, c) {
  return c && (o === "src" || o === "href" && !(r === "use" && c[0] === "#") || o === "xlink:href" && c[0] !== "#" || o === "background" && [
    "table",
    "td",
    "th"
  ].includes(r) ? _e(e, c) : o === "srcset" ? zi(e, c) : o === "style" ? at(c, jt(e)) : r === "object" && o === "data" ? _e(e, c) : c);
}
function $r(e, r, o) {
  return ["video", "audio"].includes(e) && Ce(r) === "autoplay";
}
function Wr(e, r, o) {
  try {
    if (typeof r == "string") {
      if (e.classList.contains(r)) return !0;
    } else for (let c = e.classList.length; c--; ) {
      const f = e.classList[c];
      if (r.test(f)) return !0;
    }
    if (o) return e.matches(o);
  } catch {
  }
  return !1;
}
function lt(e, r, o) {
  if (!e) return !1;
  if (e.nodeType !== e.ELEMENT_NODE)
    return o ? lt(re.parentNode(e), r, o) : !1;
  for (let c = e.classList.length; c--; ) {
    const f = e.classList[c];
    if (r.test(f)) return !0;
  }
  return o ? lt(re.parentNode(e), r, o) : !1;
}
function zr(e, r, o, c) {
  let f;
  if (Lr(e)) {
    if (f = e, !re.childNodes(f).length) return !1;
  } else {
    if (re.parentElement(e) === null) return !1;
    f = re.parentElement(e);
  }
  try {
    if (typeof r == "string") {
      if (c) {
        if (f.closest(`.${r}`)) return !0;
      } else if (f.classList.contains(r)) return !0;
    } else if (lt(f, r, c)) return !0;
    if (o) {
      if (c) {
        if (f.closest(o)) return !0;
      } else if (f.matches(o)) return !0;
    }
  } catch {
  }
  return !1;
}
function Hi(e, r, o) {
  const c = e.contentWindow;
  if (!c) return;
  let f = !1, m;
  try {
    m = c.document.readyState;
  } catch {
    return;
  }
  if (m !== "complete") {
    const h = setTimeout(() => {
      f || (r(), f = !0);
    }, o);
    e.addEventListener("load", () => {
      clearTimeout(h), f = !0, r();
    });
    return;
  }
  const p = "about:blank";
  if (c.location.href !== p || e.src === p || e.src === "")
    return setTimeout(r, 0), e.addEventListener("load", r);
  e.addEventListener("load", r);
}
function qi(e, r, o) {
  let c = !1, f;
  try {
    f = e.sheet;
  } catch {
    return;
  }
  if (f) return;
  const m = setTimeout(() => {
    c || (r(), c = !0);
  }, o);
  e.addEventListener("load", () => {
    clearTimeout(m), c = !0, r();
  });
}
function Vi(e, r) {
  const { doc: o, mirror: c, blockClass: f, blockSelector: m, needsMask: p, inlineStylesheet: h, maskInputOptions: g = {}, maskTextFn: y, maskInputFn: S, dataURLOptions: l = {}, inlineImages: i, recordCanvas: s, keepIframeSrcFn: a, newlyAddedElement: t = !1, cssCaptured: n = !1 } = r, u = Gi(o, c);
  switch (e.nodeType) {
    case e.DOCUMENT_NODE:
      return e.compatMode !== "CSS1Compat" ? {
        type: Z.Document,
        childNodes: [],
        compatMode: e.compatMode
      } : {
        type: Z.Document,
        childNodes: []
      };
    case e.DOCUMENT_TYPE_NODE:
      return {
        type: Z.DocumentType,
        name: e.name,
        publicId: e.publicId,
        systemId: e.systemId,
        rootId: u
      };
    case e.ELEMENT_NODE:
      return Xi(e, {
        doc: o,
        blockClass: f,
        blockSelector: m,
        inlineStylesheet: h,
        maskInputOptions: g,
        maskInputFn: S,
        dataURLOptions: l,
        inlineImages: i,
        recordCanvas: s,
        keepIframeSrcFn: a,
        newlyAddedElement: t,
        rootId: u
      });
    case e.TEXT_NODE:
      return Ji(e, {
        doc: o,
        needsMask: p,
        maskTextFn: y,
        rootId: u,
        cssCaptured: n
      });
    case e.CDATA_SECTION_NODE:
      return {
        type: Z.CDATA,
        textContent: "",
        rootId: u
      };
    case e.COMMENT_NODE:
      return {
        type: Z.Comment,
        textContent: re.textContent(e) || "",
        rootId: u
      };
    default:
      return !1;
  }
}
function Gi(e, r) {
  if (!r.hasNode(e)) return;
  const o = r.getId(e);
  return o === 1 ? void 0 : o;
}
function Ji(e, r) {
  const { needsMask: o, maskTextFn: c, rootId: f, cssCaptured: m } = r, p = re.parentNode(e), h = p && p.tagName;
  let g = "";
  const y = h === "STYLE" ? !0 : void 0, S = h === "SCRIPT" ? !0 : void 0;
  return S ? g = "SCRIPT_PLACEHOLDER" : m || (g = re.textContent(e), y && g && (g = at(g, jt(r.doc)))), !y && !S && g && o && (g = c ? c(g, re.parentElement(e)) : g.replace(/[\S]/g, "*")), {
    type: Z.Text,
    textContent: g || "",
    rootId: f
  };
}
function Xi(e, r) {
  const { doc: o, blockClass: c, blockSelector: f, inlineStylesheet: m, maskInputOptions: p = {}, maskInputFn: h, dataURLOptions: g = {}, inlineImages: y, recordCanvas: S, keepIframeSrcFn: l, newlyAddedElement: i = !1, rootId: s } = r, a = Wr(e, c, f), t = Fi(e);
  let n = {};
  const u = e.attributes.length;
  for (let b = 0; b < u; b++) {
    const v = e.attributes[b];
    $r(t, v.name, v.value) || (n[v.name] = Fr(o, t, Ce(v.name), v.value));
  }
  if (t === "link" && m) {
    const b = Array.from(o.styleSheets).find((E) => E.href === e.href);
    let v = null;
    b && (v = kt(b)), v && (delete n.rel, delete n.href, n._cssText = v);
  }
  if (t === "style" && e.sheet) {
    let b = kt(e.sheet);
    b && (e.childNodes.length > 1 && (b = Di(b, e)), n._cssText = b);
  }
  if ([
    "input",
    "textarea",
    "select"
  ].includes(t)) {
    const b = e.value, v = e.checked;
    n.type !== "radio" && n.type !== "checkbox" && n.type !== "submit" && n.type !== "button" && b ? n.value = nt({
      element: e,
      type: ot(e),
      tagName: t,
      value: b,
      maskInputOptions: p,
      maskInputFn: h
    }) : v && (n.checked = v);
  }
  if (t === "option" && (e.selected && !p.select ? n.selected = !0 : delete n.selected), t === "dialog" && e.open && (n.rr_open_mode = e.matches("dialog:modal") ? "modal" : "non-modal"), t === "canvas" && S) {
    if (e.__context === "2d")
      Mi(e) || (n.rr_dataURL = e.toDataURL(g.type, g.quality));
    else if (!("__context" in e)) {
      const b = e.toDataURL(g.type, g.quality), v = o.createElement("canvas");
      v.width = e.width, v.height = e.height, b !== v.toDataURL(g.type, g.quality) && (n.rr_dataURL = b);
    }
  }
  if (t === "img" && y && !a) {
    Ie || (Ie = o.createElement("canvas"), hr = Ie.getContext("2d"));
    const b = e, v = b.currentSrc || b.getAttribute("src") || "<unknown-src>", E = b.crossOrigin, O = () => {
      b.removeEventListener("load", O);
      try {
        Ie.width = b.naturalWidth, Ie.height = b.naturalHeight, hr.drawImage(b, 0, 0), n.rr_dataURL = Ie.toDataURL(g.type, g.quality);
      } catch (x) {
        if (b.crossOrigin !== "anonymous") {
          b.crossOrigin = "anonymous", b.complete && b.naturalWidth !== 0 ? O() : b.addEventListener("load", O);
          return;
        } else console.warn(`Cannot inline img src=${v}! Error: ${x}`);
      }
      b.crossOrigin === "anonymous" && (E ? n.crossOrigin = E : b.removeAttribute("crossorigin"));
    };
    b.complete && b.naturalWidth !== 0 ? O() : b.addEventListener("load", O);
  }
  if (["audio", "video"].includes(t)) {
    const b = n;
    b.rr_mediaState = e.paused ? "paused" : "played", b.rr_mediaCurrentTime = e.currentTime, b.rr_mediaPlaybackRate = e.playbackRate, b.rr_mediaMuted = e.muted, b.rr_mediaLoop = e.loop, b.rr_mediaVolume = e.volume;
  }
  if (i || (e.scrollLeft && (n.rr_scrollLeft = e.scrollLeft), e.scrollTop && (n.rr_scrollTop = e.scrollTop)), a) {
    const { width: b, height: v } = e.getBoundingClientRect();
    n = {
      class: n.class,
      rr_width: `${b}px`,
      rr_height: `${v}px`
    };
  }
  t === "iframe" && !l(n.src) && (e.contentDocument || (n.rr_src = n.src), delete n.src);
  let d;
  try {
    customElements.get(t) && (d = !0);
  } catch {
  }
  return {
    type: Z.Element,
    tagName: t,
    attributes: n,
    childNodes: [],
    isSVG: ji(e) || void 0,
    needBlock: a,
    rootId: s,
    isCustom: d
  };
}
function V(e) {
  return e == null ? "" : e.toLowerCase();
}
function jr(e) {
  return e === !0 || e === "all" ? {
    script: !0,
    comment: !0,
    headFavicon: !0,
    headWhitespace: !0,
    headMetaSocial: !0,
    headMetaRobots: !0,
    headMetaHttpEquiv: !0,
    headMetaVerification: !0,
    headMetaAuthorship: e === "all",
    headMetaDescKeywords: e === "all",
    headTitleMutations: e === "all"
  } : e || {};
}
function Yi(e, r) {
  if (r.comment && e.type === Z.Comment) return !0;
  if (e.type === Z.Element) {
    if (r.script && (e.tagName === "script" || e.tagName === "link" && (e.attributes.rel === "preload" && e.attributes.as === "script" || e.attributes.rel === "modulepreload") || e.tagName === "link" && e.attributes.rel === "prefetch" && typeof e.attributes.href == "string" && Dr(e.attributes.href) === "js")) return !0;
    if (r.headFavicon && (e.tagName === "link" && e.attributes.rel === "shortcut icon" || e.tagName === "meta" && (V(e.attributes.name).match(/^msapplication-tile(image|color)$/) || V(e.attributes.name) === "application-name" || V(e.attributes.rel) === "icon" || V(e.attributes.rel) === "apple-touch-icon" || V(e.attributes.rel) === "shortcut icon"))) return !0;
    if (e.tagName === "meta") {
      if (r.headMetaDescKeywords && V(e.attributes.name).match(/^description|keywords$/)) return !0;
      if (r.headMetaSocial && (V(e.attributes.property).match(/^(og|twitter|fb):/) || V(e.attributes.name).match(/^(og|twitter):/) || V(e.attributes.name) === "pinterest")) return !0;
      if (r.headMetaRobots && (V(e.attributes.name) === "robots" || V(e.attributes.name) === "googlebot" || V(e.attributes.name) === "bingbot")) return !0;
      if (r.headMetaHttpEquiv && e.attributes["http-equiv"] !== void 0) return !0;
      if (r.headMetaAuthorship && (V(e.attributes.name) === "author" || V(e.attributes.name) === "generator" || V(e.attributes.name) === "framework" || V(e.attributes.name) === "publisher" || V(e.attributes.name) === "progid" || V(e.attributes.property).match(/^article:/) || V(e.attributes.property).match(/^product:/))) return !0;
      if (r.headMetaVerification && (V(e.attributes.name) === "google-site-verification" || V(e.attributes.name) === "yandex-verification" || V(e.attributes.name) === "csrf-token" || V(e.attributes.name) === "p:domain_verify" || V(e.attributes.name) === "verify-v1" || V(e.attributes.name) === "verification" || V(e.attributes.name) === "shopify-checkout-api-token")) return !0;
    }
  }
  return !1;
}
function ke(e, r) {
  const { doc: o, mirror: c, blockClass: f, blockSelector: m, maskTextClass: p, maskTextSelector: h, skipChild: g = !1, inlineStylesheet: y = !0, maskInputOptions: S = {}, maskTextFn: l, maskInputFn: i, slimDOMOptions: s, dataURLOptions: a = {}, inlineImages: t = !1, recordCanvas: n = !1, onSerialize: u, onIframeLoad: d, iframeLoadTimeout: b = 5e3, onStylesheetLoad: v, stylesheetLoadTimeout: E = 5e3, keepIframeSrcFn: O = () => !1, newlyAddedElement: x = !1, cssCaptured: w = !1 } = r;
  let { needsMask: C } = r, { preserveWhiteSpace: M = !0 } = r;
  C || (C = zr(e, p, h, C === void 0));
  const A = Vi(e, {
    doc: o,
    mirror: c,
    blockClass: f,
    blockSelector: m,
    needsMask: C,
    inlineStylesheet: y,
    maskInputOptions: S,
    maskTextFn: l,
    maskInputFn: i,
    dataURLOptions: a,
    inlineImages: t,
    recordCanvas: n,
    keepIframeSrcFn: O,
    newlyAddedElement: x,
    cssCaptured: w
  });
  if (!A)
    return console.warn(e, "not serialized"), null;
  let R;
  c.hasNode(e) ? R = c.getId(e) : Yi(A, s) || !M && A.type === Z.Text && !A.textContent.replace(/^\s+|\s+$/gm, "").length ? R = -2 : R = Br();
  const N = Object.assign(A, { id: R });
  if (c.add(e, N), R === -2) return null;
  u && u(e);
  let L = !g;
  if (N.type === Z.Element) {
    L = L && !N.needBlock, delete N.needBlock;
    const H = re.shadowRoot(e);
    H && $e(H) && (N.isShadowHost = !0);
  }
  if ((N.type === Z.Document || N.type === Z.Element) && L) {
    s.headWhitespace && N.type === Z.Element && N.tagName === "head" && (M = !1);
    const H = {
      doc: o,
      mirror: c,
      blockClass: f,
      blockSelector: m,
      needsMask: C,
      maskTextClass: p,
      maskTextSelector: h,
      skipChild: g,
      inlineStylesheet: y,
      maskInputOptions: S,
      maskTextFn: l,
      maskInputFn: i,
      slimDOMOptions: s,
      dataURLOptions: a,
      inlineImages: t,
      recordCanvas: n,
      preserveWhiteSpace: M,
      onSerialize: u,
      onIframeLoad: d,
      iframeLoadTimeout: b,
      onStylesheetLoad: v,
      stylesheetLoadTimeout: E,
      keepIframeSrcFn: O,
      cssCaptured: !1
    };
    if (!(N.type === Z.Element && N.tagName === "textarea" && N.attributes.value !== void 0)) {
      N.type === Z.Element && N.attributes._cssText !== void 0 && typeof N.attributes._cssText == "string" && (H.cssCaptured = !0);
      for (const ue of Array.from(re.childNodes(e))) {
        const U = ke(ue, H);
        U && N.childNodes.push(U);
      }
    }
    let I = null;
    if (Lr(e) && (I = re.shadowRoot(e))) for (const ue of Array.from(re.childNodes(I))) {
      const U = ke(ue, H);
      U && ($e(I) && (U.isShadow = !0), N.childNodes.push(U));
    }
  }
  const le = re.parentNode(e);
  return le && Fe(le) && $e(le) && (N.isShadow = !0), N.type === Z.Element && N.tagName === "iframe" && !Wr(e, f, m) && Hi(e, () => {
    const H = e.contentDocument;
    if (H && d) {
      const I = ke(H, {
        doc: H,
        mirror: c,
        blockClass: f,
        blockSelector: m,
        needsMask: C,
        maskTextClass: p,
        maskTextSelector: h,
        skipChild: !1,
        inlineStylesheet: y,
        maskInputOptions: S,
        maskTextFn: l,
        maskInputFn: i,
        slimDOMOptions: s,
        dataURLOptions: a,
        inlineImages: t,
        recordCanvas: n,
        preserveWhiteSpace: M,
        onSerialize: u,
        onIframeLoad: d,
        iframeLoadTimeout: b,
        onStylesheetLoad: v,
        stylesheetLoadTimeout: E,
        keepIframeSrcFn: O
      });
      I && d(e, I);
    }
  }, b), N.type === Z.Element && N.tagName === "link" && typeof N.attributes.rel == "string" && (N.attributes.rel === "stylesheet" || N.attributes.rel === "preload" && typeof N.attributes.href == "string" && Dr(N.attributes.href) === "css") && qi(e, () => {
    if (v) {
      const H = ke(e, {
        doc: o,
        mirror: c,
        blockClass: f,
        blockSelector: m,
        needsMask: C,
        maskTextClass: p,
        maskTextSelector: h,
        skipChild: !1,
        inlineStylesheet: y,
        maskInputOptions: S,
        maskTextFn: l,
        maskInputFn: i,
        slimDOMOptions: s,
        dataURLOptions: a,
        inlineImages: t,
        recordCanvas: n,
        preserveWhiteSpace: M,
        onSerialize: u,
        onIframeLoad: d,
        iframeLoadTimeout: b,
        onStylesheetLoad: v,
        stylesheetLoadTimeout: E,
        keepIframeSrcFn: O
      });
      H && v(e, H);
    }
  }, E), N;
}
function Ki(e, r) {
  const { mirror: o = new Tr(), blockClass: c = "rr-block", blockSelector: f = null, maskTextClass: m = "rr-mask", maskTextSelector: p = null, inlineStylesheet: h = !0, inlineImages: g = !1, recordCanvas: y = !1, maskAllInputs: S = !1, maskTextFn: l, maskInputFn: i, slimDOM: s = !1, dataURLOptions: a, preserveWhiteSpace: t, onSerialize: n, onIframeLoad: u, iframeLoadTimeout: d, onStylesheetLoad: b, stylesheetLoadTimeout: v, keepIframeSrcFn: E = () => !1 } = r || {};
  return ke(e, {
    doc: e,
    mirror: o,
    blockClass: c,
    blockSelector: f,
    maskTextClass: m,
    maskTextSelector: p,
    skipChild: !1,
    inlineStylesheet: h,
    maskInputOptions: S === !0 ? {
      color: !0,
      date: !0,
      "datetime-local": !0,
      email: !0,
      month: !0,
      number: !0,
      range: !0,
      search: !0,
      tel: !0,
      text: !0,
      time: !0,
      url: !0,
      week: !0,
      textarea: !0,
      select: !0,
      password: !0
    } : S === !1 ? { password: !0 } : S,
    maskTextFn: l,
    maskInputFn: i,
    slimDOMOptions: jr(s),
    dataURLOptions: a,
    inlineImages: g,
    recordCanvas: y,
    preserveWhiteSpace: t,
    onSerialize: n,
    onIframeLoad: u,
    iframeLoadTimeout: d,
    onStylesheetLoad: b,
    stylesheetLoadTimeout: v,
    keepIframeSrcFn: E,
    newlyAddedElement: !1
  });
}
var Qi = /* @__PURE__ */ z(((e, r) => {
  var o = String, c = function() {
    return {
      isColorSupported: !1,
      reset: o,
      bold: o,
      dim: o,
      italic: o,
      underline: o,
      inverse: o,
      hidden: o,
      strikethrough: o,
      black: o,
      red: o,
      green: o,
      yellow: o,
      blue: o,
      magenta: o,
      cyan: o,
      white: o,
      gray: o,
      bgBlack: o,
      bgRed: o,
      bgGreen: o,
      bgYellow: o,
      bgBlue: o,
      bgMagenta: o,
      bgCyan: o,
      bgWhite: o,
      blackBright: o,
      redBright: o,
      greenBright: o,
      yellowBright: o,
      blueBright: o,
      magentaBright: o,
      cyanBright: o,
      whiteBright: o,
      bgBlackBright: o,
      bgRedBright: o,
      bgGreenBright: o,
      bgYellowBright: o,
      bgBlueBright: o,
      bgMagentaBright: o,
      bgCyanBright: o,
      bgWhiteBright: o
    };
  };
  r.exports = c(), r.exports.createColors = c;
})), me = /* @__PURE__ */ z(((e, r) => {
  r.exports = {};
})), Ht = /* @__PURE__ */ z(((e, r) => {
  var o = Qi(), c = me(), f = class Hr extends Error {
    constructor(p, h, g, y, S, l) {
      super(p), this.name = "CssSyntaxError", this.reason = p, S && (this.file = S), y && (this.source = y), l && (this.plugin = l), typeof h < "u" && typeof g < "u" && (typeof h == "number" ? (this.line = h, this.column = g) : (this.line = h.line, this.column = h.column, this.endLine = g.line, this.endColumn = g.column)), this.setMessage(), Error.captureStackTrace && Error.captureStackTrace(this, Hr);
    }
    setMessage() {
      this.message = this.plugin ? this.plugin + ": " : "", this.message += this.file ? this.file : "<css input>", typeof this.line < "u" && (this.message += ":" + this.line + ":" + this.column), this.message += ": " + this.reason;
    }
    showSourceCode(p) {
      if (!this.source) return "";
      let h = this.source;
      p == null && (p = o.isColorSupported);
      let g = (t) => t, y = (t) => t, S = (t) => t;
      if (p) {
        let { bold: t, gray: n, red: u } = o.createColors(!0);
        y = (d) => t(u(d)), g = (d) => n(d), c && (S = (d) => c(d));
      }
      let l = h.split(/\r?\n/), i = Math.max(this.line - 3, 0), s = Math.min(this.line + 2, l.length), a = String(s).length;
      return l.slice(i, s).map((t, n) => {
        let u = i + 1 + n, d = " " + (" " + u).slice(-a) + " | ";
        if (u === this.line) {
          if (t.length > 160) {
            let v = 20, E = Math.max(0, this.column - v), O = Math.max(this.column + v, this.endColumn + v), x = t.slice(E, O), w = g(d.replace(/\d/g, " ")) + t.slice(0, Math.min(this.column - 1, 19)).replace(/[^\t]/g, " ");
            return y(">") + g(d) + S(x) + `
 ` + w + y("^");
          }
          let b = g(d.replace(/\d/g, " ")) + t.slice(0, this.column - 1).replace(/[^\t]/g, " ");
          return y(">") + g(d) + S(t) + `
 ` + b + y("^");
        }
        return " " + g(d) + S(t);
      }).join(`
`);
    }
    toString() {
      let p = this.showSourceCode();
      return p && (p = `

` + p + `
`), this.name + ": " + this.message + p;
    }
  };
  r.exports = f, f.default = f;
})), qr = /* @__PURE__ */ z(((e, r) => {
  var o = /[\t\n\f\r "#'()/;[\\\]{}]/, c = {
    after: `
`,
    beforeClose: `
`,
    beforeComment: `
`,
    beforeDecl: `
`,
    beforeOpen: " ",
    beforeRule: `
`,
    colon: ": ",
    commentLeft: " ",
    commentRight: " ",
    emptyBody: "",
    indent: "    ",
    semicolon: !1
  };
  function f(S) {
    return S[0].toUpperCase() + S.slice(1);
  }
  function m(S, l) {
    let i = "@" + l.name, s = l.params ? S.rawValue(l, "params") : "", a = l.raws.afterName;
    return typeof a > "u" ? a = s ? " " : "" : a === "" && s && !o.test(s[0]) && (a = " "), i + a + s;
  }
  function p(S) {
    if (!S.prop.startsWith("--")) return !1;
    let l = S.raws.before;
    return typeof l > "u" || !/[^\s;]$/.test(l);
  }
  function h(S, l, i) {
    let s = i.nodes, a = s.length - 1;
    for (; a > 0 && s[a].type === "comment"; )
      a -= 1;
    let t = S.raw(i, "semicolon"), n = i.type === "document";
    for (let u = s.length - 1; u >= 0; u--) {
      let d = s[u], b = a !== u || t;
      !b && u < s.length - 1 && (d.type === "atrule" && !d.nodes || d.type === "decl" && p(d)) && (b = !0), l.push({
        document: n,
        node: d,
        semicolon: b
      });
    }
  }
  function g(S, l, i, s) {
    let a = S.raw(i, "between", "beforeOpen");
    S.builder(s + a + "{", i, "start");
    let t = i.nodes && i.nodes.length, n = () => {
      let u = t ? S.raw(i, "after") : S.raw(i, "after", "emptyBody");
      u && S.builder(u), S.builder("}", i, "end"), i.type === "rule" && i.raws.ownSemicolon && S.builder(i.raws.ownSemicolon, i, "end");
    };
    t ? (l.push(n), h(S, l, i)) : n();
  }
  var y = class Vr {
    constructor(l) {
      this.builder = l;
    }
    atrule(l, i) {
      let s = m(this, l);
      if (l.nodes) this.block(l, s);
      else {
        let a = (l.raws.between || "") + (i ? ";" : "");
        this.builder(s + a, l);
      }
    }
    beforeAfter(l, i) {
      let s;
      l.type === "decl" ? s = this.raw(l, null, "beforeDecl") : l.type === "comment" ? s = this.raw(l, null, "beforeComment") : i === "before" ? s = this.raw(l, null, "beforeRule") : s = this.raw(l, null, "beforeClose");
      let a = l.parent, t = 0;
      for (; a && a.type !== "root"; )
        t += 1, a = a.parent;
      if (s.includes(`
`)) {
        let n = this.raw(l, null, "indent");
        if (n.length) for (let u = 0; u < t; u++) s += n;
      }
      return s;
    }
    block(l, i) {
      let s = this.raw(l, "between", "beforeOpen");
      this.builder(i + s + "{", l, "start");
      let a;
      l.nodes && l.nodes.length ? (this.body(l), a = this.raw(l, "after")) : a = this.raw(l, "after", "emptyBody"), a && this.builder(a), this.builder("}", l, "end");
    }
    body(l) {
      let i = Vr.prototype, s = [
        "atrule",
        "block",
        "body",
        "rule",
        "stringify"
      ].every((t) => this[t] === i[t]), a = [];
      for (h(this, a, l); a.length > 0; ) {
        let t = a.pop();
        if (typeof t == "function") {
          t();
          continue;
        }
        let n = t.node, u = this.raw(n, "before");
        u && this.builder(u), s && n.type === "rule" ? g(this, a, n, this.rawValue(n, "selector")) : s && n.type === "atrule" && n.nodes ? g(this, a, n, m(this, n)) : this.stringify(n, t.semicolon);
      }
    }
    comment(l) {
      let i = this.raw(l, "left", "commentLeft"), s = this.raw(l, "right", "commentRight");
      this.builder("/*" + i + l.text + s + "*/", l);
    }
    decl(l, i) {
      let s = l.raws, a = this.raw(l, "between", "colon"), t = l.prop + a + this.rawValue(l, "value");
      l.important && (t += s.important || " !important"), i && (t += ";"), this.builder(t, l);
    }
    document(l) {
      this.body(l);
    }
    raw(l, i, s) {
      let a;
      if (s || (s = i), i && (a = l.raws[i], typeof a < "u"))
        return a;
      let t = l.parent;
      if (s === "before" && (!t || t.type === "root" && t.first === l || t && t.type === "document"))
        return "";
      if (!t) return c[s];
      let n = l.root(), u = n.rawCache || (n.rawCache = {});
      if (typeof u[s] < "u") return u[s];
      if (s === "before" || s === "after") return this.beforeAfter(l, s);
      {
        let d = "raw" + f(s);
        this[d] ? a = this[d](n, l) : n.walk((b) => {
          if (a = b.raws[i], typeof a < "u") return !1;
        });
      }
      return typeof a > "u" && (a = c[s]), u[s] = a, a;
    }
    rawBeforeClose(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && s.nodes.length > 0 && typeof s.raws.after < "u")
          return i = s.raws.after, i.includes(`
`) && (i = i.replace(/[^\n]+$/, "")), !1;
      }), i && (i = i.replace(/\S/g, "")), i;
    }
    rawBeforeComment(l, i) {
      let s;
      return l.walkComments((a) => {
        if (typeof a.raws.before < "u")
          return s = a.raws.before, s.includes(`
`) && (s = s.replace(/[^\n]+$/, "")), !1;
      }), typeof s > "u" ? s = this.raw(i, null, "beforeDecl") : s && (s = s.replace(/\S/g, "")), s;
    }
    rawBeforeDecl(l, i) {
      let s;
      return l.walkDecls((a) => {
        if (typeof a.raws.before < "u")
          return s = a.raws.before, s.includes(`
`) && (s = s.replace(/[^\n]+$/, "")), !1;
      }), typeof s > "u" ? s = this.raw(i, null, "beforeRule") : s && (s = s.replace(/\S/g, "")), s;
    }
    rawBeforeOpen(l) {
      let i;
      return l.walk((s) => {
        if (s.type !== "decl" && (i = s.raws.between, typeof i < "u"))
          return !1;
      }), i;
    }
    rawBeforeRule(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && (s.parent !== l || l.first !== s) && typeof s.raws.before < "u")
          return i = s.raws.before, i.includes(`
`) && (i = i.replace(/[^\n]+$/, "")), !1;
      }), i && (i = i.replace(/\S/g, "")), i;
    }
    rawColon(l) {
      let i;
      return l.walkDecls((s) => {
        if (typeof s.raws.between < "u")
          return i = s.raws.between.replace(/[^\s:]/g, ""), !1;
      }), i;
    }
    rawEmptyBody(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && s.nodes.length === 0 && (i = s.raws.after, typeof i < "u"))
          return !1;
      }), i;
    }
    rawIndent(l) {
      if (l.raws.indent) return l.raws.indent;
      let i;
      return l.walk((s) => {
        let a = s.parent;
        if (a && a !== l && a.parent && a.parent === l && typeof s.raws.before < "u") {
          let t = s.raws.before.split(`
`);
          return i = t[t.length - 1], i = i.replace(/\S/g, ""), !1;
        }
      }), i;
    }
    rawSemicolon(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && s.nodes.length && s.last.type === "decl" && (i = s.raws.semicolon, typeof i < "u"))
          return !1;
      }), i;
    }
    rawValue(l, i) {
      let s = l[i], a = l.raws[i];
      return a && a.value === s ? a.raw : s;
    }
    root(l) {
      !(l.parent && l.parent.type === "document") && l.source && l.source.input.hasBOM && this.builder("\uFEFF", l, "start"), this.body(l), l.raws.after && this.builder(l.raws.after);
    }
    rule(l) {
      this.block(l, this.rawValue(l, "selector")), l.raws.ownSemicolon && this.builder(l.raws.ownSemicolon, l, "end");
    }
    stringify(l, i) {
      if (!this[l.type]) throw new Error("Unknown AST node type " + l.type + ". Maybe you need to change PostCSS stringifier.");
      this[l.type](l, i);
    }
  };
  r.exports = y, y.default = y;
})), ct = /* @__PURE__ */ z(((e, r) => {
  var o = qr(), c = /(<)(\/?style\b)/gi, f = /(<)(!--)/g;
  function m(y) {
    return y.includes("<") ? y.replace(c, "\\3c $2").replace(f, "\\3c $2") : y;
  }
  function p(y, S, l) {
    let i = [], s = 0, a = 0;
    for (let t = 0; t < y.length; t += 3) {
      let n = a, u = s + y[t].length;
      for (; s < u; ) S[s] === l[a] ? (s += 1, a += 1) : (s += 1, a += 4);
      i.push(l.slice(n, a));
    }
    return i;
  }
  var h = class extends o {
    escapeHTML(y) {
      let S = this.builder, l, i;
      if (this.builder = (a, t, n) => {
        l ? (i += a, l.push(a, t, n)) : a.includes("<") ? (i = a, l = [
          a,
          t,
          n
        ]) : S(a, t, n);
      }, y(), this.builder = S, !l) return;
      let s = m(i);
      if (s === i) for (let a = 0; a < l.length; a += 3) S(l[a], l[a + 1], l[a + 2]);
      else {
        let a = p(l, i, s);
        for (let t = 0; t < l.length; t += 3) S(a[t / 3], l[t + 1], l[t + 2]);
      }
    }
    root(y) {
      y.parent && y.parent.type === "document" ? (this.escapeHTML(() => this.body(y)), y.raws.after && this.builder(y.raws.after)) : this.escapeHTML(() => super.root(y));
    }
  };
  function g(y, S) {
    let l = new h(S);
    y.type === "root" || y.type === "document" ? l.stringify(y) : l.escapeHTML(() => l.stringify(y));
  }
  r.exports = g, g.default = g;
})), ft = /* @__PURE__ */ z(((e, r) => {
  r.exports.isClean = Symbol("isClean"), r.exports.my = Symbol("my");
})), ht = /* @__PURE__ */ z(((e, r) => {
  var o = Ht(), c = qr(), f = ct(), { isClean: m, my: p } = ft();
  function h(S, l) {
    let i = new S.constructor(), s = [[
      S,
      i,
      l
    ]];
    for (; s.length > 0; ) {
      let [a, t, n] = s.pop();
      for (let u in a) {
        if (!Object.prototype.hasOwnProperty.call(a, u) || u === "proxyCache") continue;
        let d = a[u], b = typeof d;
        if (u === "parent" && b === "object")
          n && (t[u] = n);
        else if (u === "source") t[u] = d;
        else if (Array.isArray(d)) {
          let v = [];
          t[u] = v;
          for (let E of d) {
            let O = new E.constructor();
            v.push(O), s.push([
              E,
              O,
              t
            ]);
          }
        } else {
          if (b === "object" && d !== null) {
            let v = new d.constructor();
            s.push([
              d,
              v,
              void 0
            ]), d = v;
          }
          t[u] = d;
        }
      }
    }
    return i;
  }
  function g(S, l) {
    if (l && typeof l.offset < "u") return l.offset;
    let i = 1, s = 1, a = 0;
    for (let t = 0; t < S.length; t++) {
      if (s === l.line && i === l.column) {
        a = t;
        break;
      }
      S[t] === `
` ? (i = 1, s += 1) : i += 1;
    }
    return a;
  }
  var y = class Nt {
    get proxyOf() {
      return this;
    }
    constructor(l = {}) {
      this.raws = {}, this[m] = !1, this[p] = !0;
      for (let i of Object.keys(l))
        if (i !== "__proto__")
          if (i === "nodes") {
            this.nodes = [];
            for (let s of l[i]) typeof s.clone == "function" && s.parent ? this.append(s.clone()) : this.append(s);
          } else this[i] = l[i];
    }
    addToError(l) {
      if (l.postcssNode = this, l.stack && this.source && /\n\s{4}at /.test(l.stack)) {
        let i = this.source;
        l.stack = l.stack.replace(/\n\s{4}at /, `$&${i.input.from}:${i.start.line}:${i.start.column}$&`);
      }
      return l;
    }
    after(l) {
      return this.parent.insertAfter(this, l), this;
    }
    assign(l = {}) {
      for (let i in l) this[i] = l[i];
      return this;
    }
    before(l) {
      return this.parent.insertBefore(this, l), this;
    }
    cleanRaws(l) {
      delete this.raws.before, delete this.raws.after, l || delete this.raws.between;
    }
    clone(l = {}) {
      let i = h(this);
      for (let s in l) i[s] = l[s];
      return i;
    }
    cloneAfter(l = {}) {
      let i = this.clone(l);
      return this.parent.insertAfter(this, i), i;
    }
    cloneBefore(l = {}) {
      let i = this.clone(l);
      return this.parent.insertBefore(this, i), i;
    }
    error(l, i = {}) {
      if (this.source) {
        let { end: s, start: a } = this.rangeBy(i);
        return this.source.input.error(l, {
          column: a.column,
          line: a.line
        }, {
          column: s.column,
          line: s.line
        }, i);
      }
      return new o(l);
    }
    getProxyProcessor() {
      return {
        get(l, i) {
          return i === "proxyOf" ? l : i === "root" ? () => l.root().toProxy() : l[i];
        },
        set(l, i, s) {
          return l[i] === s || (l[i] = s, (i === "prop" || i === "value" || i === "name" || i === "params" || i === "important" || /* c8 ignore next */
          i === "text") && l.markDirty()), !0;
        }
      };
    }
    /* c8 ignore next 3 */
    markClean() {
      this[m] = !0;
    }
    markDirty() {
      if (this[m]) {
        this[m] = !1;
        let l = this;
        for (; l = l.parent; ) l[m] = !1;
      }
    }
    next() {
      if (!this.parent) return;
      let l = this.parent.index(this);
      return this.parent.nodes[l + 1];
    }
    positionBy(l = {}) {
      let i = "document" in this.source.input ? this.source.input.document : this.source.input.css, s = {
        column: this.source.start.column,
        line: this.source.start.line,
        offset: g(i, this.source.start)
      };
      if (l.index) s = this.positionInside(l.index);
      else if (l.word) {
        let a = i.slice(g(i, this.source.start), this.rangeBy().end.offset).indexOf(l.word);
        a !== -1 && (s = this.positionInside(a));
      }
      return s;
    }
    positionInside(l) {
      let i = this.source.start.column, s = this.source.start.line, a = "document" in this.source.input ? this.source.input.document : this.source.input.css, t = g(a, this.source.start), n = t + l;
      for (let u = t; u < n; u++) a[u] === `
` ? (i = 1, s += 1) : i += 1;
      return {
        column: i,
        line: s,
        offset: n
      };
    }
    prev() {
      if (!this.parent) return;
      let l = this.parent.index(this);
      return this.parent.nodes[l - 1];
    }
    rangeBy(l = {}) {
      let i = "document" in this.source.input ? this.source.input.document : this.source.input.css, s = {
        column: this.source.start.column,
        line: this.source.start.line,
        offset: g(i, this.source.start)
      }, a = this.source.end ? {
        column: this.source.end.column + 1,
        line: this.source.end.line,
        offset: typeof this.source.end.offset == "number" ? this.source.end.offset : g(i, this.source.end) + 1
      } : {
        column: s.column + 1,
        line: s.line,
        offset: s.offset + 1
      };
      if (l.word) {
        let t = i.slice(g(i, this.source.start), a.offset).indexOf(l.word);
        t !== -1 && (s = this.positionInside(t), a = this.positionInside(t + l.word.length));
      } else
        l.start ? s = {
          column: l.start.column,
          line: l.start.line,
          offset: g(i, l.start)
        } : typeof l.index == "number" && (s = this.positionInside(l.index)), l.end ? a = {
          column: l.end.column,
          line: l.end.line,
          offset: g(i, l.end)
        } : typeof l.endIndex == "number" ? a = this.positionInside(l.endIndex) : typeof l.index == "number" && (a = this.positionInside(l.index + 1));
      return (a.line < s.line || a.line === s.line && a.column <= s.column) && (a = {
        column: s.column + 1,
        line: s.line,
        offset: s.offset + 1
      }), {
        end: a,
        start: s
      };
    }
    raw(l, i) {
      return new c().raw(this, l, i);
    }
    remove() {
      return this.parent && this.parent.removeChild(this), this.parent = void 0, this;
    }
    replaceWith(...l) {
      if (this.parent) {
        let i = this, s = !1;
        for (let a of l) a === this ? s = !0 : s ? (this.parent.insertAfter(i, a), i = a) : this.parent.insertBefore(i, a);
        s || this.remove();
      }
      return this;
    }
    root() {
      let l = this;
      for (; l.parent && l.parent.type !== "document"; ) l = l.parent;
      return l;
    }
    toJSON(l, i) {
      let s = i == null;
      i = i || /* @__PURE__ */ new Map();
      let a = [], t = [[
        this,
        a,
        0
      ]];
      for (let u = 0; u < t.length; u++) {
        let [d, b, v] = t[u], E = {};
        b[v] = E;
        for (let O in d) {
          if (!Object.prototype.hasOwnProperty.call(d, O) || O === "parent" || O === "proxyCache") continue;
          let x = d[O];
          if (Array.isArray(x)) {
            let w = [];
            E[O] = w;
            for (let C = 0; C < x.length; C++) {
              let M = x[C];
              typeof M == "object" && M.toJSON ? M.toJSON === Nt.prototype.toJSON ? t.push([
                M,
                w,
                C
              ]) : w[C] = M.toJSON(null, i) : w[C] = M;
            }
          } else if (typeof x == "object" && x.toJSON)
            x.toJSON === Nt.prototype.toJSON ? t.push([
              x,
              E,
              O
            ]) : E[O] = x.toJSON(null, i);
          else if (O === "source") {
            if (x == null) continue;
            let w = i.get(x.input);
            w == null && (w = i.size, i.set(x.input, w)), E[O] = {
              end: x.end,
              inputId: w,
              start: x.start
            };
          } else E[O] = x;
        }
      }
      let n = a[0];
      return s && (n.inputs = [...i.keys()].map((u) => u.toJSON())), n;
    }
    toProxy() {
      return this.proxyCache || (this.proxyCache = new Proxy(this, this.getProxyProcessor())), this.proxyCache;
    }
    toString(l = f) {
      l.stringify && (l = l.stringify);
      let i = "";
      return l(this, (s) => {
        i += s;
      }), i;
    }
    warn(l, i, s = {}) {
      let a = { node: this };
      for (let t in s) a[t] = s[t];
      return l.warn(i, a);
    }
  };
  r.exports = y, y.default = y;
})), dt = /* @__PURE__ */ z(((e, r) => {
  var o = ht(), c = class extends o {
    constructor(f) {
      super(f), this.type = "comment";
    }
  };
  r.exports = c, c.default = c;
})), pt = /* @__PURE__ */ z(((e, r) => {
  var o = ht(), c = class extends o {
    get variable() {
      return this.prop.startsWith("--") || this.prop[0] === "$";
    }
    constructor(f) {
      f && typeof f.value < "u" && typeof f.value != "string" && (f = {
        ...f,
        value: String(f.value)
      }), super(f), this.type = "decl";
    }
  };
  r.exports = c, c.default = c;
})), Oe = /* @__PURE__ */ z(((e, r) => {
  var o = dt(), c = pt(), f = ht(), { isClean: m, my: p } = ft(), h, g, y, S;
  function l(a) {
    let t = a.slice();
    for (; t.length > 0; ) {
      let n = t.pop();
      if (delete n.source, n.nodes) {
        n.nodes = n.nodes.slice();
        for (let u of n.nodes) t.push(u);
      }
    }
    return a.slice();
  }
  function i(a) {
    let t = [a];
    for (; t.length > 0; ) {
      let n = t.pop();
      if (n[m] = !1, n.proxyOf.nodes) for (let u of n.proxyOf.nodes) t.push(u);
    }
  }
  var s = class Lt extends f {
    get first() {
      if (this.proxyOf.nodes)
        return this.proxyOf.nodes[0];
    }
    get last() {
      if (this.proxyOf.nodes)
        return this.proxyOf.nodes[this.proxyOf.nodes.length - 1];
    }
    append(...t) {
      for (let n of t) {
        let u = this.normalize(n, this.last);
        for (let d of u) this.proxyOf.nodes.push(d);
      }
      return this.markDirty(), this;
    }
    cleanRaws(t) {
      let n = [this];
      for (; n.length > 0; ) {
        let u = n.pop();
        if (u !== this && u.cleanRaws !== Lt.prototype.cleanRaws) {
          u.cleanRaws(t);
          continue;
        }
        if (f.prototype.cleanRaws.call(u, t), u.nodes) for (let d of u.nodes) n.push(d);
      }
    }
    each(t) {
      if (!this.proxyOf.nodes) return;
      let n = this.getIterator(), u, d;
      for (; this.indexes[n] < this.proxyOf.nodes.length && (u = this.indexes[n], d = t(this.proxyOf.nodes[u], u), d !== !1); )
        this.indexes[n] += 1;
      return delete this.indexes[n], d;
    }
    every(t) {
      return this.nodes.every(t);
    }
    getIterator() {
      this.lastEach || (this.lastEach = 0), this.indexes || (this.indexes = {}), this.lastEach += 1;
      let t = this.lastEach;
      return this.indexes[t] = 0, t;
    }
    getProxyProcessor() {
      return {
        get(t, n) {
          return n === "proxyOf" ? t : t[n] ? n === "each" || typeof n == "string" && n.startsWith("walk") ? (...u) => t[n](...u.map((d) => typeof d == "function" ? (b, v) => d(b.toProxy(), v) : d)) : n === "every" || n === "some" ? (u) => t[n]((d, ...b) => u(d.toProxy(), ...b)) : n === "root" ? () => t.root().toProxy() : n === "nodes" ? t.nodes.map((u) => u.toProxy()) : n === "first" || n === "last" ? t[n].toProxy() : t[n] : t[n];
        },
        set(t, n, u) {
          return t[n] === u || (t[n] = u, (n === "name" || n === "params" || n === "selector") && t.markDirty()), !0;
        }
      };
    }
    index(t) {
      return typeof t == "number" ? t : (t.proxyOf && (t = t.proxyOf), this.proxyOf.nodes.indexOf(t));
    }
    insertAfter(t, n) {
      let u = this.index(t), d = this.normalize(n, this.proxyOf.nodes[u]).reverse();
      u = this.index(t);
      for (let v of d) this.proxyOf.nodes.splice(u + 1, 0, v);
      let b;
      for (let v in this.indexes)
        b = this.indexes[v], u < b && (this.indexes[v] = b + d.length);
      return this.markDirty(), this;
    }
    insertBefore(t, n) {
      let u = this.index(t), d = u === 0 ? "prepend" : !1, b = this.normalize(n, this.proxyOf.nodes[u], d).reverse();
      u = this.index(t);
      for (let E of b) this.proxyOf.nodes.splice(u, 0, E);
      let v;
      for (let E in this.indexes)
        v = this.indexes[E], u <= v && (this.indexes[E] = v + b.length);
      return this.markDirty(), this;
    }
    normalize(t, n) {
      if (typeof t == "string") t = l(g(t).nodes);
      else if (typeof t > "u") t = [];
      else if (Array.isArray(t)) {
        t = t.slice(0);
        for (let u of t) u.parent && u.parent.removeChild(u, "ignore");
      } else if (t.type === "root" && this.type !== "document") {
        t = t.nodes.slice(0);
        for (let u of t) u.parent && u.parent.removeChild(u, "ignore");
      } else if (t.type) t = [t];
      else if (t.prop) {
        if (typeof t.value > "u") throw new Error("Value field is missed in node creation");
        typeof t.value != "string" && (t.value = String(t.value)), t = [new c(t)];
      } else if (t.selector || t.selectors) t = [new S(t)];
      else if (t.name) t = [new h(t)];
      else if (t.text) t = [new o(t)];
      else throw new Error("Unknown node type in node creation");
      return t.map((u) => (u[p] || Lt.rebuild(u), u = u.proxyOf, u.parent && u.parent.removeChild(u), u[m] && i(u), u.raws || (u.raws = {}), typeof u.raws.before > "u" && n && typeof n.raws.before < "u" && (u.raws.before = n.raws.before.replace(/\S/g, "")), u.parent = this.proxyOf, u));
    }
    prepend(...t) {
      t = t.reverse();
      for (let n of t) {
        let u = this.normalize(n, this.first, "prepend").reverse();
        for (let d of u) this.proxyOf.nodes.unshift(d);
        for (let d in this.indexes) this.indexes[d] = this.indexes[d] + u.length;
      }
      return this.markDirty(), this;
    }
    push(t) {
      return t.parent = this, this.proxyOf.nodes.push(t), this;
    }
    removeAll() {
      for (let t of this.proxyOf.nodes) t.parent = void 0;
      return this.proxyOf.nodes = [], this.markDirty(), this;
    }
    removeChild(t) {
      t = this.index(t), this.proxyOf.nodes[t].parent = void 0, this.proxyOf.nodes.splice(t, 1);
      let n;
      for (let u in this.indexes)
        n = this.indexes[u], n >= t && (this.indexes[u] = n - 1);
      return this.markDirty(), this;
    }
    replaceValues(t, n, u) {
      return u || (u = n, n = {}), this.walkDecls((d) => {
        n.props && !n.props.includes(d.prop) || n.fast && !d.value.includes(n.fast) || (d.value = d.value.replace(t, u));
      }), this.markDirty(), this;
    }
    some(t) {
      return this.nodes.some(t);
    }
    walk(t) {
      if (!this.proxyOf.nodes) return;
      let n = [{
        iterator: this.getIterator(),
        node: this.proxyOf
      }];
      for (; n.length > 0; ) {
        let { iterator: u, node: d } = n[n.length - 1], b = d.indexes[u];
        if (b >= d.proxyOf.nodes.length) {
          delete d.indexes[u], n.pop();
          let O = n[n.length - 1];
          O && (O.node.indexes[O.iterator] += 1);
          continue;
        }
        let v = d.proxyOf.nodes[b], E;
        try {
          E = t(v, b);
        } catch (O) {
          throw v.addToError(O);
        }
        if (E === !1) {
          for (let O of n) delete O.node.indexes[O.iterator];
          return !1;
        }
        v.walk && v.proxyOf.nodes ? n.push({
          iterator: v.getIterator(),
          node: v
        }) : d.indexes[u] += 1;
      }
    }
    walkAtRules(t, n) {
      return n ? t instanceof RegExp ? this.walk((u, d) => {
        if (u.type === "atrule" && t.test(u.name)) return n(u, d);
      }) : this.walk((u, d) => {
        if (u.type === "atrule" && u.name === t) return n(u, d);
      }) : (n = t, this.walk((u, d) => {
        if (u.type === "atrule") return n(u, d);
      }));
    }
    walkComments(t) {
      return this.walk((n, u) => {
        if (n.type === "comment") return t(n, u);
      });
    }
    walkDecls(t, n) {
      return n ? t instanceof RegExp ? this.walk((u, d) => {
        if (u.type === "decl" && t.test(u.prop)) return n(u, d);
      }) : this.walk((u, d) => {
        if (u.type === "decl" && u.prop === t) return n(u, d);
      }) : (n = t, this.walk((u, d) => {
        if (u.type === "decl") return n(u, d);
      }));
    }
    walkRules(t, n) {
      return n ? t instanceof RegExp ? this.walk((u, d) => {
        if (u.type === "rule" && t.test(u.selector)) return n(u, d);
      }) : this.walk((u, d) => {
        if (u.type === "rule" && u.selector === t) return n(u, d);
      }) : (n = t, this.walk((u, d) => {
        if (u.type === "rule") return n(u, d);
      }));
    }
  };
  s.registerParse = (a) => {
    g = a;
  }, s.registerRule = (a) => {
    S = a;
  }, s.registerAtRule = (a) => {
    h = a;
  }, s.registerRoot = (a) => {
    y = a;
  }, r.exports = s, s.default = s, s.rebuild = (a) => {
    let t = [a];
    for (; t.length > 0; ) {
      let n = t.pop();
      if (n.type === "atrule" ? Object.setPrototypeOf(n, h.prototype) : n.type === "rule" ? Object.setPrototypeOf(n, S.prototype) : n.type === "decl" ? Object.setPrototypeOf(n, c.prototype) : n.type === "comment" ? Object.setPrototypeOf(n, o.prototype) : n.type === "root" && Object.setPrototypeOf(n, y.prototype), n[p] = !0, n.nodes) for (let u of n.nodes) t.push(u);
    }
  };
})), qt = /* @__PURE__ */ z(((e, r) => {
  var o = Oe(), c = class extends o {
    constructor(f) {
      super(f), this.type = "atrule";
    }
    append(...f) {
      return this.proxyOf.nodes || (this.nodes = []), super.append(...f);
    }
    prepend(...f) {
      return this.proxyOf.nodes || (this.nodes = []), super.prepend(...f);
    }
  };
  r.exports = c, c.default = c, o.registerAtRule(c);
})), Vt = /* @__PURE__ */ z(((e, r) => {
  var o = Oe(), c, f, m = class extends o {
    constructor(p) {
      super({
        type: "document",
        ...p
      }), this.nodes || (this.nodes = []);
    }
    toResult(p = {}) {
      return new c(new f(), this, p).stringify();
    }
  };
  m.registerLazyResult = (p) => {
    c = p;
  }, m.registerProcessor = (p) => {
    f = p;
  }, r.exports = m, m.default = m;
})), Zi = /* @__PURE__ */ z(((e, r) => {
  var o = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict", c = (m, p = 21) => (h = p) => {
    let g = "", y = h | 0;
    for (; y-- > 0; ) g += m[Math.random() * m.length | 0];
    return g;
  }, f = (m = 21) => {
    let p = "", h = m | 0;
    for (; h-- > 0; ) p += o[Math.random() * 64 | 0];
    return p;
  };
  r.exports = {
    nanoid: f,
    customAlphabet: c
  };
})), Gr = /* @__PURE__ */ z(((e, r) => {
  var { existsSync: o, readFileSync: c, realpathSync: f } = me(), { dirname: m, isAbsolute: p, join: h, relative: g, sep: y } = me(), { SourceMapConsumer: S, SourceMapGenerator: l } = me();
  function i(t) {
    try {
      return f(t);
    } catch {
      return t;
    }
  }
  function s(t) {
    return Buffer ? Buffer.from(t, "base64").toString() : window.atob(t);
  }
  var a = class {
    constructor(t, n) {
      if (n.map === !1) return;
      n.unsafeMap && (this.unsafeMap = !0), this.loadAnnotation(t), this.inline = this.startWith(this.annotation, "data:");
      let u = n.map ? n.map.prev : void 0, d = this.loadMap(n.from, u);
      !this.mapFile && n.from && (this.mapFile = n.from), this.mapFile && (this.root = m(this.mapFile)), d && (this.text = d);
    }
    consumer() {
      return this.consumerCache || (this.consumerCache = new S(this.json || this.text)), this.consumerCache;
    }
    decodeInline(t) {
      let n = /^data:application\/json;charset=utf-?8;base64,/, u = /^data:application\/json;base64,/, d = t.match(/^data:application\/json;charset=utf-?8,/) || t.match(/^data:application\/json,/);
      if (d) return decodeURIComponent(t.substr(d[0].length));
      let b = t.match(n) || t.match(u);
      if (b) return s(t.substr(b[0].length));
      let v = t.slice(22);
      throw v = v.slice(0, v.indexOf(",")), new Error("Unsupported source map encoding " + v);
    }
    getAnnotationURL(t) {
      return t.replace(/^\/\*\s*# sourceMappingURL=/, "").trim();
    }
    isMap(t) {
      return typeof t != "object" ? !1 : typeof t.mappings == "string" || typeof t._mappings == "string" || Array.isArray(t.sections);
    }
    loadAnnotation(t) {
      let n = t.match(/\/\*\s*# sourceMappingURL=/g);
      if (!n) return;
      let u = t.lastIndexOf(n.pop()), d = t.indexOf("*/", u);
      u > -1 && d > -1 && (this.annotation = this.getAnnotationURL(t.substring(u, d)));
    }
    loadFile(t, n, u) {
      if (!u && !this.unsafeMap) {
        if (!/\.map$/i.test(t) || !n) return;
        let d = g(i(m(n)), i(t));
        if (d === ".." || d.startsWith(".." + y) || p(d)) return;
      }
      if (this.root = m(t), o(t))
        return this.mapFile = t, c(t, "utf-8").toString().trim();
    }
    loadMap(t, n) {
      if (n === !1) return !1;
      if (n) {
        if (typeof n == "string") return n;
        if (typeof n == "function") {
          let u = n(t);
          if (u) {
            let d = this.loadFile(u, t, !0);
            if (!d) throw new Error("Unable to load previous source map: " + u.toString());
            return d;
          }
        } else {
          if (n instanceof S) return l.fromSourceMap(n).toString();
          if (n instanceof l) return n.toString();
          if (this.isMap(n)) return JSON.stringify(n);
          throw new Error("Unsupported previous source map format: " + n.toString());
        }
      } else {
        if (this.inline) return this.decodeInline(this.annotation);
        if (this.annotation) {
          let u = this.annotation;
          t && (u = h(m(t), u));
          let d = this.loadFile(u, t, !1);
          if (d) try {
            this.json = JSON.parse(d.replace(/^\)]}'[^\n]*\n/, ""));
          } catch {
            return;
          }
          return d;
        }
      }
    }
    startWith(t, n) {
      return t ? t.substr(0, n.length) === n : !1;
    }
    withContent() {
      return !!(this.consumer().sourcesContent && this.consumer().sourcesContent.length > 0);
    }
  };
  r.exports = a, a.default = a;
})), mt = /* @__PURE__ */ z(((e, r) => {
  var { nanoid: o } = Zi(), { isAbsolute: c, resolve: f } = me(), { SourceMapConsumer: m, SourceMapGenerator: p } = me(), { fileURLToPath: h, pathToFileURL: g } = me(), y = Ht(), S = Gr(), l = me(), i = Symbol("lineToIndexCache"), s = !!(m && p), a = !!(f && c);
  function t(u) {
    if (u[i]) return u[i];
    let d = u.css.split(`
`), b = new Array(d.length), v = 0;
    for (let E = 0, O = d.length; E < O; E++)
      b[E] = v, v += d[E].length + 1;
    return u[i] = b, b;
  }
  var n = class {
    get from() {
      return this.file || this.id;
    }
    constructor(u, d = {}) {
      if (u === null || typeof u > "u" || typeof u == "object" && !u.toString) throw new Error(`PostCSS received ${u} instead of CSS string`);
      if (this.css = u.toString(), this.css[0] === "\uFEFF" || this.css[0] === "￾" ? (this.hasBOM = !0, this.css = this.css.slice(1)) : this.hasBOM = !1, this.document = this.css, d.document && (this.document = d.document.toString()), d.from && (!a || /^\w+:\/\//.test(d.from) || c(d.from) ? this.file = d.from : this.file = f(d.from)), a && s) {
        let b = new S(this.css, d);
        if (b.text) {
          this.map = b;
          let v = b.consumer().file;
          !this.file && v && (this.file = this.mapResolve(v));
        }
      }
      this.file || (this.id = "<input css " + o(6) + ">"), this.map && (this.map.file = this.from);
    }
    error(u, d, b, v = {}) {
      let E, O, x, w, C;
      if (d && typeof d == "object") {
        let A = d, R = b;
        if (typeof A.offset == "number") {
          w = A.offset;
          let N = this.fromOffset(w);
          d = N.line, b = N.col;
        } else
          d = A.line, b = A.column, w = this.fromLineAndColumn(d, b);
        if (typeof R.offset == "number") {
          x = R.offset;
          let N = this.fromOffset(x);
          O = N.line, E = N.col;
        } else
          O = R.line, E = R.column, x = this.fromLineAndColumn(R.line, R.column);
      } else if (b)
        w = this.fromLineAndColumn(d, b);
      else {
        w = d;
        let A = this.fromOffset(w);
        d = A.line, b = A.col;
      }
      let M = this.origin(d, b, O, E);
      return M ? C = new y(u, M.endLine === void 0 ? M.line : {
        column: M.column,
        line: M.line
      }, M.endLine === void 0 ? M.column : {
        column: M.endColumn,
        line: M.endLine
      }, M.source, M.file, v.plugin) : C = new y(u, O === void 0 ? d : {
        column: b,
        line: d
      }, O === void 0 ? b : {
        column: E,
        line: O
      }, this.css, this.file, v.plugin), C.input = {
        column: b,
        endColumn: E,
        endLine: O,
        endOffset: x,
        line: d,
        offset: w,
        source: this.css
      }, this.file && (g && (C.input.url = g(this.file).toString()), C.input.file = this.file), C;
    }
    fromLineAndColumn(u, d) {
      return t(this)[u - 1] + d - 1;
    }
    fromOffset(u) {
      let d = t(this), b = d[d.length - 1], v = 0;
      if (u >= b) v = d.length - 1;
      else {
        let E = d.length - 2, O;
        for (; v < E; )
          if (O = v + (E - v >> 1), u < d[O]) E = O - 1;
          else if (u >= d[O + 1]) v = O + 1;
          else {
            v = O;
            break;
          }
      }
      return {
        col: u - d[v] + 1,
        line: v + 1
      };
    }
    mapResolve(u) {
      return /^\w+:\/\//.test(u) ? u : f(this.map.consumer().sourceRoot || this.map.root || ".", u);
    }
    origin(u, d, b, v) {
      if (!this.map) return !1;
      let E = this.map.consumer(), O = E.originalPositionFor({
        column: d - 1,
        line: u
      });
      if (!O.source) return !1;
      let x;
      if (typeof b == "number") {
        let A = E.originalPositionFor({
          column: v - 1,
          line: b
        });
        A.source && (x = A);
      }
      let w;
      c(O.source) ? w = g(O.source) : w = new URL(O.source, g(this.map.mapFile || f(".") + "/"));
      let C = {
        column: O.column + 1,
        endColumn: x && x.column + 1,
        endLine: x && x.line,
        line: O.line,
        url: w.toString()
      };
      if (w.protocol === "file:")
        if (h) C.file = h(w);
        else
          throw new Error("file: protocol is not available in this PostCSS build");
      let M = E.sourceContentFor(O.source);
      return M && (C.source = M), C;
    }
    toJSON() {
      let u = {};
      for (let d of [
        "hasBOM",
        "css",
        "file",
        "id"
      ]) this[d] != null && (u[d] = this[d]);
      return this.map && (u.map = { ...this.map }, u.map.consumerCache && (u.map.consumerCache = void 0)), u;
    }
  };
  r.exports = n, n.default = n, l && l.registerInput && l.registerInput(n);
})), Ve = /* @__PURE__ */ z(((e, r) => {
  var o = Oe(), c, f, m = class extends o {
    constructor(p) {
      super(p), this.type = "root", this.nodes || (this.nodes = []);
    }
    normalize(p, h, g) {
      let y = /* @__PURE__ */ new Set();
      for (let l of Array.isArray(p) ? p : [p]) l && typeof l == "object" && !l.parent && l.raws && typeof l.raws.before < "u" && y.add(l.raws);
      let S = super.normalize(p);
      if (h) {
        if (g === "prepend")
          this.nodes.length > 1 ? h.raws.before = this.nodes[1].raws.before : delete h.raws.before;
        else if (this.first !== h)
          for (let l of S) y.has(l.raws) || (l.raws.before = h.raws.before);
      }
      return S;
    }
    removeChild(p, h) {
      let g = this.index(p);
      return !h && g === 0 && this.nodes.length > 1 && (this.nodes[1].raws.before = this.nodes[g].raws.before), super.removeChild(p);
    }
    toResult(p = {}) {
      return new c(new f(), this, p).stringify();
    }
  };
  m.registerLazyResult = (p) => {
    c = p;
  }, m.registerProcessor = (p) => {
    f = p;
  }, r.exports = m, m.default = m, o.registerRoot(m);
})), Jr = /* @__PURE__ */ z(((e, r) => {
  var o = {
    comma(c) {
      return o.split(c, [","], !0);
    },
    space(c) {
      return o.split(c, [
        " ",
        `
`,
        "	"
      ]);
    },
    split(c, f, m) {
      if (typeof c != "string") return [];
      let p = [], h = "", g = !1, y = 0, S = !1, l = "", i = !1, s = !1;
      for (let t = 0; t < c.length; t++) {
        let n = c[t];
        if (s) {
          h += n, n === "*" && c[t + 1] === "/" && (h += "/", t += 1, s = !1);
          continue;
        }
        if (i) i = !1;
        else if (n === "\\") i = !0;
        else if (S)
          n === l && (S = !1);
        else if (n === '"' || n === "'")
          S = !0, l = n;
        else if (n === "/" && c[t + 1] === "*") {
          h += "/*", t += 1, s = !0;
          continue;
        } else n === "(" ? y += 1 : n === ")" ? y > 0 && (y -= 1) : y === 0 && f.includes(n) && (g = !0);
        if (g) {
          let u = h.trim();
          (m || u !== "") && p.push(u), h = "", g = !1;
        } else h += n;
      }
      let a = h.trim();
      return (m || a !== "") && p.push(a), p;
    }
  };
  r.exports = o, o.default = o;
})), Gt = /* @__PURE__ */ z(((e, r) => {
  var o = Oe(), c = Jr(), f = class extends o {
    get selectors() {
      return c.comma(this.selector);
    }
    set selectors(m) {
      let p = this.selector ? this.selector.match(/,\s*/) : null, h = p ? p[0] : "," + this.raw("between", "beforeOpen");
      this.selector = m.join(h);
    }
    constructor(m) {
      super(m), this.type = "rule", this.nodes || (this.nodes = []);
    }
  };
  r.exports = f, f.default = f, o.registerRule(f);
})), en = /* @__PURE__ */ z(((e, r) => {
  var o = qt(), c = dt(), f = pt(), m = mt(), p = Gr(), h = Ve(), g = Gt();
  function y(i, s) {
    return i.inputs ? i.inputs.map((a) => {
      let t = {
        ...a,
        __proto__: m.prototype
      };
      return t.map && (t.map = {
        ...t.map,
        __proto__: p.prototype
      }), t;
    }) : s;
  }
  function S(i, s, a) {
    let t = { ...i };
    if (delete t.inputs, delete t.nodes, t.source) {
      let { inputId: u, ...d } = t.source;
      t.source = d, u != null && (t.source.input = s[u]);
    }
    let n;
    if (t.type === "root") n = new h(t);
    else if (t.type === "decl") n = new f(t);
    else if (t.type === "rule") n = new g(t);
    else if (t.type === "comment") n = new c(t);
    else if (t.type === "atrule") n = new o(t);
    else throw new Error("Unknown node type: " + i.type);
    if (a) {
      n.nodes = a;
      for (let u of a) u.parent = n;
    }
    return n;
  }
  function l(i, s) {
    if (Array.isArray(i)) return i.map((n) => l(n));
    let a, t = [{
      childIndex: 0,
      children: [],
      inputs: y(i, s),
      json: i
    }];
    for (; t.length > 0; ) {
      let n = t[t.length - 1], u = n.json.nodes;
      if (u && n.childIndex < u.length) {
        let b = u[n.childIndex];
        n.childIndex += 1, t.push({
          childIndex: 0,
          children: [],
          inputs: y(b, n.inputs),
          json: b
        });
        continue;
      }
      t.pop();
      let d = S(n.json, n.inputs, u ? n.children : void 0);
      t.length > 0 ? t[t.length - 1].children.push(d) : a = d;
    }
    return a;
  }
  r.exports = l, l.default = l;
})), Xr = /* @__PURE__ */ z(((e, r) => {
  var { dirname: o, relative: c, resolve: f, sep: m } = me(), { SourceMapConsumer: p, SourceMapGenerator: h } = me(), { pathToFileURL: g } = me(), y = mt(), S = !!(p && h), l = !!(o && f && c && m), i = class {
    constructor(s, a, t, n) {
      this.stringify = s, this.mapOpts = t.map || {}, this.root = a, this.opts = t, this.css = n, this.originalCSS = n, this.usesFileUrls = !this.mapOpts.from && this.mapOpts.absolute, this.memoizedFileURLs = /* @__PURE__ */ new Map(), this.memoizedPaths = /* @__PURE__ */ new Map(), this.memoizedURLs = /* @__PURE__ */ new Map();
    }
    addAnnotation() {
      let s;
      this.isInline() ? s = "data:application/json;base64," + this.toBase64(this.map.toString()) : typeof this.mapOpts.annotation == "string" ? s = this.mapOpts.annotation : typeof this.mapOpts.annotation == "function" ? s = this.mapOpts.annotation(this.opts.to, this.root) : s = this.outputFile() + ".map";
      let a = `
`;
      this.css.includes(`\r
`) && (a = `\r
`), this.css += a + "/*# sourceMappingURL=" + s + " */";
    }
    applyPrevMaps() {
      for (let s of this.previous()) {
        let a = this.toUrl(this.path(s.file)), t = s.root || o(s.file), n;
        this.mapOpts.sourcesContent === !1 ? (n = new p(s.text), n.sourcesContent && (n.sourcesContent = null)) : n = s.consumer(), this.map.applySourceMap(n, a, this.toUrl(this.path(t)));
      }
    }
    clearAnnotation() {
      if (this.mapOpts.annotation !== !1) {
        if (this.root) {
          let s;
          for (let a = this.root.nodes.length - 1; a >= 0; a--)
            s = this.root.nodes[a], s.type === "comment" && s.text.startsWith("# sourceMappingURL=") && this.root.removeChild(a);
        } else if (this.css) {
          let s = "/*# sourceMappingURL=", a = "", t = 0, n;
          for (; (n = this.css.indexOf(s, t)) !== -1; ) {
            let u = this.css.indexOf("*/", n + 21);
            if (u === -1) break;
            for (; n > t && this.css[n - 1] === `
`; ) n--;
            a += this.css.slice(t, n), t = u + 2;
          }
          t > 0 && (this.css = a + this.css.slice(t));
        }
      }
    }
    generate() {
      if (this.clearAnnotation(), l && S && this.isMap()) return this.generateMap();
      {
        let s = "";
        return this.stringify(this.root, (a) => {
          s += a;
        }), [s];
      }
    }
    generateMap() {
      if (this.root) this.generateString();
      else if (this.previous().length === 1) {
        let s = this.previous()[0].consumer();
        s.file = this.outputFile(), this.map = h.fromSourceMap(s, { ignoreInvalidMapping: !0 });
      } else
        this.map = new h({
          file: this.outputFile(),
          ignoreInvalidMapping: !0
        }), this.map.addMapping({
          generated: {
            column: 0,
            line: 1
          },
          original: {
            column: 0,
            line: 1
          },
          source: this.opts.from ? this.toUrl(this.path(this.opts.from)) : "<no source>"
        });
      return this.isSourcesContent() && this.setSourcesContent(), this.root && this.previous().length > 0 && this.applyPrevMaps(), this.isAnnotation() && this.addAnnotation(), this.isInline() ? [this.css] : [this.css, this.map];
    }
    generateString() {
      this.css = "", this.map = new h({
        file: this.outputFile(),
        ignoreInvalidMapping: !0
      });
      let s = 1, a = 1, t = "<no source>", n = {
        generated: {
          column: 0,
          line: 0
        },
        original: {
          column: 0,
          line: 0
        },
        source: ""
      }, u, d;
      this.stringify(this.root, (b, v, E) => {
        if (this.css += b, v && E !== "end" && (n.generated.line = s, n.generated.column = a - 1, v.source && v.source.start ? (n.source = this.sourcePath(v), n.original.line = v.source.start.line, n.original.column = v.source.start.column - 1, this.map.addMapping(n)) : (n.source = t, n.original.line = 1, n.original.column = 0, this.map.addMapping(n))), d = b.match(/\n/g), d ? (s += d.length, u = b.lastIndexOf(`
`), a = b.length - u) : a += b.length, v && E !== "start") {
          let O = v.parent || { raws: {} };
          (!(v.type === "decl" || v.type === "atrule" && !v.nodes) || v !== O.last || O.raws.semicolon) && (v.source && v.source.end ? (n.source = this.sourcePath(v), n.original.line = v.source.end.line, n.original.column = v.source.end.column - 1, n.generated.line = s, n.generated.column = a - 2, this.map.addMapping(n)) : (n.source = t, n.original.line = 1, n.original.column = 0, n.generated.line = s, n.generated.column = a - 1, this.map.addMapping(n)));
        }
      });
    }
    isAnnotation() {
      return this.isInline() ? !0 : typeof this.mapOpts.annotation < "u" ? this.mapOpts.annotation : this.previous().length ? this.previous().some((s) => s.annotation) : !0;
    }
    isInline() {
      if (typeof this.mapOpts.inline < "u") return this.mapOpts.inline;
      let s = this.mapOpts.annotation;
      return typeof s < "u" && s !== !0 ? !1 : this.previous().length ? this.previous().some((a) => a.inline) : !0;
    }
    isMap() {
      return typeof this.opts.map < "u" ? !!this.opts.map : this.previous().length > 0;
    }
    isSourcesContent() {
      return typeof this.mapOpts.sourcesContent < "u" ? this.mapOpts.sourcesContent : this.previous().length ? this.previous().some((s) => s.withContent()) : !0;
    }
    outputFile() {
      return this.opts.to ? this.path(this.opts.to) : this.opts.from ? this.path(this.opts.from) : "to.css";
    }
    path(s) {
      if (this.mapOpts.absolute || s.charCodeAt(0) === 60 || /^\w+:\/\//.test(s)) return s;
      let a = this.memoizedPaths.get(s);
      if (a) return a;
      let t = this.opts.to ? o(this.opts.to) : ".";
      typeof this.mapOpts.annotation == "string" && (t = o(f(t, this.mapOpts.annotation)));
      let n = c(t, s);
      return this.memoizedPaths.set(s, n), n;
    }
    previous() {
      if (!this.previousMaps)
        if (this.previousMaps = [], this.root) this.root.walk((s) => {
          if (s.source && s.source.input.map) {
            let a = s.source.input.map;
            this.previousMaps.includes(a) || this.previousMaps.push(a);
          }
        });
        else {
          let s = new y(this.originalCSS, this.opts);
          s.map && this.previousMaps.push(s.map);
        }
      return this.previousMaps;
    }
    setSourcesContent() {
      let s = {};
      if (this.root) this.root.walk((a) => {
        if (a.source) {
          let t = a.source.input.from;
          if (t && !s[t]) {
            s[t] = !0;
            let n = this.usesFileUrls ? this.toFileUrl(t) : this.toUrl(this.path(t));
            this.map.setSourceContent(n, a.source.input.css);
          }
        }
      });
      else if (this.css) {
        let a = this.opts.from ? this.toUrl(this.path(this.opts.from)) : "<no source>";
        this.map.setSourceContent(a, this.css);
      }
    }
    sourcePath(s) {
      return this.mapOpts.from ? this.toUrl(this.mapOpts.from) : this.usesFileUrls ? this.toFileUrl(s.source.input.from) : this.toUrl(this.path(s.source.input.from));
    }
    toBase64(s) {
      return Buffer ? Buffer.from(s).toString("base64") : window.btoa(unescape(encodeURIComponent(s)));
    }
    toFileUrl(s) {
      let a = this.memoizedFileURLs.get(s);
      if (a) return a;
      if (g) {
        let t = g(s).toString();
        return this.memoizedFileURLs.set(s, t), t;
      } else throw new Error("`map.absolute` option is not available in this PostCSS build");
    }
    toUrl(s) {
      let a = this.memoizedURLs.get(s);
      if (a) return a;
      m === "\\" && (s = s.replace(/\\/g, "/"));
      let t = encodeURI(s).replace(/[#?]/g, encodeURIComponent);
      return this.memoizedURLs.set(s, t), t;
    }
  };
  r.exports = i;
})), tn = /* @__PURE__ */ z(((e, r) => {
  var o = 39, c = 34, f = 92, m = 47, p = 10, h = 32, g = 12, y = 9, S = 13, l = 91, i = 93, s = 40, a = 41, t = 123, n = 125, u = 59, d = 42, b = 58, v = 64, E = /[\t\n\f\r "#'()/;[\\\]{}]/g, O = /[\t\n\f\r !"#'():;@[\\\]{}]|\/(?=\*)/g, x = /.[\r\n"'(/\\]/, w = /[\da-f]/i;
  r.exports = function(M, A = {}) {
    let R = M.css.valueOf(), N = A.ignoreErrors, L, le, H, I, ue, U, Y, ee, K, ye, we = R.length, _ = 0, ve = [], te = [], ie = -1;
    function Me() {
      return _;
    }
    function ae(q) {
      throw M.error("Unclosed " + q, _);
    }
    function W() {
      return te.length === 0 && _ >= we;
    }
    function ne(q) {
      if (te.length) return te.pop();
      if (_ >= we) return;
      let Q = q ? q.ignoreUnclosed : !1;
      switch (L = R.charCodeAt(_), L) {
        case p:
        case h:
        case y:
        case S:
        case g:
          I = _;
          do
            I += 1, L = R.charCodeAt(I);
          while (L === h || L === p || L === y || L === S || L === g);
          U = ["space", R.slice(_, I)], _ = I - 1;
          break;
        case l:
        case i:
        case t:
        case n:
        case b:
        case u:
        case a: {
          let P = String.fromCharCode(L);
          U = [
            P,
            P,
            _
          ];
          break;
        }
        case s:
          if (ye = ve.length ? ve.pop()[1] : "", K = R.charCodeAt(_ + 1), ye === "url" && K !== o && K !== c && K !== h && K !== p && K !== y && K !== g && K !== S) {
            I = _;
            do {
              if (Y = !1, I = R.indexOf(")", I + 1), I === -1)
                if (N || Q) {
                  I = _;
                  break;
                } else ae("bracket");
              for (ee = I; R.charCodeAt(ee - 1) === f; )
                ee -= 1, Y = !Y;
            } while (Y);
            U = [
              "brackets",
              R.slice(_, I + 1),
              _,
              I
            ], _ = I;
          } else _ <= ie ? U = [
            "(",
            "(",
            _
          ] : (I = R.indexOf(")", _ + 1), le = R.slice(_, I + 1), I === -1 || x.test(le) ? (ie = I === -1 ? we : I, U = [
            "(",
            "(",
            _
          ]) : (U = [
            "brackets",
            le,
            _,
            I
          ], _ = I));
          break;
        case o:
        case c:
          ue = L === o ? "'" : '"', I = _;
          do {
            if (Y = !1, I = R.indexOf(ue, I + 1), I === -1)
              if (N || Q) {
                I = _ + 1;
                break;
              } else ae("string");
            for (ee = I; R.charCodeAt(ee - 1) === f; )
              ee -= 1, Y = !Y;
          } while (Y);
          U = [
            "string",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I;
          break;
        case v:
          E.lastIndex = _ + 1, E.test(R), E.lastIndex === 0 ? I = R.length - 1 : I = E.lastIndex - 2, U = [
            "at-word",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I;
          break;
        case f:
          for (I = _, H = !0; R.charCodeAt(I + 1) === f; )
            I += 1, H = !H;
          if (L = R.charCodeAt(I + 1), H && L !== m && L !== h && L !== p && L !== y && L !== S && L !== g && (I += 1, w.test(R.charAt(I)))) {
            for (; w.test(R.charAt(I + 1)); ) I += 1;
            R.charCodeAt(I + 1) === h && (I += 1);
          }
          U = [
            "word",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I;
          break;
        default:
          L === m && R.charCodeAt(_ + 1) === d ? (I = R.indexOf("*/", _ + 2) + 1, I === 0 && (N || Q ? I = R.length : ae("comment")), U = [
            "comment",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I) : (O.lastIndex = _ + 1, O.test(R), O.lastIndex === 0 ? I = R.length - 1 : I = O.lastIndex - 2, U = [
            "word",
            R.slice(_, I + 1),
            _,
            I
          ], ve.push(U), _ = I);
      }
      return _++, U;
    }
    function D(q) {
      te.push(q);
    }
    return {
      back: D,
      endOfFile: W,
      nextToken: ne,
      position: Me
    };
  };
})), rn = /* @__PURE__ */ z(((e, r) => {
  var o = qt(), c = dt(), f = pt(), m = Ve(), p = Gt(), h = tn(), g = {
    empty: !0,
    space: !0
  };
  function y(i) {
    for (let s = i.length - 1; s >= 0; s--) {
      let a = i[s], t = a[3] || a[2];
      if (t) return t;
    }
  }
  function S(i, s, a) {
    let t = "";
    for (let n = s; n < a; n++) t += i[n][1];
    return t;
  }
  var l = class {
    constructor(i) {
      this.input = i, this.root = new m(), this.current = this.root, this.spaces = "", this.semicolon = !1, this.createTokenizer(), this.root.source = {
        input: i,
        start: {
          column: 1,
          line: 1,
          offset: 0
        }
      };
    }
    atrule(i) {
      let s = new o();
      s.name = i[1].slice(1), s.name === "" && this.unnamedAtrule(s, i), this.init(s, i[2]);
      let a, t, n, u = !1, d = !1, b = [], v = [];
      for (; !this.tokenizer.endOfFile(); ) {
        if (i = this.tokenizer.nextToken(), a = i[0], a === "(" || a === "[" ? v.push(a === "(" ? ")" : "]") : a === "{" && v.length > 0 ? v.push("}") : a === v[v.length - 1] && v.pop(), v.length === 0)
          if (a === ";") {
            s.source.end = this.getPosition(i[2]), s.source.end.offset++, this.semicolon = !0;
            break;
          } else if (a === "{") {
            d = !0;
            break;
          } else if (a === "}") {
            if (b.length > 0) {
              for (n = b.length - 1, t = b[n]; t && t[0] === "space"; ) t = b[--n];
              t && (s.source.end = this.getPosition(t[3] || t[2]), s.source.end.offset++);
            }
            this.end(i);
            break;
          } else b.push(i);
        else b.push(i);
        if (this.tokenizer.endOfFile()) {
          u = !0;
          break;
        }
      }
      s.raws.between = this.spacesAndCommentsFromEnd(b), b.length ? (s.raws.afterName = this.spacesAndCommentsFromStart(b), this.raw(s, "params", b), u && (i = b[b.length - 1], s.source.end = this.getPosition(i[3] || i[2]), s.source.end.offset++, this.spaces = s.raws.between, s.raws.between = "")) : (s.raws.afterName = "", s.params = ""), d && (s.nodes = [], this.current = s);
    }
    checkMissedSemicolon(i) {
      let s = this.colon(i);
      if (s === !1) return;
      let a = 0, t;
      for (let n = s - 1; n >= 0 && (t = i[n], !(t[0] !== "space" && (a += 1, a === 2))); n--)
        ;
      throw this.input.error("Missed semicolon", t[0] === "word" ? t[3] + 1 : t[2]);
    }
    colon(i) {
      let s = 0, a, t, n;
      for (let [u, d] of i.entries()) {
        if (t = d, n = t[0], n === "(" && (s += 1), n === ")" && (s -= 1), s === 0 && n === ":")
          if (!a) this.doubleColon(t);
          else {
            if (a[0] === "word" && a[1] === "progid") continue;
            return u;
          }
        a = t;
      }
      return !1;
    }
    comment(i) {
      let s = new c();
      this.init(s, i[2]), s.source.end = this.getPosition(i[3] || i[2]), s.source.end.offset++;
      let a = i[1].slice(2, -2);
      if (!a.trim())
        s.text = "", s.raws.left = a, s.raws.right = "";
      else {
        let t = a.match(/^(\s*)([^]*\S)(\s*)$/);
        s.text = t[2], s.raws.left = t[1], s.raws.right = t[3];
      }
    }
    createTokenizer() {
      this.tokenizer = h(this.input);
    }
    decl(i, s) {
      let a = new f();
      this.init(a, i[0][2]);
      let t = i[i.length - 1];
      t[0] === ";" && (this.semicolon = !0, i.pop()), a.source.end = this.getPosition(t[3] || t[2] || y(i)), a.source.end.offset++;
      let n = 0;
      for (; i[n][0] !== "word"; )
        n === i.length - 1 && this.unknownWord([i[n]]), n++;
      a.raws.before += S(i, 0, n), a.source.start = this.getPosition(i[n][2]);
      let u = n;
      for (; n < i.length; ) {
        let O = i[n][0];
        if (O === ":" || O === "space" || O === "comment") break;
        n++;
      }
      a.prop = S(i, u, n);
      let d = n, b;
      for (; n < i.length && (b = i[n], n++, b[0] !== ":"); )
        b[0] === "word" && /\w/.test(b[1]) && this.unknownWord([b]);
      a.raws.between = S(i, d, n), (a.prop[0] === "_" || a.prop[0] === "*") && (a.raws.before += a.prop[0], a.prop = a.prop.slice(1));
      let v = n;
      for (; n < i.length; ) {
        let O = i[n][0];
        if (O !== "space" && O !== "comment") break;
        n++;
      }
      let E = i.slice(v, n);
      i = i.slice(n), this.precheckMissedSemicolon(i);
      for (let O = i.length - 1; O >= 0; O--) {
        if (b = i[O], b[1].toLowerCase() === "!important") {
          a.important = !0;
          let x = this.stringFrom(i, O);
          x = this.spacesFromEnd(i) + x, x !== " !important" && (a.raws.important = x);
          break;
        } else if (b[1].toLowerCase() === "important") {
          let x = i.slice(0), w = "";
          for (let C = O; C > 0; C--) {
            let M = x[C][0];
            if (w.trim().startsWith("!") && M !== "space") break;
            w = x.pop()[1] + w;
          }
          w.trim().startsWith("!") && (a.important = !0, a.raws.important = w, i = x);
        }
        if (b[0] !== "space" && b[0] !== "comment") break;
      }
      i.some((O) => O[0] !== "space" && O[0] !== "comment") && (a.raws.between += E.map((O) => O[1]).join(""), E = []), this.raw(a, "value", E.concat(i), s), a.value.includes(":") && !s && this.checkMissedSemicolon(i);
    }
    doubleColon(i) {
      throw this.input.error("Double colon", { offset: i[2] }, { offset: i[2] + i[1].length });
    }
    emptyRule(i) {
      let s = new p();
      this.init(s, i[2]), s.selector = "", s.raws.between = "", this.current = s;
    }
    end(i) {
      this.current.nodes && this.current.nodes.length && (this.current.raws.semicolon = this.semicolon), this.semicolon = !1, this.current.raws.after = (this.current.raws.after || "") + this.spaces, this.spaces = "", this.current.parent ? (this.current.source.end = this.getPosition(i[2]), this.current.source.end.offset++, this.current = this.current.parent) : this.unexpectedClose(i);
    }
    endFile() {
      this.current.parent && this.unclosedBlock(), this.current.nodes && this.current.nodes.length && (this.current.raws.semicolon = this.semicolon), this.current.raws.after = (this.current.raws.after || "") + this.spaces, this.root.source.end = this.getPosition(this.tokenizer.position());
    }
    freeSemicolon(i) {
      if (this.spaces += i[1], this.current.nodes) {
        let s = this.current.nodes[this.current.nodes.length - 1];
        s && s.type === "rule" && !s.raws.ownSemicolon && (s.raws.ownSemicolon = this.spaces, this.spaces = "", s.source.end = this.getPosition(i[2]), s.source.end.offset++);
      }
    }
    getPosition(i) {
      let s = this.input.fromOffset(i);
      return {
        column: s.col,
        line: s.line,
        offset: i
      };
    }
    init(i, s) {
      this.current.push(i), i.source = {
        input: this.input,
        start: this.getPosition(s)
      }, i.raws.before = this.spaces, this.spaces = "", i.type !== "comment" && (this.semicolon = !1);
    }
    other(i) {
      let s = !1, a = null, t = !1, n = null, u = [], d = i[1].startsWith("--"), b = [], v = i;
      for (; v; ) {
        if (a = v[0], b.push(v), a === "(" || a === "[")
          n || (n = v), u.push(a === "(" ? ")" : "]");
        else if (d && t && a === "{")
          n || (n = v), u.push("}");
        else if (u.length === 0)
          if (a === ";")
            if (t) {
              this.decl(b, d);
              return;
            } else break;
          else if (a === "{") {
            this.rule(b);
            return;
          } else if (a === "}") {
            this.tokenizer.back(b.pop()), s = !0;
            break;
          } else a === ":" && (t = !0);
        else a === u[u.length - 1] && (u.pop(), u.length === 0 && (n = null));
        v = this.tokenizer.nextToken();
      }
      if (this.tokenizer.endOfFile() && (s = !0), u.length > 0 && this.unclosedBracket(n), s && t) {
        if (!d) for (; b.length && (v = b[b.length - 1][0], !(v !== "space" && v !== "comment")); )
          this.tokenizer.back(b.pop());
        this.decl(b, d);
      } else this.unknownWord(b);
    }
    parse() {
      let i;
      for (; !this.tokenizer.endOfFile(); )
        switch (i = this.tokenizer.nextToken(), i[0]) {
          case "space":
            this.spaces += i[1];
            break;
          case ";":
            this.freeSemicolon(i);
            break;
          case "}":
            this.end(i);
            break;
          case "comment":
            this.comment(i);
            break;
          case "at-word":
            this.atrule(i);
            break;
          case "{":
            this.emptyRule(i);
            break;
          default:
            this.other(i);
        }
      this.endFile();
    }
    precheckMissedSemicolon() {
    }
    raw(i, s, a, t) {
      let n, u, d = a.length, b = "", v = "", E = !0, O, x;
      for (let w = 0; w < d; w += 1)
        n = a[w], u = n[0], u === "space" && w === d - 1 && !t ? E = !1 : u === "comment" ? (x = a[w - 1] ? a[w - 1][0] : "empty", O = a[w + 1] ? a[w + 1][0] : "empty", !g[x] && !g[O] ? v === "," ? E = !1 : (b += n[1], v = n[1].slice(-1)) : E = !1) : (b += n[1], v = n[1].slice(-1));
      if (!E) {
        let w = a.reduce((C, M) => C + M[1], "");
        i.raws[s] = {
          raw: w,
          value: b
        };
      }
      i[s] = b;
    }
    rule(i) {
      i.pop();
      let s = new p();
      this.init(s, i[0][2]), s.raws.between = this.spacesAndCommentsFromEnd(i), this.raw(s, "selector", i), this.current = s;
    }
    spacesAndCommentsFromEnd(i) {
      let s, a = "";
      for (; i.length && (s = i[i.length - 1][0], !(s !== "space" && s !== "comment")); )
        a = i.pop()[1] + a;
      return a;
    }
    spacesAndCommentsFromStart(i) {
      let s, a = "";
      for (; i.length && (s = i[0][0], !(s !== "space" && s !== "comment")); )
        a += i.shift()[1];
      return a;
    }
    spacesFromEnd(i) {
      let s, a = "";
      for (; i.length && (s = i[i.length - 1][0], s === "space"); )
        a = i.pop()[1] + a;
      return a;
    }
    stringFrom(i, s) {
      let a = "";
      for (let t = s; t < i.length; t++) a += i[t][1];
      return i.splice(s, i.length - s), a;
    }
    unclosedBlock() {
      let i = this.current.source.start;
      throw this.input.error("Unclosed block", i.line, i.column);
    }
    unclosedBracket(i) {
      throw this.input.error("Unclosed bracket", { offset: i[2] }, { offset: i[2] + 1 });
    }
    unexpectedClose(i) {
      throw this.input.error("Unexpected }", { offset: i[2] }, { offset: i[2] + 1 });
    }
    unknownWord(i) {
      throw this.input.error("Unknown word " + i[0][1], { offset: i[0][2] }, { offset: i[0][2] + i[0][1].length });
    }
    unnamedAtrule(i, s) {
      throw this.input.error("At-rule without name", { offset: s[2] }, { offset: s[2] + s[1].length });
    }
  };
  r.exports = l;
})), Jt = /* @__PURE__ */ z(((e, r) => {
  var o = Oe(), c = mt(), f = rn();
  function m(p, h) {
    let g = new f(new c(p, h));
    try {
      g.parse();
    } catch (y) {
      throw process.env.NODE_ENV !== "production" && y.name === "CssSyntaxError" && h && h.from && (/\.scss$/i.test(h.from) ? y.message += `
You tried to parse SCSS with the standard CSS parser; try again with the postcss-scss parser` : /\.sass/i.test(h.from) ? y.message += `
You tried to parse Sass with the standard CSS parser; try again with the postcss-sass parser` : /\.less$/i.test(h.from) && (y.message += `
You tried to parse Less with the standard CSS parser; try again with the postcss-less parser`)), y;
    }
    return g.root;
  }
  r.exports = m, m.default = m, o.registerParse(m);
})), Yr = /* @__PURE__ */ z(((e, r) => {
  var o = Oe(), { my: c } = ft(), f = class {
    constructor(m, p = {}) {
      if (this.type = "warning", this.text = m, p.node && p.node.source) {
        p.node[c] || o.rebuild(p.node);
        let h = p.node.rangeBy(p);
        this.line = h.start.line, this.column = h.start.column, this.endLine = h.end.line, this.endColumn = h.end.column;
      }
      for (let h in p) this[h] = p[h];
    }
    toString() {
      return this.node ? this.node.error(this.text, {
        index: this.index,
        plugin: this.plugin,
        start: this.start,
        word: this.word
      }).message : this.plugin ? this.plugin + ": " + this.text : this.text;
    }
  };
  r.exports = f, f.default = f;
})), Xt = /* @__PURE__ */ z(((e, r) => {
  var o = Yr(), c = class {
    get content() {
      return this.css;
    }
    constructor(f, m, p) {
      this.processor = f, this.messages = [], this.root = m, this.opts = p, this.css = "", this.map = void 0;
    }
    toString() {
      return this.css;
    }
    warn(f, m = {}) {
      m.plugin || this.lastPlugin && this.lastPlugin.postcssPlugin && (m.plugin = this.lastPlugin.postcssPlugin);
      let p = new o(f, m);
      return this.messages.push(p), p;
    }
    warnings() {
      return this.messages.filter((f) => f.type === "warning");
    }
  };
  r.exports = c, c.default = c;
})), Kr = /* @__PURE__ */ z(((e, r) => {
  var o = {};
  r.exports = function(f) {
    o[f] || (o[f] = !0, typeof console < "u" && console.warn && console.warn(f));
  };
})), Qr = /* @__PURE__ */ z(((e, r) => {
  var o = Oe(), c = Vt(), f = Xr(), m = Jt(), p = Xt(), h = Ve(), g = ct(), { isClean: y, my: S } = ft(), l = Kr(), i = {
    atrule: "AtRule",
    comment: "Comment",
    decl: "Declaration",
    document: "Document",
    root: "Root",
    rule: "Rule"
  }, s = {
    AtRule: !0,
    AtRuleExit: !0,
    Comment: !0,
    CommentExit: !0,
    Declaration: !0,
    DeclarationExit: !0,
    Document: !0,
    DocumentExit: !0,
    Once: !0,
    OnceExit: !0,
    postcssPlugin: !0,
    prepare: !0,
    Root: !0,
    RootExit: !0,
    Rule: !0,
    RuleExit: !0
  }, a = {
    Once: !0,
    postcssPlugin: !0,
    prepare: !0
  }, t = 0;
  function n(O) {
    return typeof O == "object" && typeof O.then == "function";
  }
  function u(O) {
    let x = !1, w = i[O.type];
    return O.type === "decl" ? x = O.prop.toLowerCase() : O.type === "atrule" && (x = O.name.toLowerCase()), x && O.append ? [
      w,
      w + "-" + x,
      t,
      w + "Exit",
      w + "Exit-" + x
    ] : x ? [
      w,
      w + "-" + x,
      w + "Exit",
      w + "Exit-" + x
    ] : O.append ? [
      w,
      t,
      w + "Exit"
    ] : [w, w + "Exit"];
  }
  function d(O) {
    let x;
    return O.type === "document" ? x = [
      "Document",
      t,
      "DocumentExit"
    ] : O.type === "root" ? x = [
      "Root",
      t,
      "RootExit"
    ] : x = u(O), {
      eventIndex: 0,
      events: x,
      iterator: 0,
      node: O,
      visitorIndex: 0,
      visitors: []
    };
  }
  function b(O) {
    let x = [O];
    for (; x.length > 0; ) {
      let w = x.pop();
      if (w[y] = !1, w.nodes) for (let C of w.nodes) x.push(C);
    }
    return O;
  }
  var v = {}, E = class Zr {
    get content() {
      return this.stringify().content;
    }
    get css() {
      return this.stringify().css;
    }
    get map() {
      return this.stringify().map;
    }
    get messages() {
      return this.sync().messages;
    }
    get opts() {
      return this.result.opts;
    }
    get processor() {
      return this.result.processor;
    }
    get root() {
      return this.sync().root;
    }
    get [Symbol.toStringTag]() {
      return "LazyResult";
    }
    constructor(x, w, C) {
      this.stringified = !1, this.processed = !1;
      let M;
      if (typeof w == "object" && w !== null && (w.type === "root" || w.type === "document")) M = b(w);
      else if (w instanceof Zr || w instanceof p)
        M = b(w.root), w.map && (typeof C.map > "u" && (C.map = {}), C.map.inline || (C.map.inline = !1), C.map.prev = w.map);
      else {
        let A = m;
        C.syntax && (A = C.syntax.parse), C.parser && (A = C.parser), A.parse && (A = A.parse);
        try {
          M = A(w, C);
        } catch (R) {
          this.processed = !0, this.error = R;
        }
        M && !M[S] && o.rebuild(M);
      }
      this.result = new p(x, M, C), this.helpers = {
        ...v,
        postcss: v,
        result: this.result
      }, this.plugins = this.processor.plugins.map((A) => typeof A == "object" && A.prepare ? {
        ...A,
        ...A.prepare(this.result)
      } : A);
    }
    async() {
      return this.error ? Promise.reject(this.error) : this.processed ? Promise.resolve(this.result) : (this.processing || (this.processing = this.runAsync()), this.processing);
    }
    catch(x) {
      return this.async().catch(x);
    }
    finally(x) {
      return this.async().finally(x);
    }
    getAsyncError() {
      throw new Error("Use process(css).then(cb) to work with async plugins");
    }
    handleError(x, w) {
      let C = this.result.lastPlugin;
      try {
        if (w && w.addToError(x), this.error = x, x.name === "CssSyntaxError" && !x.plugin)
          x.plugin = C.postcssPlugin, x.setMessage();
        else if (C.postcssVersion && process.env.NODE_ENV !== "production") {
          let M = C.postcssPlugin, A = C.postcssVersion, R = this.result.processor.version, N = A.split("."), L = R.split(".");
          (N[0] !== L[0] || parseInt(N[1]) > parseInt(L[1])) && console.error("Unknown error from PostCSS plugin. Your current PostCSS version is " + R + ", but " + M + " uses " + A + ". Perhaps this is the source of the error below.");
        }
      } catch (M) {
        console && console.error && console.error(M);
      }
      return x;
    }
    prepareVisitors() {
      this.listeners = {};
      let x = (w, C, M) => {
        this.listeners[C] || (this.listeners[C] = []), this.listeners[C].push([w, M]);
      };
      for (let w of this.plugins) if (typeof w == "object") for (let C in w) {
        if (!s[C] && /^[A-Z]/.test(C)) throw new Error(`Unknown event ${C} in ${w.postcssPlugin}. Try to update PostCSS (${this.processor.version} now).`);
        if (!a[C])
          if (typeof w[C] == "object") for (let M in w[C]) M === "*" ? x(w, C, w[C][M]) : x(w, C + "-" + M.toLowerCase(), w[C][M]);
          else typeof w[C] == "function" && x(w, C, w[C]);
      }
      this.hasListener = Object.keys(this.listeners).length > 0;
    }
    async runAsync() {
      this.plugin = 0;
      for (let x = 0; x < this.plugins.length; x++) {
        let w = this.plugins[x], C = this.runOnRoot(w);
        if (n(C)) try {
          await C;
        } catch (M) {
          throw this.handleError(M);
        }
      }
      if (this.prepareVisitors(), this.hasListener) {
        let x = this.result.root;
        for (; !x[y]; ) {
          x[y] = !0;
          let w = [d(x)];
          for (; w.length > 0; ) {
            let C = this.visitTick(w);
            if (n(C)) try {
              await C;
            } catch (M) {
              let A = w[w.length - 1].node;
              throw this.handleError(M, A);
            }
          }
        }
        if (this.listeners.OnceExit) for (let [w, C] of this.listeners.OnceExit) {
          this.result.lastPlugin = w;
          try {
            if (x.type === "document") {
              let M = x.nodes.map((A) => C(A, this.helpers));
              await Promise.all(M);
            } else await C(x, this.helpers);
          } catch (M) {
            throw this.handleError(M);
          }
        }
      }
      return this.processed = !0, this.stringify();
    }
    runOnRoot(x) {
      this.result.lastPlugin = x;
      try {
        if (typeof x == "object" && x.Once) {
          if (this.result.root.type === "document") {
            let w = this.result.root.nodes.map((C) => x.Once(C, this.helpers));
            return n(w[0]) ? Promise.all(w) : w;
          }
          return x.Once(this.result.root, this.helpers);
        } else if (typeof x == "function") return x(this.result.root, this.result);
      } catch (w) {
        throw this.handleError(w);
      }
    }
    stringify() {
      if (this.error) throw this.error;
      if (this.stringified) return this.result;
      this.stringified = !0, this.sync();
      let x = this.result.opts, w = g;
      x.syntax && (w = x.syntax.stringify), x.stringifier && (w = x.stringifier), w.stringify && (w = w.stringify);
      let C = this.result.root.source;
      if (x.map === void 0 && !(C && C.input && C.input.map)) {
        let A = "";
        return w(this.result.root, (R) => {
          A += R;
        }), this.result.css = A, this.result;
      }
      let M = new f(w, this.result.root, this.result.opts).generate();
      return this.result.css = M[0], this.result.map = M[1], this.result;
    }
    sync() {
      if (this.error) throw this.error;
      if (this.processed) return this.result;
      if (this.processed = !0, this.processing) throw this.getAsyncError();
      for (let x of this.plugins) if (n(this.runOnRoot(x))) throw this.getAsyncError();
      if (this.prepareVisitors(), this.hasListener) {
        let x = this.result.root;
        for (; !x[y]; )
          x[y] = !0, this.walkSync(x);
        if (this.listeners.OnceExit)
          if (x.type === "document") for (let w of x.nodes) this.visitSync(this.listeners.OnceExit, w);
          else this.visitSync(this.listeners.OnceExit, x);
      }
      return this.result;
    }
    then(x, w) {
      return process.env.NODE_ENV !== "production" && ("from" in this.opts || l("Without `from` option PostCSS could generate wrong source map and will not find Browserslist config. Set it to CSS file path or to `undefined` to prevent this warning.")), this.async().then(x, w);
    }
    toString() {
      return this.css;
    }
    visitSync(x, w) {
      for (let [C, M] of x) {
        this.result.lastPlugin = C;
        let A;
        try {
          A = M(w, this.helpers);
        } catch (R) {
          throw this.handleError(R, w.proxyOf);
        }
        if (w.type !== "root" && w.type !== "document" && !w.parent) return !0;
        if (n(A)) throw this.getAsyncError();
      }
    }
    visitTick(x) {
      let w = x[x.length - 1], { node: C, visitors: M } = w;
      if (C.type !== "root" && C.type !== "document" && !C.parent) {
        x.pop();
        return;
      }
      if (M.length > 0 && w.visitorIndex < M.length) {
        let [R, N] = M[w.visitorIndex];
        w.visitorIndex += 1, w.visitorIndex === M.length && (w.visitors = [], w.visitorIndex = 0), this.result.lastPlugin = R;
        try {
          return N(C.toProxy(), this.helpers);
        } catch (L) {
          throw this.handleError(L, C);
        }
      }
      if (w.iterator !== 0) {
        let R = w.iterator;
        w.descending && (w.descending = !1, C.indexes[R] += 1);
        let N;
        for (; N = C.nodes[C.indexes[R]]; ) {
          if (!N[y]) {
            N[y] = !0, w.descending = !0, x.push(d(N));
            return;
          }
          C.indexes[R] += 1;
        }
        w.iterator = 0, delete C.indexes[R];
      }
      let A = w.events;
      for (; w.eventIndex < A.length; ) {
        let R = A[w.eventIndex];
        if (w.eventIndex += 1, R === t) {
          C.nodes && C.nodes.length && (C[y] = !0, w.iterator = C.getIterator());
          return;
        } else if (this.listeners[R]) {
          w.visitors = this.listeners[R];
          return;
        }
      }
      x.pop();
    }
    walkSync(x) {
      x[y] = !0;
      let w = [{
        eventIndex: 0,
        events: u(x),
        iterator: 0,
        node: x
      }];
      for (; w.length > 0; ) {
        let C = w[w.length - 1], M = C.node;
        if (C.iterator !== 0) {
          let A = C.iterator;
          C.descending && (C.descending = !1, M.indexes[A] += 1);
          let R, N = !1;
          for (; R = M.nodes[M.indexes[A]]; ) {
            if (!R[y]) {
              R[y] = !0, C.descending = !0, w.push({
                eventIndex: 0,
                events: u(R),
                iterator: 0,
                node: R
              }), N = !0;
              break;
            }
            M.indexes[A] += 1;
          }
          if (N) continue;
          C.iterator = 0, delete M.indexes[A];
        }
        if (C.eventIndex < C.events.length) {
          let A = C.events[C.eventIndex];
          if (C.eventIndex += 1, A === t)
            M.nodes && M.nodes.length && (C.iterator = M.getIterator());
          else {
            let R = this.listeners[A];
            R && this.visitSync(R, M.toProxy()) && w.pop();
          }
          continue;
        }
        w.pop();
      }
    }
    warnings() {
      return this.sync().warnings();
    }
  };
  E.registerPostcss = (O) => {
    v = O;
  }, r.exports = E, E.default = E, h.registerLazyResult(E), c.registerLazyResult(E);
})), sn = /* @__PURE__ */ z(((e, r) => {
  var o = Xr(), c = Jt(), f = Xt(), m = ct(), p = Kr(), h = class {
    get content() {
      return this.result.css;
    }
    get css() {
      return this.result.css;
    }
    get map() {
      return this.result.map;
    }
    get messages() {
      return [];
    }
    get opts() {
      return this.result.opts;
    }
    get processor() {
      return this.result.processor;
    }
    get root() {
      if (this._root) return this._root;
      let g, y = c;
      try {
        g = y(this._css, this._opts);
      } catch (S) {
        this.error = S;
      }
      if (this.error) throw this.error;
      return this._root = g, g;
    }
    get [Symbol.toStringTag]() {
      return "NoWorkResult";
    }
    constructor(g, y, S) {
      y = y.toString(), this.stringified = !1, this._processor = g, this._css = y, this._opts = S, this._map = void 0;
      let l = m;
      this.result = new f(this._processor, void 0, this._opts), this.result.css = y;
      let i = this;
      Object.defineProperty(this.result, "root", { get() {
        return i.root;
      } });
      let s = new o(l, void 0, this._opts, y);
      if (s.isMap()) {
        let [a, t] = s.generate();
        a && (this.result.css = a), t && (this.result.map = t);
      } else
        s.clearAnnotation(), this.result.css = s.css;
    }
    async() {
      return this.error ? Promise.reject(this.error) : Promise.resolve(this.result);
    }
    catch(g) {
      return this.async().catch(g);
    }
    finally(g) {
      return this.async().finally(g);
    }
    sync() {
      if (this.error) throw this.error;
      return this.result;
    }
    then(g, y) {
      return process.env.NODE_ENV !== "production" && ("from" in this._opts || p("Without `from` option PostCSS could generate wrong source map and will not find Browserslist config. Set it to CSS file path or to `undefined` to prevent this warning.")), this.async().then(g, y);
    }
    toString() {
      return this._css;
    }
    warnings() {
      return [];
    }
  };
  r.exports = h, h.default = h;
})), nn = /* @__PURE__ */ z(((e, r) => {
  var o = Vt(), c = Qr(), f = sn(), m = Ve(), p = class {
    constructor(h = []) {
      this.version = "8.5.32", this.plugins = this.normalize(h);
    }
    normalize(h) {
      let g = [];
      for (let y of h)
        if (y.postcss === !0 ? y = y() : y.postcss && (y = y.postcss), typeof y == "object" && Array.isArray(y.plugins)) g = g.concat(y.plugins);
        else if (typeof y == "object" && y.postcssPlugin) g.push(y);
        else if (typeof y == "function") g.push(y);
        else if (typeof y == "object" && (y.parse || y.stringify)) {
          if (process.env.NODE_ENV !== "production") throw new Error("PostCSS syntaxes cannot be used as plugins. Instead, please use one of the syntax/parser/stringifier options as outlined in your PostCSS runner documentation.");
        } else throw new Error(y + " is not a PostCSS plugin");
      return g;
    }
    process(h, g = {}) {
      return !this.plugins.length && !g.parser && !g.stringifier && !g.syntax ? new f(this, h, g) : new c(this, h, g);
    }
    use(h) {
      return this.plugins = this.plugins.concat(this.normalize([h])), this;
    }
  };
  r.exports = p, p.default = p, m.registerProcessor(p), o.registerProcessor(p);
})), G = /* @__PURE__ */ ei((/* @__PURE__ */ z(((e, r) => {
  var o = qt(), c = dt(), f = Oe(), m = Ht(), p = pt(), h = Vt(), g = en(), y = mt(), S = Qr(), l = Jr(), i = ht(), s = Jt(), a = nn(), t = Xt(), n = Ve(), u = Gt(), d = ct(), b = Yr();
  function v(...E) {
    return E.length === 1 && Array.isArray(E[0]) && (E = E[0]), new a(E);
  }
  v.plugin = function(O, x) {
    let w = !1;
    function C(...A) {
      console && console.warn && !w && (w = !0, console.warn(O + `: postcss.plugin was deprecated. Migration guide:
https://evilmartians.com/chronicles/postcss-8-plugin-migration`), process.env.LANG && process.env.LANG.startsWith("zh") && console.warn(O + `: 里面 postcss.plugin 被弃用. 迁移指南:
https://www.w3ctech.com/topic/2226`));
      let R = x(...A);
      return R.postcssPlugin = O, R.postcssVersion = new a().version, R;
    }
    let M;
    return Object.defineProperty(C, "postcss", { get() {
      return M || (M = C()), M;
    } }), C.process = function(A, R, N) {
      return v([C(N)]).process(A, R);
    }, C;
  }, v.stringify = d, v.parse = s, v.fromJSON = g, v.list = l, v.comment = (E) => new c(E), v.atRule = (E) => new o(E), v.decl = (E) => new p(E), v.rule = (E) => new u(E), v.root = (E) => new n(E), v.document = (E) => new h(E), v.CssSyntaxError = m, v.Declaration = p, v.Container = f, v.Processor = a, v.Document = h, v.Comment = c, v.Warning = b, v.AtRule = o, v.Result = t, v.Input = y, v.Rule = u, v.Root = n, v.Node = i, S.registerPostcss(v), r.exports = v, v.default = v;
})))());
G.default;
G.default.stringify;
G.default.fromJSON;
G.default.plugin;
G.default.parse;
G.default.list;
G.default.document;
G.default.comment;
G.default.atRule;
G.default.rule;
G.default.decl;
G.default.root;
G.default.CssSyntaxError;
G.default.Declaration;
G.default.Container;
G.default.Processor;
G.default.Document;
G.default.Comment;
G.default.Warning;
G.default.AtRule;
G.default.Result;
G.default.Input;
G.default.Rule;
G.default.Root;
G.default.Node;
var pr = {
  Node: [
    "childNodes",
    "parentNode",
    "parentElement",
    "textContent",
    "ownerDocument",
    "firstChild",
    "lastChild",
    "nextSibling",
    "previousSibling"
  ],
  ShadowRoot: ["host", "styleSheets"],
  Element: [
    "shadowRoot",
    "querySelector",
    "querySelectorAll"
  ],
  MutationObserver: []
}, mr = {
  Node: ["contains", "getRootNode"],
  ShadowRoot: ["getSelection"],
  Element: [],
  MutationObserver: ["constructor"]
}, Be = {}, Pt = {}, gr = 0;
function on(e) {
  const r = globalThis?.Zone?.__symbol__?.(e);
  if (r && globalThis[r]) return globalThis[r];
}
function Yt(e) {
  if (Be[e]) return Be[e];
  const r = (on(e) || globalThis[e]).prototype, o = e in pr ? pr[e] : void 0, c = !!(o && o.every((h) => !!Object.getOwnPropertyDescriptor(r, h)?.get?.toString().includes("[native code]"))), f = e in mr ? mr[e] : void 0, m = !!(f && f.every((h) => typeof r[h] == "function" && r[h]?.toString().includes("[native code]")));
  if (c && m)
    return Be[e] = r, r;
  let p;
  try {
    p = document.createElement("iframe"), p.style.display = "none", document.body.appendChild(p);
    const h = p.contentWindow[e].prototype;
    if (!h) throw new Error("no prototype on untainted constructor");
    const g = navigator.userAgent;
    return g.includes("Safari") && !g.includes("Chrome") ? (p.classList.add("rr-block"), p.setAttribute("__rrwebUntaintedMutationObserver", ""), Pt[e] = () => p?.remove()) : p.remove(), Be[e] = h, h;
  } catch {
    return p?.remove(), r;
  }
}
var Qe = {};
function he(e, r, o) {
  const c = Qe[e]?.[o];
  if (c) return c.call(r);
  const f = Yt(e), m = Object.getOwnPropertyDescriptor(f, o)?.get;
  return m ? ((Qe[e] || (Qe[e] = {}))[o] = m, m.call(r)) : r[o];
}
var Mt = {};
function es(e, r, o) {
  const c = `${e}.${String(o)}`;
  if (Mt[c]) return Mt[c].bind(r);
  const f = Yt(e)[o];
  return typeof f != "function" ? r[o] : (Mt[c] = f, f.bind(r));
}
function an(e) {
  return he("Node", e, "ownerDocument");
}
function ln(e) {
  return he("Node", e, "childNodes");
}
function un(e) {
  return he("Node", e, "parentNode");
}
function cn(e) {
  return he("Node", e, "parentElement");
}
function fn(e) {
  return he("Node", e, "textContent");
}
function hn(e) {
  return he("Node", e, "firstChild");
}
function dn(e) {
  return he("Node", e, "lastChild");
}
function pn(e) {
  return he("Node", e, "nextSibling");
}
function mn(e) {
  return he("Node", e, "previousSibling");
}
function gn(e, r) {
  return es("Node", e, "contains")(r);
}
function yn(e) {
  return es("Node", e, "getRootNode")();
}
function wn(e) {
  return !e || !("host" in e) ? null : he("ShadowRoot", e, "host");
}
function vn(e) {
  return e.styleSheets;
}
function bn(e) {
  return !e || !("shadowRoot" in e) ? null : he("Element", e, "shadowRoot");
}
function Sn(e, r) {
  return he("Element", e, "querySelector")(r);
}
function xn(e, r) {
  return he("Element", e, "querySelectorAll")(r);
}
function ts() {
  const e = Yt("MutationObserver");
  gr++;
  let r = !1;
  return [e.constructor, () => {
    if (r || (r = !0, --gr !== 0)) return;
    const o = Pt.MutationObserver;
    if (o)
      try {
        o();
      } finally {
        delete Be.MutationObserver, delete Pt.MutationObserver;
      }
  }];
}
var ze = Date.now;
/* @__PURE__ */ /[1-9][0-9]{12}/.test(Date.now().toString()) || (ze = () => (/* @__PURE__ */ new Date()).getTime());
function Re(e, r, o) {
  try {
    if (!(r in e)) return () => {
    };
    const c = e[r], f = o(c);
    return typeof f == "function" && (f.prototype = f.prototype || {}, Object.defineProperties(f, { __rrweb_original__: {
      enumerable: !1,
      value: c
    } })), e[r] = f, () => {
      e[r] = c;
    };
  } catch {
    return () => {
    };
  }
}
var T = {
  ownerDocument: an,
  childNodes: ln,
  parentNode: un,
  parentElement: cn,
  textContent: fn,
  firstChild: hn,
  lastChild: dn,
  nextSibling: pn,
  previousSibling: mn,
  contains: gn,
  getRootNode: yn,
  host: wn,
  styleSheets: vn,
  shadowRoot: bn,
  querySelector: Sn,
  querySelectorAll: xn,
  nowTimestamp: ze,
  mutationObserverCtor: ts,
  patch: Re
};
function se(e, r, o = document) {
  const c = {
    capture: !0,
    passive: !0
  };
  return o.addEventListener(e, r, c), () => o.removeEventListener(e, r, c);
}
var Ae = `Please stop import mirror directly. Instead of that,\r
now you can use replayer.getMirror() to access the mirror instance of a replayer,\r
or you can use record.mirror to access the mirror instance during recording.`, yr = {
  map: {},
  getId() {
    return console.error(Ae), -1;
  },
  getNode() {
    return console.error(Ae), null;
  },
  removeNodeFromMap() {
    console.error(Ae);
  },
  has() {
    return console.error(Ae), !1;
  },
  reset() {
    console.error(Ae);
  }
};
typeof window < "u" && window.Proxy && window.Reflect && (yr = new Proxy(yr, { get(e, r, o) {
  return r === "map" && console.error(Ae), Reflect.get(e, r, o);
} }));
function je(e, r, o = {}) {
  let c = null, f = 0;
  return function(...m) {
    const p = Date.now();
    !f && o.leading === !1 && (f = p);
    const h = r - (p - f), g = this;
    h <= 0 || h > r ? (c && (clearTimeout(c), c = null), f = p, e.apply(g, m)) : !c && o.trailing !== !1 && (c = setTimeout(() => {
      f = o.leading === !1 ? 0 : Date.now(), c = null, e.apply(g, m);
    }, h));
  };
}
function gt(e, r, o, c, f = window) {
  const m = f.Object.getOwnPropertyDescriptor(e, r);
  return f.Object.defineProperty(e, r, c ? o : { set(p) {
    setTimeout(() => {
      o.set.call(this, p);
    }, 0), m && m.set && m.set.call(this, p);
  } }), () => gt(e, r, m || {}, !0);
}
function rs(e) {
  const r = e.document;
  return {
    left: r.scrollingElement ? r.scrollingElement.scrollLeft : e.pageXOffset !== void 0 ? e.pageXOffset : r.documentElement.scrollLeft || r?.body && T.parentElement(r.body)?.scrollLeft || r?.body?.scrollLeft || 0,
    top: r.scrollingElement ? r.scrollingElement.scrollTop : e.pageYOffset !== void 0 ? e.pageYOffset : r?.documentElement.scrollTop || r?.body && T.parentElement(r.body)?.scrollTop || r?.body?.scrollTop || 0
  };
}
function ss() {
  return window.innerHeight || document.documentElement && document.documentElement.clientHeight || document.body && document.body.clientHeight;
}
function is() {
  return window.innerWidth || document.documentElement && document.documentElement.clientWidth || document.body && document.body.clientWidth;
}
function ns(e) {
  return e ? e.nodeType === e.ELEMENT_NODE ? e : T.parentElement(e) : null;
}
function oe(e, r, o, c) {
  if (!e) return !1;
  const f = ns(e);
  if (!f) return !1;
  try {
    if (typeof r == "string") {
      if (f.classList.contains(r) || c && f.closest("." + r) !== null) return !0;
    } else if (lt(f, r, c)) return !0;
  } catch {
  }
  return !!(o && (f.matches(o) || c && f.closest(o) !== null));
}
function Cn(e, r) {
  return r.getId(e) !== -1;
}
function Rt(e, r, o) {
  return e.tagName === "TITLE" && o.headTitleMutations ? !0 : r.getId(e) === -2;
}
function os(e, r) {
  if (Fe(e)) return !1;
  const o = r.getId(e);
  if (!r.has(o)) return !0;
  const c = T.parentNode(e);
  return c && c.nodeType === e.DOCUMENT_NODE ? !1 : c ? os(c, r) : !0;
}
function Tt(e) {
  return !!e.changedTouches;
}
function On(e = window) {
  "NodeList" in e && !e.NodeList.prototype.forEach && (e.NodeList.prototype.forEach = Array.prototype.forEach), "DOMTokenList" in e && !e.DOMTokenList.prototype.forEach && (e.DOMTokenList.prototype.forEach = Array.prototype.forEach);
}
function as(e, r) {
  return !!(e.nodeName === "IFRAME" && r.getMeta(e));
}
function ls(e, r) {
  return !!(e.nodeName === "LINK" && e.nodeType === e.ELEMENT_NODE && e.getAttribute && e.getAttribute("rel") === "stylesheet" && r.getMeta(e));
}
function Dt(e) {
  return e ? "RRNodeType" in e && "shadowRoot" in e ? !!e.shadowRoot : !!T.shadowRoot(e) : !1;
}
var En = class {
  constructor() {
    k(this, "id", 1);
    k(this, "styleIDMap", /* @__PURE__ */ new WeakMap());
  }
  getId(e) {
    return this.styleIDMap.get(e) ?? -1;
  }
  has(e) {
    return this.styleIDMap.has(e);
  }
  /**
  * @returns If the stylesheet is in the mirror, returns the id of the stylesheet. If not, return the new assigned id.
  */
  add(e, r) {
    if (this.has(e)) return this.getId(e);
    let o;
    return r === void 0 ? o = this.id++ : o = r, this.styleIDMap.set(e, o), o;
  }
  reset() {
    this.styleIDMap = /* @__PURE__ */ new WeakMap(), this.id = 1;
  }
  generateId() {
    return this.id++;
  }
};
function us(e) {
  let r = null;
  return "getRootNode" in e && T.getRootNode(e)?.nodeType === Node.DOCUMENT_FRAGMENT_NODE && T.host(T.getRootNode(e)) && (r = T.host(T.getRootNode(e))), r;
}
function Mn(e) {
  let r = e, o;
  for (; o = us(r); ) r = o;
  return r;
}
function Rn(e) {
  const r = T.ownerDocument(e);
  if (!r) return !1;
  const o = Mn(e);
  return T.contains(r, o);
}
function Ut(e) {
  const r = T.ownerDocument(e);
  return r ? T.contains(r, e) || Rn(e) : !1;
}
var B = /* @__PURE__ */ (function(e) {
  return e[e.DomContentLoaded = 0] = "DomContentLoaded", e[e.Load = 1] = "Load", e[e.FullSnapshot = 2] = "FullSnapshot", e[e.IncrementalSnapshot = 3] = "IncrementalSnapshot", e[e.Meta = 4] = "Meta", e[e.Custom = 5] = "Custom", e[e.Plugin = 6] = "Plugin", e[e.Asset = 7] = "Asset", e[e.Annotation = 8] = "Annotation", e;
})({}), F = /* @__PURE__ */ (function(e) {
  return e[e.Mutation = 0] = "Mutation", e[e.MouseMove = 1] = "MouseMove", e[e.MouseInteraction = 2] = "MouseInteraction", e[e.Scroll = 3] = "Scroll", e[e.ViewportResize = 4] = "ViewportResize", e[e.Input = 5] = "Input", e[e.TouchMove = 6] = "TouchMove", e[e.MediaInteraction = 7] = "MediaInteraction", e[e.StyleSheetRule = 8] = "StyleSheetRule", e[e.CanvasMutation = 9] = "CanvasMutation", e[e.Font = 10] = "Font", e[e.Log = 11] = "Log", e[e.Drag = 12] = "Drag", e[e.StyleDeclaration = 13] = "StyleDeclaration", e[e.Selection = 14] = "Selection", e[e.AdoptedStyleSheet = 15] = "AdoptedStyleSheet", e[e.CustomElement = 16] = "CustomElement", e;
})({}), ce = /* @__PURE__ */ (function(e) {
  return e[e.MouseUp = 0] = "MouseUp", e[e.MouseDown = 1] = "MouseDown", e[e.Click = 2] = "Click", e[e.ContextMenu = 3] = "ContextMenu", e[e.DblClick = 4] = "DblClick", e[e.Focus = 5] = "Focus", e[e.Blur = 6] = "Blur", e[e.TouchStart = 7] = "TouchStart", e[e.TouchMove_Departed = 8] = "TouchMove_Departed", e[e.TouchEnd = 9] = "TouchEnd", e[e.TouchCancel = 10] = "TouchCancel", e;
})({}), be = /* @__PURE__ */ (function(e) {
  return e[e.Mouse = 0] = "Mouse", e[e.Pen = 1] = "Pen", e[e.Touch = 2] = "Touch", e;
})({}), He = /* @__PURE__ */ (function(e) {
  return e[e["2D"] = 0] = "2D", e[e.WebGL = 1] = "WebGL", e[e.WebGL2 = 2] = "WebGL2", e;
})({}), De = /* @__PURE__ */ (function(e) {
  return e[e.Play = 0] = "Play", e[e.Pause = 1] = "Pause", e[e.Seeked = 2] = "Seeked", e[e.VolumeChange = 3] = "VolumeChange", e[e.RateChange = 4] = "RateChange", e;
})({}), In = /* @__PURE__ */ (function(e) {
  return e[e.Document = 0] = "Document", e[e.DocumentType = 1] = "DocumentType", e[e.Element = 2] = "Element", e[e.Text = 3] = "Text", e[e.CDATA = 4] = "CDATA", e[e.Comment = 5] = "Comment", e;
})({}), wr = (e, r) => `${e}@${r}`, An = class {
  constructor() {
    k(this, "frozen", !1);
    k(this, "locked", !1);
    k(this, "texts", []);
    k(this, "attributes", []);
    k(this, "attributeMap", /* @__PURE__ */ new WeakMap());
    k(this, "removes", []);
    k(this, "mapRemoves", []);
    k(this, "movedMap", {});
    /**
    * the browser MutationObserver emits multiple mutations after
    * a delay for performance reasons, making tracing added nodes hard
    * in our `processMutations` callback function.
    * For example, if we append an element el_1 into body, and then append
    * another element el_2 into el_1, these two mutations may be passed to the
    * callback function together when the two operations were done.
    * Generally we need to trace child nodes of newly added nodes, but in this
    * case if we count el_2 as el_1's child node in the first mutation record,
    * then we will count el_2 again in the second mutation record which was
    * duplicated.
    * To avoid of duplicate counting added nodes, we use a Set to store
    * added nodes and its child nodes during iterate mutation records. Then
    * collect added nodes from the Set which have no duplicate copy. But
    * this also causes newly added nodes will not be serialized with id ASAP,
    * which means all the id related calculation should be lazy too.
    */
    k(this, "addedSet", /* @__PURE__ */ new Set());
    k(this, "movedSet", /* @__PURE__ */ new Set());
    k(this, "droppedSet", /* @__PURE__ */ new Set());
    k(this, "removesSubTreeCache", /* @__PURE__ */ new Set());
    k(this, "mutationCb");
    k(this, "blockClass");
    k(this, "blockSelector");
    k(this, "maskTextClass");
    k(this, "maskTextSelector");
    k(this, "inlineStylesheet");
    k(this, "maskInputOptions");
    k(this, "maskTextFn");
    k(this, "maskInputFn");
    k(this, "keepIframeSrcFn");
    k(this, "recordCanvas");
    k(this, "inlineImages");
    k(this, "slimDOMOptions");
    k(this, "dataURLOptions");
    k(this, "doc");
    k(this, "mirror");
    k(this, "iframeManager");
    k(this, "stylesheetManager");
    k(this, "shadowDomManager");
    k(this, "processedNodeManager");
    k(this, "processMutations", (e) => {
      e.forEach(this.processMutation), this.emit();
    });
    k(this, "emit", () => {
      if (this.frozen || this.locked) return;
      const e = [], r = /* @__PURE__ */ new Set();
      for (; this.mapRemoves.length; ) this.mirror.removeNodeFromMap(this.mapRemoves.shift());
      for (const l of this.movedSet) {
        const i = T.parentNode(l);
        this.removesSubTreeCache.has(i) && !this.movedSet.has(i) || this.addedSet.add(l);
      }
      let o = null, c = null, f = -1, m = null, p = !1;
      const h = /* @__PURE__ */ new Set(), g = this.addedSet.values();
      let y = g.next();
      for (; this.addedSet.size; ) {
        if (o !== null && this.addedSet.has(T.previousSibling(o)))
          m = o, o = T.previousSibling(o);
        else {
          for (this.addedSet.has(y.value) || (y = g.next()), o = y.value; ; ) {
            if (c = T.parentNode(o), this.addedSet.has(c)) {
              o = c;
              continue;
            }
            break;
          }
          if (h.has(c)) c = null;
          else if (c) {
            if (Ut(c) ? (p = vr(this.droppedSet, c) || this.removesSubTreeCache.has(c), p && vr(this.movedSet, o) && (p = !1)) : p = !0, this.addedSet.has(T.lastChild(c)))
              o = T.lastChild(c), m = null;
            else for (; ; ) {
              if (m = T.nextSibling(o), this.addedSet.has(m)) {
                o = m;
                continue;
              }
              break;
            }
            if (f = Fe(c) ? this.mirror.getId(us(o)) : this.mirror.getId(c), f === -1 && c.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
              const a = T.host(c);
              f = this.mirror.getId(a);
            }
          }
        }
        if (this.addedSet.delete(o), !c || f === -1) {
          h.add(o);
          continue;
        } else if (p) {
          this.droppedSet.add(o);
          continue;
        }
        let l = !1;
        if (o.nodeType === Node.TEXT_NODE) {
          const a = c.tagName;
          if (a === "TEXTAREA") continue;
          a === "STYLE" && r.has(f) && (l = !0);
        }
        let i = m ? this.mirror.getId(m) : null;
        for (; i === -2; )
          m = m && T.nextSibling(m), i = m && this.mirror.getId(m);
        if (i === -1) {
          console.warn("Couldn't record new node. Couldn't find mirror id for nextSibling:", m), o = null;
          continue;
        }
        const s = ke(o, {
          doc: this.doc,
          mirror: this.mirror,
          blockClass: this.blockClass,
          blockSelector: this.blockSelector,
          maskTextClass: this.maskTextClass,
          maskTextSelector: this.maskTextSelector,
          skipChild: !0,
          newlyAddedElement: !0,
          inlineStylesheet: this.inlineStylesheet,
          maskInputOptions: this.maskInputOptions,
          maskTextFn: this.maskTextFn,
          maskInputFn: this.maskInputFn,
          slimDOMOptions: this.slimDOMOptions,
          dataURLOptions: this.dataURLOptions,
          recordCanvas: this.recordCanvas,
          inlineImages: this.inlineImages,
          onSerialize: (a) => {
            as(a, this.mirror) && this.iframeManager.addIframe(a), ls(a, this.mirror) && this.stylesheetManager.trackLinkElement(a), Dt(o) && this.shadowDomManager.addShadowRoot(T.shadowRoot(o), this.doc);
          },
          onIframeLoad: (a, t) => {
            this.iframeManager.attachIframe(a, t), this.shadowDomManager.observeAttachShadow(a);
          },
          onStylesheetLoad: (a, t) => {
            this.stylesheetManager.attachLinkElement(a, t);
          },
          cssCaptured: l
        });
        s && (e.push({
          parentId: f,
          nextId: i,
          node: s
        }), r.add(s.id));
      }
      const S = {
        texts: this.texts.map((l) => {
          const i = l.node, s = T.parentNode(i);
          return s && s.tagName === "TEXTAREA" && this.genTextAreaValueMutation(s), {
            id: this.mirror.getId(i),
            value: l.value
          };
        }).filter((l) => !r.has(l.id)).filter((l) => this.mirror.has(l.id)),
        attributes: this.attributes.map((l) => {
          const { attributes: i } = l;
          if (typeof i.style == "string") {
            const s = JSON.stringify(l.styleDiff), a = JSON.stringify(l._unchangedStyles);
            s.length < i.style.length && (s + a).split("var(").length === i.style.split("var(").length && (i.style = l.styleDiff);
          }
          return {
            id: this.mirror.getId(l.node),
            attributes: i
          };
        }).filter((l) => !r.has(l.id)).filter((l) => this.mirror.has(l.id)),
        removes: this.removes,
        adds: e
      };
      !S.texts.length && !S.attributes.length && !S.removes.length && !S.adds.length || (this.texts = [], this.attributes = [], this.attributeMap = /* @__PURE__ */ new WeakMap(), this.removes = [], this.addedSet = /* @__PURE__ */ new Set(), this.movedSet = /* @__PURE__ */ new Set(), this.droppedSet = /* @__PURE__ */ new Set(), this.removesSubTreeCache = /* @__PURE__ */ new Set(), this.movedMap = {}, this.mutationCb(S));
    });
    k(this, "genTextAreaValueMutation", (e) => {
      let r = this.attributeMap.get(e);
      r || (r = {
        node: e,
        attributes: {},
        styleDiff: {},
        _unchangedStyles: {}
      }, this.attributes.push(r), this.attributeMap.set(e, r));
      const o = Array.from(T.childNodes(e), (c) => T.textContent(c) || "").join("");
      r.attributes.value = nt({
        element: e,
        maskInputOptions: this.maskInputOptions,
        tagName: e.tagName,
        type: ot(e),
        value: o,
        maskInputFn: this.maskInputFn
      });
    });
    k(this, "processMutation", (e) => {
      if (!Rt(e.target, this.mirror, this.slimDOMOptions))
        switch (e.type) {
          case "characterData": {
            const r = T.textContent(e.target);
            !oe(e.target, this.blockClass, this.blockSelector, !1) && r !== e.oldValue && this.texts.push({
              value: zr(e.target, this.maskTextClass, this.maskTextSelector, !0) && r ? this.maskTextFn ? this.maskTextFn(r, ns(e.target)) : r.replace(/[\S]/g, "*") : r,
              node: e.target
            });
            break;
          }
          case "attributes": {
            const r = e.target, o = Ce(r.tagName);
            let c = e.attributeName, f = e.target.getAttribute(c);
            if (c === "value") {
              const p = ot(r);
              f = nt({
                element: r,
                maskInputOptions: this.maskInputOptions,
                tagName: r.tagName,
                type: p,
                value: f,
                maskInputFn: this.maskInputFn
              });
            }
            if (oe(e.target, this.blockClass, this.blockSelector, !1) || f === e.oldValue) return;
            let m = this.attributeMap.get(e.target);
            if (o === "iframe" && c === "src" && !this.keepIframeSrcFn(f))
              if (!r.contentDocument) c = "rr_src";
              else return;
            if (m || (m = {
              node: e.target,
              attributes: {},
              styleDiff: {},
              _unchangedStyles: {}
            }, this.attributes.push(m), this.attributeMap.set(e.target, m)), c === "type" && o === "input" && (e.oldValue || "").toLowerCase() === "password" && r.setAttribute("data-rr-is-password", "true"), !$r(o, c))
              if (m.attributes[c] = Fr(this.doc, o, Ce(c), f), c === "style") {
                const p = this.doc.createElement("span");
                e.oldValue && (p.style.cssText = e.oldValue);
                for (const h of Array.from(r.style)) {
                  const g = r.style.getPropertyValue(h), y = r.style.getPropertyPriority(h);
                  g !== p.style.getPropertyValue(h) || y !== p.style.getPropertyPriority(h) ? y === "" ? m.styleDiff[h] = g : m.styleDiff[h] = [g, y] : m._unchangedStyles[h] = [g, y];
                }
                for (const h of Array.from(p.style)) r.style.getPropertyValue(h) === "" && (m.styleDiff[h] = !1);
              } else c === "open" && r.tagName === "DIALOG" && (r.matches("dialog:modal") ? m.attributes.rr_open_mode = "modal" : m.attributes.rr_open_mode = "non-modal");
            break;
          }
          case "childList":
            if (oe(e.target, this.blockClass, this.blockSelector, !0)) return;
            if (e.target.tagName === "TEXTAREA") {
              this.genTextAreaValueMutation(e.target);
              return;
            }
            e.addedNodes.forEach((r) => this.genAdds(r, e.target)), e.removedNodes.forEach((r) => {
              Ut(r) || this.shadowDomManager.removeShadowRootsIn(r);
              const o = this.mirror.getId(r), c = Fe(e.target) ? this.mirror.getId(T.host(e.target)) : this.mirror.getId(e.target);
              oe(e.target, this.blockClass, this.blockSelector, !1) || Rt(r, this.mirror, this.slimDOMOptions) || !Cn(r, this.mirror) || (this.addedSet.has(r) ? (Bt(this.addedSet, r), this.droppedSet.add(r)) : this.addedSet.has(e.target) && o === -1 || os(e.target, this.mirror) || (this.movedSet.has(r) && this.movedMap[wr(o, c)] ? Bt(this.movedSet, r) : (this.removes.push({
                parentId: c,
                id: o,
                isShadow: Fe(e.target) && $e(e.target) ? !0 : void 0
              }), _n(r, this.removesSubTreeCache))), this.mapRemoves.push(r));
            });
        }
    });
    /**
    * Make sure you check if `n`'s parent is blocked before calling this function
    * */
    k(this, "genAdds", (e, r) => {
      if (!this.processedNodeManager.inOtherBuffer(e, this) && !(this.addedSet.has(e) || this.movedSet.has(e))) {
        if (this.mirror.hasNode(e)) {
          if (Rt(e, this.mirror, this.slimDOMOptions)) return;
          this.movedSet.add(e);
          let o = null;
          r && this.mirror.hasNode(r) && (o = this.mirror.getId(r)), o && o !== -1 && (this.movedMap[wr(this.mirror.getId(e), o)] = !0);
        } else
          this.addedSet.add(e), this.droppedSet.delete(e);
        oe(e, this.blockClass, this.blockSelector, !1) || (T.childNodes(e).forEach((o) => this.genAdds(o)), Dt(e) && T.childNodes(T.shadowRoot(e)).forEach((o) => {
          this.processedNodeManager.add(o, this), this.genAdds(o, e);
        }));
      }
    });
  }
  init(e) {
    [
      "mutationCb",
      "blockClass",
      "blockSelector",
      "maskTextClass",
      "maskTextSelector",
      "inlineStylesheet",
      "maskInputOptions",
      "maskTextFn",
      "maskInputFn",
      "keepIframeSrcFn",
      "recordCanvas",
      "inlineImages",
      "slimDOMOptions",
      "dataURLOptions",
      "doc",
      "mirror",
      "iframeManager",
      "stylesheetManager",
      "shadowDomManager",
      "processedNodeManager"
    ].forEach((r) => {
      this[r] = e[r];
    });
  }
  freeze() {
    this.frozen = !0;
  }
  unfreeze() {
    this.frozen = !1, this.emit();
  }
  isFrozen() {
    return this.frozen;
  }
  lock() {
    this.locked = !0;
  }
  unlock() {
    this.locked = !1, this.emit();
  }
};
function Bt(e, r) {
  e.delete(r), T.childNodes(r).forEach((o) => Bt(e, o));
}
function _n(e, r) {
  const o = [e];
  for (; o.length; ) {
    const c = o.pop();
    r.has(c) || (r.add(c), T.childNodes(c).forEach((f) => o.push(f)));
  }
}
function vr(e, r) {
  return e.size === 0 ? !1 : cs(e, r);
}
function cs(e, r) {
  if (e.has(r)) return !0;
  const o = T.parentNode(r);
  return o ? cs(e, o) : !1;
}
var We;
function kn(e) {
  We = e;
}
function Nn() {
  We = void 0;
}
var $ = (e) => We ? ((...o) => {
  try {
    return e(...o);
  } catch (c) {
    if (We && We(c) === !0) return;
    throw c;
  }
}) : e, Pe = /* @__PURE__ */ new Set();
function Ge(e) {
  try {
    if ("composedPath" in e) {
      const r = e.composedPath();
      if (r.length) return r[0];
    } else if ("path" in e && e.path.length) return e.path[0];
  } catch {
  }
  return e && e.target;
}
function fs(e, r) {
  const o = new An();
  Pe.add(o), o.init(e);
  const [c, f] = ts(), m = new c($(o.processMutations.bind(o)));
  return m.observe(r, {
    attributes: !0,
    attributeOldValue: !0,
    characterData: !0,
    characterDataOldValue: !0,
    childList: !0,
    subtree: !0
  }), () => {
    m.disconnect(), Pe.delete(o), f();
  };
}
function Ln({ mousemoveCb: e, sampling: r, doc: o, mirror: c }) {
  if (r.mousemove === !1) return () => {
  };
  const f = typeof r.mousemove == "number" ? r.mousemove : 50, m = typeof r.mousemoveCallback == "number" ? r.mousemoveCallback : 500;
  let p = [], h;
  const g = je($((l) => {
    const i = Date.now() - h;
    e(p.map((s) => (s.timeOffset -= i, s)), l), p = [], h = null;
  }), m), y = $(je($((l) => {
    const i = Ge(l), { clientX: s, clientY: a } = Tt(l) ? l.changedTouches[0] : l;
    h || (h = ze()), p.push({
      x: s,
      y: a,
      id: c.getId(i),
      timeOffset: ze() - h
    }), g(typeof DragEvent < "u" && l instanceof DragEvent ? F.Drag : l instanceof MouseEvent ? F.MouseMove : F.TouchMove);
  }), f, { trailing: !1 })), S = [
    se("mousemove", y, o),
    se("touchmove", y, o),
    se("drag", y, o)
  ];
  return $(() => {
    S.forEach((l) => l());
  });
}
function Pn({ mouseInteractionCb: e, doc: r, mirror: o, blockClass: c, blockSelector: f, sampling: m }) {
  if (m.mouseInteraction === !1) return () => {
  };
  const p = m.mouseInteraction === !0 || m.mouseInteraction === void 0 ? {} : m.mouseInteraction, h = [];
  let g = null;
  const y = (S) => (l) => {
    const i = Ge(l);
    if (oe(i, c, f, !0)) return;
    let s = null, a = S;
    if ("pointerType" in l) {
      switch (l.pointerType) {
        case "mouse":
          s = be.Mouse;
          break;
        case "touch":
          s = be.Touch;
          break;
        case "pen":
          s = be.Pen;
      }
      s === be.Touch ? ce[S] === ce.MouseDown ? a = "TouchStart" : ce[S] === ce.MouseUp && (a = "TouchEnd") : be.Pen;
    } else Tt(l) && (s = be.Touch);
    s !== null ? (g = s, (a.startsWith("Touch") && s === be.Touch || a.startsWith("Mouse") && s === be.Mouse) && (s = null)) : ce[S] === ce.Click && (s = g, g = null);
    const t = Tt(l) ? l.changedTouches[0] : l;
    if (!t) return;
    const n = o.getId(i), { clientX: u, clientY: d } = t;
    $(e)({
      type: ce[a],
      id: n,
      x: u,
      y: d,
      ...s !== null && { pointerType: s }
    });
  };
  return Object.keys(ce).filter((S) => Number.isNaN(Number(S)) && !S.endsWith("_Departed") && p[S] !== !1).forEach((S) => {
    let l = Ce(S);
    const i = y(S);
    if (window.PointerEvent) switch (ce[S]) {
      case ce.MouseDown:
      case ce.MouseUp:
        l = l.replace("mouse", "pointer");
        break;
      case ce.TouchStart:
      case ce.TouchEnd:
        return;
    }
    h.push(se(l, i, r));
  }), $(() => {
    h.forEach((S) => S());
  });
}
function hs({ scrollCb: e, doc: r, mirror: o, blockClass: c, blockSelector: f, sampling: m }) {
  return se("scroll", $(je($((p) => {
    const h = Ge(p);
    if (!h || oe(h, c, f, !0)) return;
    const g = o.getId(h);
    if (h === r && r.defaultView) {
      const y = rs(r.defaultView);
      e({
        id: g,
        x: y.left,
        y: y.top
      });
    } else e({
      id: g,
      x: h.scrollLeft,
      y: h.scrollTop
    });
  }), m.scroll || 100)), r);
}
function Tn({ viewportResizeCb: e }, { win: r }) {
  let o = -1, c = -1;
  return se("resize", $(je($(() => {
    const f = ss(), m = is();
    (o !== f || c !== m) && (e({
      width: Number(m),
      height: Number(f)
    }), o = f, c = m);
  }), 200)), r);
}
var Dn = [
  "INPUT",
  "TEXTAREA",
  "SELECT"
], br = /* @__PURE__ */ new WeakMap();
function Un({ inputCb: e, doc: r, mirror: o, blockClass: c, blockSelector: f, ignoreClass: m, ignoreSelector: p, maskInputOptions: h, maskInputFn: g, sampling: y, userTriggeredOnInput: S }) {
  function l(u) {
    let d = Ge(u);
    const b = u.isTrusted, v = d && d.tagName;
    if (d && v === "OPTION" && (d = T.parentElement(d)), !d || !v || Dn.indexOf(v) < 0 || oe(d, c, f, !0) || d.classList.contains(m) || p && d.matches(p)) return;
    let E = d.value, O = !1;
    const x = ot(d) || "";
    x === "radio" || x === "checkbox" ? O = d.checked : (h[v.toLowerCase()] || h[x]) && (E = nt({
      element: d,
      maskInputOptions: h,
      tagName: v,
      type: x,
      value: E,
      maskInputFn: g
    })), i(d, S ? {
      text: E,
      isChecked: O,
      userTriggered: b
    } : {
      text: E,
      isChecked: O
    });
    const w = d.name;
    x === "radio" && w && O && r.querySelectorAll(`input[type="radio"][name="${w}"]`).forEach((C) => {
      if (C !== d) {
        const M = C.value;
        i(C, S ? {
          text: M,
          isChecked: !O,
          userTriggered: !1
        } : {
          text: M,
          isChecked: !O
        });
      }
    });
  }
  function i(u, d) {
    const b = br.get(u);
    if (!b || b.text !== d.text || b.isChecked !== d.isChecked) {
      br.set(u, d);
      const v = o.getId(u);
      $(e)({
        ...d,
        id: v
      });
    }
  }
  const s = (y.input === "last" ? ["change"] : ["input", "change"]).map((u) => se(u, $(l), r)), a = r.defaultView;
  if (!a) return () => {
    s.forEach((u) => u());
  };
  const t = a.Object.getOwnPropertyDescriptor(a.HTMLInputElement.prototype, "value"), n = [
    [a.HTMLInputElement.prototype, "value"],
    [a.HTMLInputElement.prototype, "checked"],
    [a.HTMLSelectElement.prototype, "value"],
    [a.HTMLTextAreaElement.prototype, "value"],
    [a.HTMLSelectElement.prototype, "selectedIndex"],
    [a.HTMLOptionElement.prototype, "selected"]
  ];
  return t && t.set && s.push(...n.map((u) => gt(u[0], u[1], { set() {
    $(l)({
      target: this,
      isTrusted: !1
    });
  } }, !1, a))), $(() => {
    s.forEach((u) => u());
  });
}
function ut(e) {
  const r = [];
  function o(c, f) {
    if (Ze("CSSGroupingRule") && c.parentRule instanceof CSSGroupingRule || Ze("CSSMediaRule") && c.parentRule instanceof CSSMediaRule || Ze("CSSSupportsRule") && c.parentRule instanceof CSSSupportsRule || Ze("CSSConditionRule") && c.parentRule instanceof CSSConditionRule) {
      const m = Array.from(c.parentRule.cssRules).indexOf(c);
      return f.unshift(m), o(c.parentRule, f);
    } else if (c.parentStyleSheet) {
      const m = Array.from(c.parentStyleSheet.cssRules).indexOf(c);
      f.unshift(m);
    }
    return f;
  }
  return o(e, r);
}
function xe(e, r, o) {
  let c, f;
  return e ? (e.ownerNode ? c = r.getId(e.ownerNode) : f = o.getId(e), {
    styleId: f,
    id: c
  }) : {};
}
function Bn({ styleSheetRuleCb: e, mirror: r, stylesheetManager: o }, { win: c }) {
  if (!c.CSSStyleSheet || !c.CSSStyleSheet.prototype) return () => {
  };
  const f = c.CSSStyleSheet.prototype.insertRule;
  c.CSSStyleSheet.prototype.insertRule = new Proxy(f, { apply: $((S, l, i) => {
    const [s, a] = i, { id: t, styleId: n } = xe(l, r, o.styleMirror);
    return (t && t !== -1 || n && n !== -1) && e({
      id: t,
      styleId: n,
      adds: [{
        rule: s,
        index: a
      }]
    }), S.apply(l, i);
  }) }), c.CSSStyleSheet.prototype.addRule = function(S, l, i = this.cssRules.length) {
    const s = `${S} { ${l} }`;
    return c.CSSStyleSheet.prototype.insertRule.apply(this, [s, i]);
  };
  const m = c.CSSStyleSheet.prototype.deleteRule;
  c.CSSStyleSheet.prototype.deleteRule = new Proxy(m, { apply: $((S, l, i) => {
    const [s] = i, { id: a, styleId: t } = xe(l, r, o.styleMirror);
    return (a && a !== -1 || t && t !== -1) && e({
      id: a,
      styleId: t,
      removes: [{ index: s }]
    }), S.apply(l, i);
  }) }), c.CSSStyleSheet.prototype.removeRule = function(S) {
    return c.CSSStyleSheet.prototype.deleteRule.apply(this, [S]);
  };
  let p;
  c.CSSStyleSheet.prototype.replace && (p = c.CSSStyleSheet.prototype.replace, c.CSSStyleSheet.prototype.replace = new Proxy(p, { apply: $((S, l, i) => {
    const [s] = i, { id: a, styleId: t } = xe(l, r, o.styleMirror);
    return (a && a !== -1 || t && t !== -1) && e({
      id: a,
      styleId: t,
      replace: s
    }), S.apply(l, i);
  }) }));
  let h;
  c.CSSStyleSheet.prototype.replaceSync && (h = c.CSSStyleSheet.prototype.replaceSync, c.CSSStyleSheet.prototype.replaceSync = new Proxy(h, { apply: $((S, l, i) => {
    const [s] = i, { id: a, styleId: t } = xe(l, r, o.styleMirror);
    return (a && a !== -1 || t && t !== -1) && e({
      id: a,
      styleId: t,
      replaceSync: s
    }), S.apply(l, i);
  }) }));
  const g = {};
  et("CSSGroupingRule") ? g.CSSGroupingRule = c.CSSGroupingRule : (et("CSSMediaRule") && (g.CSSMediaRule = c.CSSMediaRule), et("CSSConditionRule") && (g.CSSConditionRule = c.CSSConditionRule), et("CSSSupportsRule") && (g.CSSSupportsRule = c.CSSSupportsRule));
  const y = {};
  return Object.entries(g).forEach(([S, l]) => {
    y[S] = {
      insertRule: l.prototype.insertRule,
      deleteRule: l.prototype.deleteRule
    }, l.prototype.insertRule = new Proxy(y[S].insertRule, { apply: $((i, s, a) => {
      const [t, n] = a, { id: u, styleId: d } = xe(s.parentStyleSheet, r, o.styleMirror);
      return (u && u !== -1 || d && d !== -1) && e({
        id: u,
        styleId: d,
        adds: [{
          rule: t,
          index: [...ut(s), n || 0]
        }]
      }), i.apply(s, a);
    }) }), l.prototype.deleteRule = new Proxy(y[S].deleteRule, { apply: $((i, s, a) => {
      const [t] = a, { id: n, styleId: u } = xe(s.parentStyleSheet, r, o.styleMirror);
      return (n && n !== -1 || u && u !== -1) && e({
        id: n,
        styleId: u,
        removes: [{ index: [...ut(s), t] }]
      }), i.apply(s, a);
    }) });
  }), $(() => {
    c.CSSStyleSheet.prototype.insertRule = f, c.CSSStyleSheet.prototype.deleteRule = m, p && (c.CSSStyleSheet.prototype.replace = p), h && (c.CSSStyleSheet.prototype.replaceSync = h), Object.entries(g).forEach(([S, l]) => {
      l.prototype.insertRule = y[S].insertRule, l.prototype.deleteRule = y[S].deleteRule;
    });
  });
}
function ds({ mirror: e, stylesheetManager: r }, o) {
  let c = null;
  o.nodeName === "#document" ? c = e.getId(o) : c = e.getId(T.host(o));
  const f = o.nodeName === "#document" ? o.defaultView?.Document : o.ownerDocument?.defaultView?.ShadowRoot, m = f?.prototype ? Object.getOwnPropertyDescriptor(f?.prototype, "adoptedStyleSheets") : void 0;
  return c === null || c === -1 || !f || !m ? () => {
  } : (Object.defineProperty(o, "adoptedStyleSheets", {
    configurable: m.configurable,
    enumerable: m.enumerable,
    get() {
      return m.get?.call(this);
    },
    set(p) {
      const h = m.set?.call(this, p);
      if (c !== null && c !== -1) try {
        r.adoptStyleSheets(p, c);
      } catch {
      }
      return h;
    }
  }), $(() => {
    Object.defineProperty(o, "adoptedStyleSheets", {
      configurable: m.configurable,
      enumerable: m.enumerable,
      get: m.get,
      set: m.set
    });
  }));
}
function Fn({ styleDeclarationCb: e, mirror: r, ignoreCSSAttributes: o, stylesheetManager: c }, { win: f }) {
  const m = f.CSSStyleDeclaration.prototype.setProperty;
  f.CSSStyleDeclaration.prototype.setProperty = new Proxy(m, { apply: $((h, g, y) => {
    const [S, l, i] = y;
    if (o.has(S)) return m.apply(g, [
      S,
      l,
      i
    ]);
    const { id: s, styleId: a } = xe(g.parentRule?.parentStyleSheet, r, c.styleMirror);
    return (s && s !== -1 || a && a !== -1) && e({
      id: s,
      styleId: a,
      set: {
        property: S,
        value: l,
        priority: i
      },
      index: ut(g.parentRule)
    }), h.apply(g, y);
  }) });
  const p = f.CSSStyleDeclaration.prototype.removeProperty;
  return f.CSSStyleDeclaration.prototype.removeProperty = new Proxy(p, { apply: $((h, g, y) => {
    const [S] = y;
    if (o.has(S)) return p.apply(g, [S]);
    const { id: l, styleId: i } = xe(g.parentRule?.parentStyleSheet, r, c.styleMirror);
    return (l && l !== -1 || i && i !== -1) && e({
      id: l,
      styleId: i,
      remove: { property: S },
      index: ut(g.parentRule)
    }), h.apply(g, y);
  }) }), $(() => {
    f.CSSStyleDeclaration.prototype.setProperty = m, f.CSSStyleDeclaration.prototype.removeProperty = p;
  });
}
function $n({ mediaInteractionCb: e, blockClass: r, blockSelector: o, mirror: c, sampling: f, doc: m }) {
  const p = $((g) => je($((y) => {
    const S = Ge(y);
    if (!S || !(S instanceof HTMLMediaElement) || oe(S, r, o, !0)) return;
    const { currentTime: l, volume: i, muted: s, playbackRate: a, loop: t } = S;
    e({
      type: g,
      id: c.getId(S),
      currentTime: l,
      volume: i,
      muted: s,
      playbackRate: a,
      loop: t
    });
  }), f.media || 500)), h = [
    se("play", p(De.Play), m),
    se("pause", p(De.Pause), m),
    se("seeked", p(De.Seeked), m),
    se("volumechange", p(De.VolumeChange), m),
    se("ratechange", p(De.RateChange), m)
  ];
  return $(() => {
    h.forEach((g) => g());
  });
}
function Wn({ fontCb: e, doc: r }) {
  const o = r.defaultView;
  if (!o) return () => {
  };
  const c = [], f = /* @__PURE__ */ new WeakMap(), m = o.FontFace;
  o.FontFace = function(g, y, S) {
    const l = new m(g, y, S);
    return f.set(l, {
      family: g,
      buffer: typeof y != "string",
      descriptors: S,
      fontSource: typeof y == "string" ? y : JSON.stringify(Array.from(new Uint8Array(y)))
    }), l;
  };
  const p = Re(r.fonts, "add", function(h) {
    return function(g) {
      return setTimeout($(() => {
        const y = f.get(g);
        y && (e(y), f.delete(g));
      }), 0), h.apply(this, [g]);
    };
  });
  return c.push(() => {
    o.FontFace = m;
  }), c.push(p), $(() => {
    c.forEach((h) => h());
  });
}
function zn(e) {
  const { doc: r, mirror: o, blockClass: c, blockSelector: f, selectionCb: m } = e;
  let p = !0;
  const h = $(() => {
    const g = r.getSelection();
    if (!g || p && g?.isCollapsed) return;
    p = g.isCollapsed || !1;
    const y = [], S = g.rangeCount || 0;
    for (let l = 0; l < S; l++) {
      const { startContainer: i, startOffset: s, endContainer: a, endOffset: t } = g.getRangeAt(l);
      oe(i, c, f, !0) || oe(a, c, f, !0) || y.push({
        start: o.getId(i),
        startOffset: s,
        end: o.getId(a),
        endOffset: t
      });
    }
    m({ ranges: y });
  });
  return h(), se("selectionchange", h);
}
function jn({ doc: e, customElementCb: r }) {
  const o = e.defaultView;
  return !o || !o.customElements ? () => {
  } : Re(o.customElements, "define", function(c) {
    return function(f, m, p) {
      try {
        r({ define: { name: f } });
      } catch {
        console.warn(`Custom element callback failed for ${f}`);
      }
      return c.apply(this, [
        f,
        m,
        p
      ]);
    };
  });
}
function Hn(e, r) {
  const { mutationCb: o, mousemoveCb: c, mouseInteractionCb: f, scrollCb: m, viewportResizeCb: p, inputCb: h, mediaInteractionCb: g, styleSheetRuleCb: y, styleDeclarationCb: S, canvasMutationCb: l, fontCb: i, selectionCb: s, customElementCb: a } = e;
  e.mutationCb = (...t) => {
    r.mutation && r.mutation(...t), o(...t);
  }, e.mousemoveCb = (...t) => {
    r.mousemove && r.mousemove(...t), c(...t);
  }, e.mouseInteractionCb = (...t) => {
    r.mouseInteraction && r.mouseInteraction(...t), f(...t);
  }, e.scrollCb = (...t) => {
    r.scroll && r.scroll(...t), m(...t);
  }, e.viewportResizeCb = (...t) => {
    r.viewportResize && r.viewportResize(...t), p(...t);
  }, e.inputCb = (...t) => {
    r.input && r.input(...t), h(...t);
  }, e.mediaInteractionCb = (...t) => {
    r.mediaInteaction && r.mediaInteaction(...t), g(...t);
  }, e.styleSheetRuleCb = (...t) => {
    r.styleSheetRule && r.styleSheetRule(...t), y(...t);
  }, e.styleDeclarationCb = (...t) => {
    r.styleDeclaration && r.styleDeclaration(...t), S(...t);
  }, e.canvasMutationCb = (...t) => {
    r.canvasMutation && r.canvasMutation(...t), l(...t);
  }, e.fontCb = (...t) => {
    r.font && r.font(...t), i(...t);
  }, e.selectionCb = (...t) => {
    r.selection && r.selection(...t), s(...t);
  }, e.customElementCb = (...t) => {
    r.customElement && r.customElement(...t), a(...t);
  };
}
function qn(e, r = {}) {
  const o = e.doc.defaultView;
  if (!o) return () => {
  };
  Hn(e, r);
  let c;
  e.recordDOM && (c = fs(e, e.doc));
  const f = Ln(e), m = Pn(e), p = hs(e), h = Tn(e, { win: o }), g = Un(e), y = $n(e);
  let S = () => {
  }, l = () => {
  }, i = () => {
  }, s = () => {
  };
  e.recordDOM && (S = Bn(e, { win: o }), l = ds(e, e.doc), i = Fn(e, { win: o }), e.collectFonts && (s = Wn(e)));
  const a = zn(e), t = jn(e), n = [];
  for (const u of e.plugins) n.push(u.observer(u.callback, o, u.options));
  return $(() => {
    c?.(), f(), m(), p(), h(), g(), y(), S(), l(), i(), s(), a(), t(), n.forEach((u) => u());
  });
}
function Ze(e) {
  return typeof window[e] < "u";
}
function et(e) {
  return !!(typeof window[e] < "u" && window[e].prototype && "insertRule" in window[e].prototype && "deleteRule" in window[e].prototype);
}
var Sr = class {
  constructor(e) {
    k(this, "generateIdFn");
    k(this, "iframeIdToRemoteIdMap", /* @__PURE__ */ new WeakMap());
    k(this, "iframeRemoteIdToIdMap", /* @__PURE__ */ new WeakMap());
    this.generateIdFn = e;
  }
  getId(e, r, o, c) {
    const f = o || this.getIdToRemoteIdMap(e), m = c || this.getRemoteIdToIdMap(e);
    let p = f.get(r);
    return p || (p = this.generateIdFn(), f.set(r, p), m.set(p, r)), p;
  }
  getIds(e, r) {
    const o = this.getIdToRemoteIdMap(e), c = this.getRemoteIdToIdMap(e);
    return r.map((f) => this.getId(e, f, o, c));
  }
  getRemoteId(e, r, o) {
    const c = o || this.getRemoteIdToIdMap(e);
    if (typeof r != "number") return r;
    const f = c.get(r);
    return f || -1;
  }
  getRemoteIds(e, r) {
    const o = this.getRemoteIdToIdMap(e);
    return r.map((c) => this.getRemoteId(e, c, o));
  }
  reset(e) {
    if (!e) {
      this.iframeIdToRemoteIdMap = /* @__PURE__ */ new WeakMap(), this.iframeRemoteIdToIdMap = /* @__PURE__ */ new WeakMap();
      return;
    }
    this.iframeIdToRemoteIdMap.delete(e), this.iframeRemoteIdToIdMap.delete(e);
  }
  getIdToRemoteIdMap(e) {
    let r = this.iframeIdToRemoteIdMap.get(e);
    return r || (r = /* @__PURE__ */ new Map(), this.iframeIdToRemoteIdMap.set(e, r)), r;
  }
  getRemoteIdToIdMap(e) {
    let r = this.iframeRemoteIdToIdMap.get(e);
    return r || (r = /* @__PURE__ */ new Map(), this.iframeRemoteIdToIdMap.set(e, r)), r;
  }
}, Vn = class {
  constructor(e) {
    k(this, "iframes", /* @__PURE__ */ new WeakMap());
    k(this, "crossOriginIframeMap", /* @__PURE__ */ new WeakMap());
    k(this, "crossOriginIframeMirror", new Sr(Br));
    k(this, "crossOriginIframeStyleMirror");
    k(this, "crossOriginIframeRootIdMap", /* @__PURE__ */ new WeakMap());
    k(this, "mirror");
    k(this, "mutationCb");
    k(this, "wrappedEmit");
    k(this, "loadListener");
    k(this, "unloadListener");
    k(this, "attachedWindows", /* @__PURE__ */ new Map());
    k(this, "messageHandler", (e) => this.handleMessage(e));
    k(this, "stylesheetManager");
    k(this, "recordCrossOriginIframes");
    this.mutationCb = e.mutationCb, this.wrappedEmit = e.wrappedEmit, this.stylesheetManager = e.stylesheetManager, this.recordCrossOriginIframes = e.recordCrossOriginIframes, this.crossOriginIframeStyleMirror = new Sr(this.stylesheetManager.styleMirror.generateId.bind(this.stylesheetManager.styleMirror)), this.mirror = e.mirror, this.recordCrossOriginIframes && window.addEventListener("message", this.messageHandler);
  }
  addIframe(e) {
    this.iframes.set(e, !0), e.contentWindow && this.crossOriginIframeMap.set(e.contentWindow, e);
  }
  addLoadListener(e) {
    this.loadListener = e;
  }
  addUnloadListener(e) {
    this.unloadListener = e;
  }
  attachIframe(e, r) {
    this.mutationCb({
      adds: [{
        parentId: this.mirror.getId(e),
        nextId: null,
        node: r
      }],
      removes: [],
      texts: [],
      attributes: [],
      isAttachIframe: !0
    }), this.watchIframeWindow(e), this.loadListener?.(e), e.contentDocument && e.contentDocument.adoptedStyleSheets && e.contentDocument.adoptedStyleSheets.length > 0 && this.stylesheetManager.adoptStyleSheets(e.contentDocument.adoptedStyleSheets, this.mirror.getId(e.contentDocument));
  }
  destroy() {
    window.removeEventListener("message", this.messageHandler), this.attachedWindows.forEach((e) => e());
  }
  watchIframeWindow(e) {
    const r = e.contentWindow;
    if (!r || this.attachedWindows.has(r)) return;
    const o = [], c = () => {
      this.attachedWindows.delete(r), o.forEach((f) => {
        try {
          f();
        } catch {
        }
      });
    };
    this.attachedWindows.set(r, c), this.recordCrossOriginIframes && o.push(se("message", this.messageHandler, r)), o.push(se("pagehide", (f) => {
      if (f.persisted) return;
      const m = r.document;
      c(), this.unloadListener?.(m);
    }, r));
  }
  handleMessage(e) {
    const r = e;
    if (r.data.type !== "rrweb" || r.origin !== r.data.origin || !e.source) return;
    const o = this.crossOriginIframeMap.get(e.source);
    if (!o) return;
    const c = this.transformCrossOriginEvent(o, r.data.event);
    c && this.wrappedEmit(c, r.data.isCheckout);
  }
  transformCrossOriginEvent(e, r) {
    switch (r.type) {
      case B.FullSnapshot: {
        this.crossOriginIframeMirror.reset(e), this.crossOriginIframeStyleMirror.reset(e), this.replaceIdOnNode(r.data.node, e);
        const o = r.data.node.id;
        return this.crossOriginIframeRootIdMap.set(e, o), this.patchRootIdOnNode(r.data.node, o), {
          timestamp: r.timestamp,
          type: B.IncrementalSnapshot,
          data: {
            source: F.Mutation,
            adds: [{
              parentId: this.mirror.getId(e),
              nextId: null,
              node: r.data.node
            }],
            removes: [],
            texts: [],
            attributes: [],
            isAttachIframe: !0
          }
        };
      }
      case B.Meta:
      case B.Load:
      case B.DomContentLoaded:
        return !1;
      case B.Annotation:
      case B.Plugin:
        return r;
      case B.Custom:
        return this.replaceIds(r.data.payload, e, [
          "id",
          "parentId",
          "previousId",
          "nextId"
        ]), r;
      case B.IncrementalSnapshot:
        switch (r.data.source) {
          case F.Mutation:
            return r.data.adds.forEach((o) => {
              this.replaceIds(o, e, [
                "parentId",
                "nextId",
                "previousId"
              ]), this.replaceIdOnNode(o.node, e);
              const c = this.crossOriginIframeRootIdMap.get(e);
              c && this.patchRootIdOnNode(o.node, c);
            }), r.data.removes.forEach((o) => {
              this.replaceIds(o, e, ["parentId", "id"]);
            }), r.data.attributes.forEach((o) => {
              this.replaceIds(o, e, ["id"]);
            }), r.data.texts.forEach((o) => {
              this.replaceIds(o, e, ["id"]);
            }), r;
          case F.Drag:
          case F.TouchMove:
          case F.MouseMove:
            return r.data.positions.forEach((o) => {
              this.replaceIds(o, e, ["id"]);
            }), r;
          case F.ViewportResize:
            return !1;
          case F.MediaInteraction:
          case F.MouseInteraction:
          case F.Scroll:
          case F.CanvasMutation:
          case F.Input:
            return this.replaceIds(r.data, e, ["id"]), r;
          case F.StyleSheetRule:
          case F.StyleDeclaration:
            return this.replaceIds(r.data, e, ["id"]), this.replaceStyleIds(r.data, e, ["styleId"]), r;
          case F.Font:
            return r;
          case F.Selection:
            return r.data.ranges.forEach((o) => {
              this.replaceIds(o, e, ["start", "end"]);
            }), r;
          case F.AdoptedStyleSheet:
            return this.replaceIds(r.data, e, ["id"]), this.replaceStyleIds(r.data, e, ["styleIds"]), r.data.styles?.forEach((o) => {
              this.replaceStyleIds(o, e, ["styleId"]);
            }), r;
        }
    }
    return !1;
  }
  replace(e, r, o, c) {
    for (const f of c)
      !Array.isArray(r[f]) && typeof r[f] != "number" || (Array.isArray(r[f]) ? r[f] = e.getIds(o, r[f]) : r[f] = e.getId(o, r[f]));
    return r;
  }
  replaceIds(e, r, o) {
    return this.replace(this.crossOriginIframeMirror, e, r, o);
  }
  replaceStyleIds(e, r, o) {
    return this.replace(this.crossOriginIframeStyleMirror, e, r, o);
  }
  replaceIdOnNode(e, r) {
    this.replaceIds(e, r, ["id", "rootId"]), "childNodes" in e && e.childNodes.forEach((o) => {
      this.replaceIdOnNode(o, r);
    });
  }
  patchRootIdOnNode(e, r) {
    e.type !== In.Document && !e.rootId && (e.rootId = r), "childNodes" in e && e.childNodes.forEach((o) => {
      this.patchRootIdOnNode(o, r);
    });
  }
}, Gn = class {
  constructor(e) {
    /** Observed shadow roots and the handlers that stop observing them. */
    k(this, "shadowDoms", /* @__PURE__ */ new Map());
    k(this, "mutationCb");
    k(this, "scrollCb");
    k(this, "bypassOptions");
    k(this, "mirror");
    k(this, "restoreHandlers", []);
    this.mutationCb = e.mutationCb, this.scrollCb = e.scrollCb, this.bypassOptions = e.bypassOptions, this.mirror = e.mirror, this.init();
  }
  init() {
    this.reset(), this.patchAttachShadow(Element, document);
  }
  addShadowRoot(e, r) {
    if (!$e(e) || this.shadowDoms.has(e)) return;
    const o = [];
    this.shadowDoms.set(e, o);
    const c = fs({
      ...this.bypassOptions,
      doc: r,
      mutationCb: this.mutationCb,
      mirror: this.mirror,
      shadowDomManager: this
    }, e);
    o.push(c), o.push(hs({
      ...this.bypassOptions,
      scrollCb: this.scrollCb,
      doc: e,
      mirror: this.mirror
    })), setTimeout(() => {
      this.shadowDoms.get(e) === o && (e.adoptedStyleSheets && e.adoptedStyleSheets.length > 0 && this.bypassOptions.stylesheetManager.adoptStyleSheets(e.adoptedStyleSheets, this.mirror.getId(T.host(e))), o.push(ds({
        mirror: this.mirror,
        stylesheetManager: this.bypassOptions.stylesheetManager
      }, e)));
    }, 0);
  }
  removeShadowRootsIn(e) {
    if (this.shadowDoms.size === 0) return;
    const r = T.shadowRoot(e);
    r && (this.shadowDoms.has(r) && this.removeShadowRoot(r), this.removeShadowRootsIn(r)), T.childNodes(e).forEach((o) => this.removeShadowRootsIn(o));
  }
  removeShadowRoot(e) {
    const r = this.shadowDoms.get(e);
    this.shadowDoms.delete(e), r?.forEach(It);
  }
  /**
  * Monkey patch 'attachShadow' of an IFrameElement to observe newly added shadow doms.
  */
  observeAttachShadow(e) {
    !e.contentWindow || !e.contentDocument || this.patchAttachShadow(e.contentWindow.Element, e.contentDocument);
  }
  /**
  * Patch 'attachShadow' to observe newly added shadow doms.
  */
  patchAttachShadow(e, r) {
    const o = this;
    this.restoreHandlers.push(Re(e.prototype, "attachShadow", function(c) {
      return function(f) {
        const m = c.call(this, f), p = T.shadowRoot(this);
        return p && Ut(this) && o.addShadowRoot(p, r), m;
      };
    }));
  }
  reset() {
    this.restoreHandlers.forEach(It), this.restoreHandlers = [];
    const e = this.shadowDoms;
    this.shadowDoms = /* @__PURE__ */ new Map(), e.forEach((r) => r.forEach(It));
  }
};
function It(e) {
  try {
    e();
  } catch {
  }
}
var Ne = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", Jn = typeof Uint8Array > "u" ? [] : /* @__PURE__ */ new Uint8Array(256);
for (var tt = 0; tt < Ne.length; tt++) Jn[Ne.charCodeAt(tt)] = tt;
var Xn = function(e) {
  var r = new Uint8Array(e), o, c = r.length, f = "";
  for (o = 0; o < c; o += 3)
    f += Ne[r[o] >> 2], f += Ne[(r[o] & 3) << 4 | r[o + 1] >> 4], f += Ne[(r[o + 1] & 15) << 2 | r[o + 2] >> 6], f += Ne[r[o + 2] & 63];
  return c % 3 === 2 ? f = f.substring(0, f.length - 1) + "=" : c % 3 === 1 && (f = f.substring(0, f.length - 2) + "=="), f;
}, xr = /* @__PURE__ */ new Map();
function Yn(e, r) {
  let o = xr.get(e);
  return o || (o = /* @__PURE__ */ new Map(), xr.set(e, o)), o.has(r) || o.set(r, []), o.get(r);
}
var ps = (e, r, o) => {
  if (!e || !(gs(e, r) || typeof e == "object")) return;
  const c = e.constructor.name, f = Yn(o, c);
  let m = f.indexOf(e);
  return m === -1 && (m = f.length, f.push(e)), m;
};
function rt(e, r, o) {
  if (e instanceof Array) return e.map((c) => rt(c, r, o));
  if (e === null) return e;
  if (e instanceof Float32Array || e instanceof Float64Array || e instanceof Int32Array || e instanceof Uint32Array || e instanceof Uint8Array || e instanceof Uint16Array || e instanceof Int16Array || e instanceof Int8Array || e instanceof Uint8ClampedArray) return {
    rr_type: e.constructor.name,
    args: [Object.values(e)]
  };
  if (e instanceof ArrayBuffer) return {
    rr_type: e.constructor.name,
    base64: Xn(e)
  };
  if (e instanceof DataView) return {
    rr_type: e.constructor.name,
    args: [
      rt(e.buffer, r, o),
      e.byteOffset,
      e.byteLength
    ]
  };
  if (e instanceof HTMLImageElement) {
    const c = e.constructor.name, { src: f } = e;
    return {
      rr_type: c,
      src: f
    };
  } else {
    if (e instanceof HTMLCanvasElement) return {
      rr_type: "HTMLImageElement",
      src: e.toDataURL()
    };
    if (e instanceof ImageData) return {
      rr_type: e.constructor.name,
      args: [
        rt(e.data, r, o),
        e.width,
        e.height
      ]
    };
    if (gs(e, r) || typeof e == "object") return {
      rr_type: e.constructor.name,
      index: ps(e, r, o)
    };
  }
  return e;
}
var ms = (e, r, o) => e.map((c) => rt(c, r, o)), gs = (e, r) => !![
  "WebGLActiveInfo",
  "WebGLBuffer",
  "WebGLFramebuffer",
  "WebGLProgram",
  "WebGLRenderbuffer",
  "WebGLShader",
  "WebGLShaderPrecisionFormat",
  "WebGLTexture",
  "WebGLUniformLocation",
  "WebGLVertexArrayObject",
  "WebGLVertexArrayObjectOES"
].filter((c) => typeof r[c] == "function").find((c) => e instanceof r[c]);
function Kn(e, r, o, c) {
  const f = [], m = Object.getOwnPropertyNames(r.CanvasRenderingContext2D.prototype);
  for (const p of m) try {
    if (typeof r.CanvasRenderingContext2D.prototype[p] != "function") continue;
    const h = Re(r.CanvasRenderingContext2D.prototype, p, function(g) {
      return function(...y) {
        return oe(this.canvas, o, c, !0) || setTimeout(() => {
          const S = ms(y, r, this);
          e(this.canvas, {
            type: He["2D"],
            property: p,
            args: S
          });
        }, 0), g.apply(this, y);
      };
    });
    f.push(h);
  } catch {
    const h = gt(r.CanvasRenderingContext2D.prototype, p, { set(g) {
      e(this.canvas, {
        type: He["2D"],
        property: p,
        args: [g],
        setter: !0
      });
    } });
    f.push(h);
  }
  return () => {
    f.forEach((p) => p());
  };
}
function Qn(e) {
  return e === "experimental-webgl" ? "webgl" : e;
}
function Cr(e, r, o, c) {
  const f = [];
  try {
    const m = Re(e.HTMLCanvasElement.prototype, "getContext", function(p) {
      return function(h, ...g) {
        if (!oe(this, r, o, !0)) {
          const y = Qn(h);
          if ("__context" in this || (this.__context = y), c && ["webgl", "webgl2"].includes(y))
            if (g[0] && typeof g[0] == "object") {
              const S = g[0];
              S.preserveDrawingBuffer || (S.preserveDrawingBuffer = !0);
            } else g.splice(0, 1, { preserveDrawingBuffer: !0 });
        }
        return p.apply(this, [h, ...g]);
      };
    });
    f.push(m);
  } catch {
    console.error("failed to patch HTMLCanvasElement.prototype.getContext");
  }
  return () => {
    f.forEach((m) => m());
  };
}
function Or(e, r, o, c, f, m) {
  const p = [], h = Object.getOwnPropertyNames(e);
  for (const g of h)
    if (![
      "isContextLost",
      "canvas",
      "drawingBufferWidth",
      "drawingBufferHeight"
    ].includes(g))
      try {
        if (typeof e[g] != "function") continue;
        const y = Re(e, g, function(S) {
          return function(...l) {
            const i = S.apply(this, l);
            if (ps(i, m, this), "tagName" in this.canvas && !oe(this.canvas, c, f, !0)) {
              const s = ms(l, m, this), a = {
                type: r,
                property: g,
                args: s
              };
              o(this.canvas, a);
            }
            return i;
          };
        });
        p.push(y);
      } catch {
        const y = gt(e, g, { set(S) {
          o(this.canvas, {
            type: r,
            property: g,
            args: [S],
            setter: !0
          });
        } });
        p.push(y);
      }
  return p;
}
function Zn(e, r, o, c) {
  const f = [];
  return typeof r.WebGLRenderingContext < "u" && f.push(...Or(r.WebGLRenderingContext.prototype, He.WebGL, e, o, c, r)), typeof r.WebGL2RenderingContext < "u" && f.push(...Or(r.WebGL2RenderingContext.prototype, He.WebGL2, e, o, c, r)), () => {
    f.forEach((m) => m());
  };
}
var ys = `(function() {
	// ../../node_modules/base64-arraybuffer/dist/base64-arraybuffer.es5.js
	var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
	var lookup = typeof Uint8Array === "undefined" ? [] : /* @__PURE__ */ new Uint8Array(256);
	for (var i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
	var encode = function(arraybuffer) {
		var bytes = new Uint8Array(arraybuffer), i, len = bytes.length, base64 = "";
		for (i = 0; i < len; i += 3) {
			base64 += chars[bytes[i] >> 2];
			base64 += chars[(bytes[i] & 3) << 4 | bytes[i + 1] >> 4];
			base64 += chars[(bytes[i + 1] & 15) << 2 | bytes[i + 2] >> 6];
			base64 += chars[bytes[i + 2] & 63];
		}
		if (len % 3 === 2) base64 = base64.substring(0, base64.length - 1) + "=";
		else if (len % 3 === 1) base64 = base64.substring(0, base64.length - 2) + "==";
		return base64;
	};
	// src/record/workers/image-bitmap-data-url-worker.ts
	const lastBlobMap = /* @__PURE__ */ new Map();
	const transparentBlobMap = /* @__PURE__ */ new Map();
	async function getTransparentBlobFor(width, height, dataURLOptions) {
		const id = \`\${width}-\${height}\`;
		if ("OffscreenCanvas" in globalThis) {
			if (transparentBlobMap.has(id)) return transparentBlobMap.get(id);
			const offscreen = new OffscreenCanvas(width, height);
			offscreen.getContext("2d");
			const base64 = encode(await (await offscreen.convertToBlob(dataURLOptions)).arrayBuffer());
			transparentBlobMap.set(id, base64);
			return base64;
		} else return "";
	}
	const worker = self;
	worker.onmessage = async function(e) {
		if ("OffscreenCanvas" in globalThis) {
			const { id, bitmap, width, height, dataURLOptions } = e.data;
			const transparentBase64 = getTransparentBlobFor(width, height, dataURLOptions);
			const offscreen = new OffscreenCanvas(width, height);
			offscreen.getContext("2d").drawImage(bitmap, 0, 0);
			bitmap.close();
			const blob = await offscreen.convertToBlob(dataURLOptions);
			const type = blob.type;
			const base64 = encode(await blob.arrayBuffer());
			if (!lastBlobMap.has(id) && await transparentBase64 === base64) {
				lastBlobMap.set(id, base64);
				return worker.postMessage({ id });
			}
			if (lastBlobMap.get(id) === base64) return worker.postMessage({ id });
			worker.postMessage({
				id,
				type,
				base64,
				width,
				height
			});
			lastBlobMap.set(id, base64);
		} else return worker.postMessage({ id: e.data.id });
	};
})();

//# sourceMappingURL=image-bitmap-data-url-worker-NVDCVKXO.js.map`, Er = typeof self < "u" && self.Blob && new Blob(["(self.URL || self.webkitURL).revokeObjectURL(self.location.href);", ys], { type: "text/javascript;charset=utf-8" });
function eo(e) {
  let r;
  try {
    if (r = Er && (self.URL || self.webkitURL).createObjectURL(Er), !r) throw "";
    const o = new Worker(r, { name: e?.name });
    return o.addEventListener("error", () => {
      (self.URL || self.webkitURL).revokeObjectURL(r);
    }), o;
  } catch {
    return new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(ys), { name: e?.name });
  }
}
var to = class {
  constructor(e) {
    k(this, "pendingCanvasMutations", /* @__PURE__ */ new Map());
    k(this, "rafStamps", {
      latestId: 0,
      invokeId: null
    });
    k(this, "mirror");
    k(this, "mutationCb");
    k(this, "resetObservers");
    k(this, "frozen", !1);
    k(this, "locked", !1);
    k(this, "processMutation", (e, r) => {
      (this.rafStamps.invokeId && this.rafStamps.latestId !== this.rafStamps.invokeId || !this.rafStamps.invokeId) && (this.rafStamps.invokeId = this.rafStamps.latestId), this.pendingCanvasMutations.has(e) || this.pendingCanvasMutations.set(e, []), this.pendingCanvasMutations.get(e).push(r);
    });
    const { sampling: r = "all", win: o, blockClass: c, blockSelector: f, recordCanvas: m, dataURLOptions: p } = e;
    this.mutationCb = e.mutationCb, this.mirror = e.mirror, m && r === "all" && this.initCanvasMutationObserver(o, c, f), m && typeof r == "number" && this.initCanvasFPSObserver(r, o, c, f, { dataURLOptions: p });
  }
  reset() {
    this.pendingCanvasMutations.clear(), this.resetObservers && this.resetObservers();
  }
  freeze() {
    this.frozen = !0;
  }
  unfreeze() {
    this.frozen = !1;
  }
  lock() {
    this.locked = !0;
  }
  unlock() {
    this.locked = !1;
  }
  initCanvasFPSObserver(e, r, o, c, f) {
    const m = Cr(r, o, c, !0), p = /* @__PURE__ */ new Map(), h = new eo();
    h.onmessage = (s) => {
      const { id: a } = s.data;
      if (p.set(a, !1), !("base64" in s.data)) return;
      const { base64: t, type: n, width: u, height: d } = s.data;
      this.mutationCb({
        id: a,
        type: He["2D"],
        commands: [{
          property: "clearRect",
          args: [
            0,
            0,
            u,
            d
          ]
        }, {
          property: "drawImage",
          args: [
            {
              rr_type: "ImageBitmap",
              args: [{
                rr_type: "Blob",
                data: [{
                  rr_type: "ArrayBuffer",
                  base64: t
                }],
                type: n
              }]
            },
            0,
            0
          ]
        }]
      });
    };
    const g = 1e3 / e;
    let y = 0, S;
    const l = () => {
      const s = [];
      return r.document.querySelectorAll("canvas").forEach((a) => {
        oe(a, o, c, !0) || s.push(a);
      }), s;
    }, i = (s) => {
      if (y && s - y < g) {
        S = requestAnimationFrame(i);
        return;
      }
      y = s, l().forEach(async (a) => {
        const t = this.mirror.getId(a);
        if (p.get(t) || a.width === 0 || a.height === 0) return;
        if (p.set(t, !0), ["webgl", "webgl2"].includes(a.__context)) {
          const u = a.getContext(a.__context);
          u?.getContextAttributes()?.preserveDrawingBuffer === !1 && u.clear(u.COLOR_BUFFER_BIT);
        }
        const n = await createImageBitmap(a);
        h.postMessage({
          id: t,
          bitmap: n,
          width: a.width,
          height: a.height,
          dataURLOptions: f.dataURLOptions
        }, [n]);
      }), S = requestAnimationFrame(i);
    };
    S = requestAnimationFrame(i), this.resetObservers = () => {
      m(), cancelAnimationFrame(S);
    };
  }
  initCanvasMutationObserver(e, r, o) {
    this.startRAFTimestamping(), this.startPendingCanvasMutationFlusher();
    const c = Cr(e, r, o, !1), f = Kn(this.processMutation.bind(this), e, r, o), m = Zn(this.processMutation.bind(this), e, r, o);
    this.resetObservers = () => {
      c(), f(), m();
    };
  }
  startPendingCanvasMutationFlusher() {
    requestAnimationFrame(() => this.flushPendingCanvasMutations());
  }
  startRAFTimestamping() {
    const e = (r) => {
      this.rafStamps.latestId = r, requestAnimationFrame(e);
    };
    requestAnimationFrame(e);
  }
  flushPendingCanvasMutations() {
    this.pendingCanvasMutations.forEach((e, r) => {
      const o = this.mirror.getId(r);
      this.flushPendingCanvasMutationFor(r, o);
    }), requestAnimationFrame(() => this.flushPendingCanvasMutations());
  }
  flushPendingCanvasMutationFor(e, r) {
    if (this.frozen || this.locked) return;
    const o = this.pendingCanvasMutations.get(e);
    if (!o || r === -1) return;
    const c = o.map((m) => {
      const { type: p, ...h } = m;
      return h;
    }), { type: f } = o[0];
    this.mutationCb({
      id: r,
      type: f,
      commands: c
    }), this.pendingCanvasMutations.delete(e);
  }
}, ro = class {
  constructor(e) {
    k(this, "trackedLinkElements", /* @__PURE__ */ new WeakSet());
    k(this, "mutationCb");
    k(this, "adoptedStyleSheetCb");
    k(this, "styleMirror", new En());
    this.mutationCb = e.mutationCb, this.adoptedStyleSheetCb = e.adoptedStyleSheetCb;
  }
  attachLinkElement(e, r) {
    "_cssText" in r.attributes && this.mutationCb({
      adds: [],
      removes: [],
      texts: [],
      attributes: [{
        id: r.id,
        attributes: r.attributes
      }]
    }), this.trackLinkElement(e);
  }
  trackLinkElement(e) {
    this.trackedLinkElements.has(e) || (this.trackedLinkElements.add(e), this.trackStylesheetInLinkElement(e));
  }
  adoptStyleSheets(e, r) {
    if (e.length === 0) return;
    const o = {
      id: r,
      styleIds: []
    }, c = [];
    for (const f of e) {
      let m;
      this.styleMirror.has(f) ? m = this.styleMirror.getId(f) : (m = this.styleMirror.add(f), c.push({
        styleId: m,
        rules: Array.from(f.rules || CSSRule, (p, h) => ({
          rule: Pr(p, f.href),
          index: h
        }))
      })), o.styleIds.push(m);
    }
    c.length > 0 && (o.styles = c), this.adoptedStyleSheetCb(o);
  }
  reset() {
    this.styleMirror.reset(), this.trackedLinkElements = /* @__PURE__ */ new WeakSet();
  }
  trackStylesheetInLinkElement(e) {
  }
}, so = class {
  constructor() {
    k(this, "nodeMap", /* @__PURE__ */ new WeakMap());
    k(this, "active", !1);
  }
  inOtherBuffer(e, r) {
    const o = this.nodeMap.get(e);
    return o && Array.from(o).some((c) => c !== r);
  }
  add(e, r) {
    this.active || (this.active = !0, requestAnimationFrame(() => {
      this.nodeMap = /* @__PURE__ */ new WeakMap(), this.active = !1;
    })), this.nodeMap.set(e, (this.nodeMap.get(e) || /* @__PURE__ */ new Set()).add(r));
  }
  destroy() {
  }
}, X, st, Se, qe = !1;
try {
  if (Array.from([1], (e) => e * 2)[0] !== 2) {
    const e = document.createElement("iframe");
    document.body.appendChild(e), Array.from = e.contentWindow?.Array.from || Array.from, document.body.removeChild(e);
  }
} catch (e) {
  console.debug("Unable to override Array.from", e);
}
var de = Ei();
function Te(e = {}) {
  const { emit: r, checkoutEveryNms: o, checkoutEveryNth: c, blockClass: f = "rr-block", blockSelector: m = null, ignoreClass: p = "rr-ignore", ignoreSelector: h = null, maskTextClass: g = "rr-mask", maskTextSelector: y = null, inlineStylesheet: S = !0, maskAllInputs: l, maskInputOptions: i, slimDOMOptions: s, maskInputFn: a, maskTextFn: t, hooks: n, packFn: u, sampling: d = {}, dataURLOptions: b = {}, mousemoveWait: v, recordDOM: E = !0, recordCanvas: O = !1, recordCrossOriginIframes: x = !1, recordAfter: w = e.recordAfter === "DOMContentLoaded" ? e.recordAfter : "load", userTriggeredOnInput: C = !1, collectFonts: M = !1, inlineImages: A = !1, plugins: R, keepIframeSrcFn: N = () => !1, ignoreCSSAttributes: L = /* @__PURE__ */ new Set([]), errorHandler: le } = e;
  kn(le);
  const H = x ? window.parent === window : !0;
  let I = !1;
  if (!H) try {
    window.parent.document && (I = !1);
  } catch {
    I = !0;
  }
  if (H && !r) throw new Error("emit function is required");
  if (!H && !I) return () => {
  };
  v !== void 0 && d.mousemove === void 0 && (d.mousemove = v), de.reset();
  const ue = l === !0 ? {
    color: !0,
    date: !0,
    "datetime-local": !0,
    email: !0,
    month: !0,
    number: !0,
    range: !0,
    search: !0,
    tel: !0,
    text: !0,
    time: !0,
    url: !0,
    week: !0,
    textarea: !0,
    select: !0,
    password: !0
  } : i !== void 0 ? i : { password: !0 }, U = jr(s);
  On();
  let Y, ee = 0;
  const K = (W) => {
    for (const ne of R || []) ne.eventProcessor && (W = ne.eventProcessor(W));
    return u && !I && (W = u(W)), W;
  };
  X = (W, ne) => {
    const D = W;
    if (D.timestamp = ze(), D.type !== B.FullSnapshot && !(D.type === B.IncrementalSnapshot && D.data.source === F.Mutation)) {
      Se.unfreeze();
      for (const q of Pe) if (q.isFrozen()) q.unfreeze();
      else break;
    }
    if (H) r?.(K(D), ne);
    else if (I) {
      const q = {
        type: "rrweb",
        event: K(D),
        origin: window.location.origin,
        isCheckout: ne
      };
      window.parent.postMessage(q, "*");
    }
    if (D.type === B.FullSnapshot)
      Y = D, ee = 0;
    else if (D.type === B.IncrementalSnapshot) {
      if (D.data.source === F.Mutation && D.data.isAttachIframe) return;
      ee++;
      const q = c && ee >= c, Q = o && D.timestamp - Y.timestamp > o;
      (q || Q) && st(!0);
    }
  };
  const ye = (W) => {
    X({
      type: B.IncrementalSnapshot,
      data: {
        source: F.Mutation,
        ...W
      }
    });
  }, we = (W) => X({
    type: B.IncrementalSnapshot,
    data: {
      source: F.Scroll,
      ...W
    }
  }), _ = (W) => X({
    type: B.IncrementalSnapshot,
    data: {
      source: F.CanvasMutation,
      ...W
    }
  }), ve = (W) => X({
    type: B.IncrementalSnapshot,
    data: {
      source: F.AdoptedStyleSheet,
      ...W
    }
  }), te = new ro({
    mutationCb: ye,
    adoptedStyleSheetCb: ve
  }), ie = new Vn({
    mirror: de,
    mutationCb: ye,
    stylesheetManager: te,
    recordCrossOriginIframes: x,
    wrappedEmit: X
  });
  for (const W of R || []) W.getMirror && W.getMirror({
    nodeMirror: de,
    crossOriginIframeMirror: ie.crossOriginIframeMirror,
    crossOriginIframeStyleMirror: ie.crossOriginIframeStyleMirror
  });
  const Me = new so();
  Se = new to({
    recordCanvas: O,
    mutationCb: _,
    win: window,
    blockClass: f,
    blockSelector: m,
    mirror: de,
    sampling: d.canvas,
    dataURLOptions: b
  });
  const ae = new Gn({
    mutationCb: ye,
    scrollCb: we,
    bypassOptions: {
      blockClass: f,
      blockSelector: m,
      maskTextClass: g,
      maskTextSelector: y,
      inlineStylesheet: S,
      maskInputOptions: ue,
      dataURLOptions: b,
      maskTextFn: t,
      maskInputFn: a,
      recordCanvas: O,
      inlineImages: A,
      sampling: d,
      slimDOMOptions: U,
      iframeManager: ie,
      stylesheetManager: te,
      canvasManager: Se,
      keepIframeSrcFn: N,
      processedNodeManager: Me
    },
    mirror: de
  });
  st = (W = !1) => {
    if (!E) return;
    X({
      type: B.Meta,
      data: {
        href: window.location.href,
        width: is(),
        height: ss()
      }
    }, W), te.reset(), ae.init(), Se.lock(), Pe.forEach((D) => D.lock());
    const ne = Ki(document, {
      mirror: de,
      blockClass: f,
      blockSelector: m,
      maskTextClass: g,
      maskTextSelector: y,
      inlineStylesheet: S,
      maskAllInputs: ue,
      maskTextFn: t,
      maskInputFn: a,
      slimDOM: U,
      dataURLOptions: b,
      recordCanvas: O,
      inlineImages: A,
      onSerialize: (D) => {
        as(D, de) && ie.addIframe(D), ls(D, de) && te.trackLinkElement(D), Dt(D) && ae.addShadowRoot(T.shadowRoot(D), document);
      },
      onIframeLoad: (D, q) => {
        ie.attachIframe(D, q), ae.observeAttachShadow(D);
      },
      onStylesheetLoad: (D, q) => {
        te.attachLinkElement(D, q);
      },
      keepIframeSrcFn: N
    });
    if (!ne) return console.warn("Failed to snapshot the document");
    X({
      type: B.FullSnapshot,
      data: {
        node: ne,
        initialOffset: rs(window)
      }
    }, W), Se.unlock(), Pe.forEach((D) => D.unlock()), document.adoptedStyleSheets && document.adoptedStyleSheets.length > 0 && te.adoptStyleSheets(document.adoptedStyleSheets, de.getId(document));
  };
  try {
    const W = [], ne = (Q) => $(qn)({
      mutationCb: ye,
      mousemoveCb: (P, Ct) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: Ct,
          positions: P
        }
      }),
      mouseInteractionCb: (P) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: F.MouseInteraction,
          ...P
        }
      }),
      scrollCb: we,
      viewportResizeCb: (P) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: F.ViewportResize,
          ...P
        }
      }),
      inputCb: (P) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: F.Input,
          ...P
        }
      }),
      mediaInteractionCb: (P) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: F.MediaInteraction,
          ...P
        }
      }),
      styleSheetRuleCb: (P) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: F.StyleSheetRule,
          ...P
        }
      }),
      styleDeclarationCb: (P) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: F.StyleDeclaration,
          ...P
        }
      }),
      canvasMutationCb: _,
      fontCb: (P) => X({
        type: B.IncrementalSnapshot,
        data: {
          source: F.Font,
          ...P
        }
      }),
      selectionCb: (P) => {
        X({
          type: B.IncrementalSnapshot,
          data: {
            source: F.Selection,
            ...P
          }
        });
      },
      customElementCb: (P) => {
        X({
          type: B.IncrementalSnapshot,
          data: {
            source: F.CustomElement,
            ...P
          }
        });
      },
      blockClass: f,
      ignoreClass: p,
      ignoreSelector: h,
      maskTextClass: g,
      maskTextSelector: y,
      maskInputOptions: ue,
      inlineStylesheet: S,
      sampling: d,
      recordDOM: E,
      recordCanvas: O,
      inlineImages: A,
      userTriggeredOnInput: C,
      collectFonts: M,
      doc: Q,
      maskInputFn: a,
      maskTextFn: t,
      keepIframeSrcFn: N,
      blockSelector: m,
      slimDOMOptions: U,
      dataURLOptions: b,
      mirror: de,
      iframeManager: ie,
      stylesheetManager: te,
      shadowDomManager: ae,
      processedNodeManager: Me,
      canvasManager: Se,
      ignoreCSSAttributes: L,
      plugins: R?.filter((P) => P.observer)?.map((P) => ({
        observer: P.observer,
        options: P.options,
        callback: (Ct) => X({
          type: B.Plugin,
          data: {
            plugin: P.name,
            payload: Ct
          }
        })
      })) || []
    }, n), D = /* @__PURE__ */ new Map();
    ie.addLoadListener((Q) => {
      try {
        const P = Q.contentDocument;
        if (D.has(P)) return;
        D.set(P, ne(P));
      } catch (P) {
        console.warn(P);
      }
    }), ie.addUnloadListener((Q) => {
      const P = D.get(Q);
      P && (D.delete(Q), P(), ae.removeShadowRootsIn(Q), de.removeNodeFromMap(Q));
    });
    const q = () => {
      st(), W.push(ne(document)), qe = !0;
    };
    return ["interactive", "complete"].includes(document.readyState) ? q() : (W.push(se("DOMContentLoaded", () => {
      X({
        type: B.DomContentLoaded,
        data: {}
      }), w === "DOMContentLoaded" && q();
    })), W.push(se("load", () => {
      X({
        type: B.Load,
        data: {}
      }), w === "load" && q();
    }, window))), () => {
      [...W, ...D.values()].forEach((Q) => {
        try {
          Q();
        } catch (P) {
          String(P).toLowerCase().includes("cross-origin") || console.warn(P);
        }
      }), D.clear(), ie.destroy(), Me.destroy(), ae.reset(), Se.reset(), qe = !1, Nn();
    };
  } catch (W) {
    console.warn(W);
  }
}
Te.addCustomEvent = (e, r) => {
  if (!qe) throw new Error("please add custom event after start recording");
  X({
    type: B.Custom,
    data: {
      tag: e,
      payload: r
    }
  });
};
Te.addAnnotation = (e) => {
  if (!qe) throw new Error("please add annotation after recording started");
  X({
    type: B.Annotation,
    data: e
  });
};
Te.freezePage = () => {
  Se.freeze(), Pe.forEach((e) => e.freeze());
};
Te.takeFullSnapshot = (e) => {
  if (!qe) throw new Error("please take full snapshot after start recording");
  st(e);
};
Te.mirror = de;
var io = Object.create, ws = Object.defineProperty, no = Object.getOwnPropertyDescriptor, oo = Object.getOwnPropertyNames, ao = Object.getPrototypeOf, lo = Object.prototype.hasOwnProperty, j = (e, r) => () => (r || (e((r = { exports: {} }).exports, r, r.exports), e = null), r.exports), uo = (e, r, o, c) => {
  if (r && typeof r == "object" || typeof r == "function") for (var f = oo(r), m = 0, p = f.length, h; m < p; m++)
    h = f[m], !lo.call(e, h) && h !== o && ws(e, h, {
      get: ((g) => r[g]).bind(null, h),
      enumerable: !(c = no(r, h)) || c.enumerable
    });
  return e;
}, co = (e, r, o) => (o = e != null ? io(ao(e)) : {}, uo(ws(o, "default", {
  value: e,
  enumerable: !0
}), e));
Date.now().toString();
var fo = /* @__PURE__ */ j(((e, r) => {
  var o = String, c = function() {
    return {
      isColorSupported: !1,
      reset: o,
      bold: o,
      dim: o,
      italic: o,
      underline: o,
      inverse: o,
      hidden: o,
      strikethrough: o,
      black: o,
      red: o,
      green: o,
      yellow: o,
      blue: o,
      magenta: o,
      cyan: o,
      white: o,
      gray: o,
      bgBlack: o,
      bgRed: o,
      bgGreen: o,
      bgYellow: o,
      bgBlue: o,
      bgMagenta: o,
      bgCyan: o,
      bgWhite: o,
      blackBright: o,
      redBright: o,
      greenBright: o,
      yellowBright: o,
      blueBright: o,
      magentaBright: o,
      cyanBright: o,
      whiteBright: o,
      bgBlackBright: o,
      bgRedBright: o,
      bgGreenBright: o,
      bgYellowBright: o,
      bgBlueBright: o,
      bgMagentaBright: o,
      bgCyanBright: o,
      bgWhiteBright: o
    };
  };
  r.exports = c(), r.exports.createColors = c;
})), ge = /* @__PURE__ */ j(((e, r) => {
  r.exports = {};
})), Kt = /* @__PURE__ */ j(((e, r) => {
  var o = fo(), c = ge(), f = class vs extends Error {
    constructor(p, h, g, y, S, l) {
      super(p), this.name = "CssSyntaxError", this.reason = p, S && (this.file = S), y && (this.source = y), l && (this.plugin = l), typeof h < "u" && typeof g < "u" && (typeof h == "number" ? (this.line = h, this.column = g) : (this.line = h.line, this.column = h.column, this.endLine = g.line, this.endColumn = g.column)), this.setMessage(), Error.captureStackTrace && Error.captureStackTrace(this, vs);
    }
    setMessage() {
      this.message = this.plugin ? this.plugin + ": " : "", this.message += this.file ? this.file : "<css input>", typeof this.line < "u" && (this.message += ":" + this.line + ":" + this.column), this.message += ": " + this.reason;
    }
    showSourceCode(p) {
      if (!this.source) return "";
      let h = this.source;
      p == null && (p = o.isColorSupported);
      let g = (t) => t, y = (t) => t, S = (t) => t;
      if (p) {
        let { bold: t, gray: n, red: u } = o.createColors(!0);
        y = (d) => t(u(d)), g = (d) => n(d), c && (S = (d) => c(d));
      }
      let l = h.split(/\r?\n/), i = Math.max(this.line - 3, 0), s = Math.min(this.line + 2, l.length), a = String(s).length;
      return l.slice(i, s).map((t, n) => {
        let u = i + 1 + n, d = " " + (" " + u).slice(-a) + " | ";
        if (u === this.line) {
          if (t.length > 160) {
            let v = 20, E = Math.max(0, this.column - v), O = Math.max(this.column + v, this.endColumn + v), x = t.slice(E, O), w = g(d.replace(/\d/g, " ")) + t.slice(0, Math.min(this.column - 1, 19)).replace(/[^\t]/g, " ");
            return y(">") + g(d) + S(x) + `
 ` + w + y("^");
          }
          let b = g(d.replace(/\d/g, " ")) + t.slice(0, this.column - 1).replace(/[^\t]/g, " ");
          return y(">") + g(d) + S(t) + `
 ` + b + y("^");
        }
        return " " + g(d) + S(t);
      }).join(`
`);
    }
    toString() {
      let p = this.showSourceCode();
      return p && (p = `

` + p + `
`), this.name + ": " + this.message + p;
    }
  };
  r.exports = f, f.default = f;
})), bs = /* @__PURE__ */ j(((e, r) => {
  var o = /[\t\n\f\r "#'()/;[\\\]{}]/, c = {
    after: `
`,
    beforeClose: `
`,
    beforeComment: `
`,
    beforeDecl: `
`,
    beforeOpen: " ",
    beforeRule: `
`,
    colon: ": ",
    commentLeft: " ",
    commentRight: " ",
    emptyBody: "",
    indent: "    ",
    semicolon: !1
  };
  function f(S) {
    return S[0].toUpperCase() + S.slice(1);
  }
  function m(S, l) {
    let i = "@" + l.name, s = l.params ? S.rawValue(l, "params") : "", a = l.raws.afterName;
    return typeof a > "u" ? a = s ? " " : "" : a === "" && s && !o.test(s[0]) && (a = " "), i + a + s;
  }
  function p(S) {
    if (!S.prop.startsWith("--")) return !1;
    let l = S.raws.before;
    return typeof l > "u" || !/[^\s;]$/.test(l);
  }
  function h(S, l, i) {
    let s = i.nodes, a = s.length - 1;
    for (; a > 0 && s[a].type === "comment"; )
      a -= 1;
    let t = S.raw(i, "semicolon"), n = i.type === "document";
    for (let u = s.length - 1; u >= 0; u--) {
      let d = s[u], b = a !== u || t;
      !b && u < s.length - 1 && (d.type === "atrule" && !d.nodes || d.type === "decl" && p(d)) && (b = !0), l.push({
        document: n,
        node: d,
        semicolon: b
      });
    }
  }
  function g(S, l, i, s) {
    let a = S.raw(i, "between", "beforeOpen");
    S.builder(s + a + "{", i, "start");
    let t = i.nodes && i.nodes.length, n = () => {
      let u = t ? S.raw(i, "after") : S.raw(i, "after", "emptyBody");
      u && S.builder(u), S.builder("}", i, "end"), i.type === "rule" && i.raws.ownSemicolon && S.builder(i.raws.ownSemicolon, i, "end");
    };
    t ? (l.push(n), h(S, l, i)) : n();
  }
  var y = class Ss {
    constructor(l) {
      this.builder = l;
    }
    atrule(l, i) {
      let s = m(this, l);
      if (l.nodes) this.block(l, s);
      else {
        let a = (l.raws.between || "") + (i ? ";" : "");
        this.builder(s + a, l);
      }
    }
    beforeAfter(l, i) {
      let s;
      l.type === "decl" ? s = this.raw(l, null, "beforeDecl") : l.type === "comment" ? s = this.raw(l, null, "beforeComment") : i === "before" ? s = this.raw(l, null, "beforeRule") : s = this.raw(l, null, "beforeClose");
      let a = l.parent, t = 0;
      for (; a && a.type !== "root"; )
        t += 1, a = a.parent;
      if (s.includes(`
`)) {
        let n = this.raw(l, null, "indent");
        if (n.length) for (let u = 0; u < t; u++) s += n;
      }
      return s;
    }
    block(l, i) {
      let s = this.raw(l, "between", "beforeOpen");
      this.builder(i + s + "{", l, "start");
      let a;
      l.nodes && l.nodes.length ? (this.body(l), a = this.raw(l, "after")) : a = this.raw(l, "after", "emptyBody"), a && this.builder(a), this.builder("}", l, "end");
    }
    body(l) {
      let i = Ss.prototype, s = [
        "atrule",
        "block",
        "body",
        "rule",
        "stringify"
      ].every((t) => this[t] === i[t]), a = [];
      for (h(this, a, l); a.length > 0; ) {
        let t = a.pop();
        if (typeof t == "function") {
          t();
          continue;
        }
        let n = t.node, u = this.raw(n, "before");
        u && this.builder(u), s && n.type === "rule" ? g(this, a, n, this.rawValue(n, "selector")) : s && n.type === "atrule" && n.nodes ? g(this, a, n, m(this, n)) : this.stringify(n, t.semicolon);
      }
    }
    comment(l) {
      let i = this.raw(l, "left", "commentLeft"), s = this.raw(l, "right", "commentRight");
      this.builder("/*" + i + l.text + s + "*/", l);
    }
    decl(l, i) {
      let s = l.raws, a = this.raw(l, "between", "colon"), t = l.prop + a + this.rawValue(l, "value");
      l.important && (t += s.important || " !important"), i && (t += ";"), this.builder(t, l);
    }
    document(l) {
      this.body(l);
    }
    raw(l, i, s) {
      let a;
      if (s || (s = i), i && (a = l.raws[i], typeof a < "u"))
        return a;
      let t = l.parent;
      if (s === "before" && (!t || t.type === "root" && t.first === l || t && t.type === "document"))
        return "";
      if (!t) return c[s];
      let n = l.root(), u = n.rawCache || (n.rawCache = {});
      if (typeof u[s] < "u") return u[s];
      if (s === "before" || s === "after") return this.beforeAfter(l, s);
      {
        let d = "raw" + f(s);
        this[d] ? a = this[d](n, l) : n.walk((b) => {
          if (a = b.raws[i], typeof a < "u") return !1;
        });
      }
      return typeof a > "u" && (a = c[s]), u[s] = a, a;
    }
    rawBeforeClose(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && s.nodes.length > 0 && typeof s.raws.after < "u")
          return i = s.raws.after, i.includes(`
`) && (i = i.replace(/[^\n]+$/, "")), !1;
      }), i && (i = i.replace(/\S/g, "")), i;
    }
    rawBeforeComment(l, i) {
      let s;
      return l.walkComments((a) => {
        if (typeof a.raws.before < "u")
          return s = a.raws.before, s.includes(`
`) && (s = s.replace(/[^\n]+$/, "")), !1;
      }), typeof s > "u" ? s = this.raw(i, null, "beforeDecl") : s && (s = s.replace(/\S/g, "")), s;
    }
    rawBeforeDecl(l, i) {
      let s;
      return l.walkDecls((a) => {
        if (typeof a.raws.before < "u")
          return s = a.raws.before, s.includes(`
`) && (s = s.replace(/[^\n]+$/, "")), !1;
      }), typeof s > "u" ? s = this.raw(i, null, "beforeRule") : s && (s = s.replace(/\S/g, "")), s;
    }
    rawBeforeOpen(l) {
      let i;
      return l.walk((s) => {
        if (s.type !== "decl" && (i = s.raws.between, typeof i < "u"))
          return !1;
      }), i;
    }
    rawBeforeRule(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && (s.parent !== l || l.first !== s) && typeof s.raws.before < "u")
          return i = s.raws.before, i.includes(`
`) && (i = i.replace(/[^\n]+$/, "")), !1;
      }), i && (i = i.replace(/\S/g, "")), i;
    }
    rawColon(l) {
      let i;
      return l.walkDecls((s) => {
        if (typeof s.raws.between < "u")
          return i = s.raws.between.replace(/[^\s:]/g, ""), !1;
      }), i;
    }
    rawEmptyBody(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && s.nodes.length === 0 && (i = s.raws.after, typeof i < "u"))
          return !1;
      }), i;
    }
    rawIndent(l) {
      if (l.raws.indent) return l.raws.indent;
      let i;
      return l.walk((s) => {
        let a = s.parent;
        if (a && a !== l && a.parent && a.parent === l && typeof s.raws.before < "u") {
          let t = s.raws.before.split(`
`);
          return i = t[t.length - 1], i = i.replace(/\S/g, ""), !1;
        }
      }), i;
    }
    rawSemicolon(l) {
      let i;
      return l.walk((s) => {
        if (s.nodes && s.nodes.length && s.last.type === "decl" && (i = s.raws.semicolon, typeof i < "u"))
          return !1;
      }), i;
    }
    rawValue(l, i) {
      let s = l[i], a = l.raws[i];
      return a && a.value === s ? a.raw : s;
    }
    root(l) {
      !(l.parent && l.parent.type === "document") && l.source && l.source.input.hasBOM && this.builder("\uFEFF", l, "start"), this.body(l), l.raws.after && this.builder(l.raws.after);
    }
    rule(l) {
      this.block(l, this.rawValue(l, "selector")), l.raws.ownSemicolon && this.builder(l.raws.ownSemicolon, l, "end");
    }
    stringify(l, i) {
      if (!this[l.type]) throw new Error("Unknown AST node type " + l.type + ". Maybe you need to change PostCSS stringifier.");
      this[l.type](l, i);
    }
  };
  r.exports = y, y.default = y;
})), yt = /* @__PURE__ */ j(((e, r) => {
  var o = bs(), c = /(<)(\/?style\b)/gi, f = /(<)(!--)/g;
  function m(y) {
    return y.includes("<") ? y.replace(c, "\\3c $2").replace(f, "\\3c $2") : y;
  }
  function p(y, S, l) {
    let i = [], s = 0, a = 0;
    for (let t = 0; t < y.length; t += 3) {
      let n = a, u = s + y[t].length;
      for (; s < u; ) S[s] === l[a] ? (s += 1, a += 1) : (s += 1, a += 4);
      i.push(l.slice(n, a));
    }
    return i;
  }
  var h = class extends o {
    escapeHTML(y) {
      let S = this.builder, l, i;
      if (this.builder = (a, t, n) => {
        l ? (i += a, l.push(a, t, n)) : a.includes("<") ? (i = a, l = [
          a,
          t,
          n
        ]) : S(a, t, n);
      }, y(), this.builder = S, !l) return;
      let s = m(i);
      if (s === i) for (let a = 0; a < l.length; a += 3) S(l[a], l[a + 1], l[a + 2]);
      else {
        let a = p(l, i, s);
        for (let t = 0; t < l.length; t += 3) S(a[t / 3], l[t + 1], l[t + 2]);
      }
    }
    root(y) {
      y.parent && y.parent.type === "document" ? (this.escapeHTML(() => this.body(y)), y.raws.after && this.builder(y.raws.after)) : this.escapeHTML(() => super.root(y));
    }
  };
  function g(y, S) {
    let l = new h(S);
    y.type === "root" || y.type === "document" ? l.stringify(y) : l.escapeHTML(() => l.stringify(y));
  }
  r.exports = g, g.default = g;
})), wt = /* @__PURE__ */ j(((e, r) => {
  r.exports.isClean = Symbol("isClean"), r.exports.my = Symbol("my");
})), vt = /* @__PURE__ */ j(((e, r) => {
  var o = Kt(), c = bs(), f = yt(), { isClean: m, my: p } = wt();
  function h(S, l) {
    let i = new S.constructor(), s = [[
      S,
      i,
      l
    ]];
    for (; s.length > 0; ) {
      let [a, t, n] = s.pop();
      for (let u in a) {
        if (!Object.prototype.hasOwnProperty.call(a, u) || u === "proxyCache") continue;
        let d = a[u], b = typeof d;
        if (u === "parent" && b === "object")
          n && (t[u] = n);
        else if (u === "source") t[u] = d;
        else if (Array.isArray(d)) {
          let v = [];
          t[u] = v;
          for (let E of d) {
            let O = new E.constructor();
            v.push(O), s.push([
              E,
              O,
              t
            ]);
          }
        } else {
          if (b === "object" && d !== null) {
            let v = new d.constructor();
            s.push([
              d,
              v,
              void 0
            ]), d = v;
          }
          t[u] = d;
        }
      }
    }
    return i;
  }
  function g(S, l) {
    if (l && typeof l.offset < "u") return l.offset;
    let i = 1, s = 1, a = 0;
    for (let t = 0; t < S.length; t++) {
      if (s === l.line && i === l.column) {
        a = t;
        break;
      }
      S[t] === `
` ? (i = 1, s += 1) : i += 1;
    }
    return a;
  }
  var y = class Ft {
    get proxyOf() {
      return this;
    }
    constructor(l = {}) {
      this.raws = {}, this[m] = !1, this[p] = !0;
      for (let i of Object.keys(l))
        if (i !== "__proto__")
          if (i === "nodes") {
            this.nodes = [];
            for (let s of l[i]) typeof s.clone == "function" && s.parent ? this.append(s.clone()) : this.append(s);
          } else this[i] = l[i];
    }
    addToError(l) {
      if (l.postcssNode = this, l.stack && this.source && /\n\s{4}at /.test(l.stack)) {
        let i = this.source;
        l.stack = l.stack.replace(/\n\s{4}at /, `$&${i.input.from}:${i.start.line}:${i.start.column}$&`);
      }
      return l;
    }
    after(l) {
      return this.parent.insertAfter(this, l), this;
    }
    assign(l = {}) {
      for (let i in l) this[i] = l[i];
      return this;
    }
    before(l) {
      return this.parent.insertBefore(this, l), this;
    }
    cleanRaws(l) {
      delete this.raws.before, delete this.raws.after, l || delete this.raws.between;
    }
    clone(l = {}) {
      let i = h(this);
      for (let s in l) i[s] = l[s];
      return i;
    }
    cloneAfter(l = {}) {
      let i = this.clone(l);
      return this.parent.insertAfter(this, i), i;
    }
    cloneBefore(l = {}) {
      let i = this.clone(l);
      return this.parent.insertBefore(this, i), i;
    }
    error(l, i = {}) {
      if (this.source) {
        let { end: s, start: a } = this.rangeBy(i);
        return this.source.input.error(l, {
          column: a.column,
          line: a.line
        }, {
          column: s.column,
          line: s.line
        }, i);
      }
      return new o(l);
    }
    getProxyProcessor() {
      return {
        get(l, i) {
          return i === "proxyOf" ? l : i === "root" ? () => l.root().toProxy() : l[i];
        },
        set(l, i, s) {
          return l[i] === s || (l[i] = s, (i === "prop" || i === "value" || i === "name" || i === "params" || i === "important" || /* c8 ignore next */
          i === "text") && l.markDirty()), !0;
        }
      };
    }
    /* c8 ignore next 3 */
    markClean() {
      this[m] = !0;
    }
    markDirty() {
      if (this[m]) {
        this[m] = !1;
        let l = this;
        for (; l = l.parent; ) l[m] = !1;
      }
    }
    next() {
      if (!this.parent) return;
      let l = this.parent.index(this);
      return this.parent.nodes[l + 1];
    }
    positionBy(l = {}) {
      let i = "document" in this.source.input ? this.source.input.document : this.source.input.css, s = {
        column: this.source.start.column,
        line: this.source.start.line,
        offset: g(i, this.source.start)
      };
      if (l.index) s = this.positionInside(l.index);
      else if (l.word) {
        let a = i.slice(g(i, this.source.start), this.rangeBy().end.offset).indexOf(l.word);
        a !== -1 && (s = this.positionInside(a));
      }
      return s;
    }
    positionInside(l) {
      let i = this.source.start.column, s = this.source.start.line, a = "document" in this.source.input ? this.source.input.document : this.source.input.css, t = g(a, this.source.start), n = t + l;
      for (let u = t; u < n; u++) a[u] === `
` ? (i = 1, s += 1) : i += 1;
      return {
        column: i,
        line: s,
        offset: n
      };
    }
    prev() {
      if (!this.parent) return;
      let l = this.parent.index(this);
      return this.parent.nodes[l - 1];
    }
    rangeBy(l = {}) {
      let i = "document" in this.source.input ? this.source.input.document : this.source.input.css, s = {
        column: this.source.start.column,
        line: this.source.start.line,
        offset: g(i, this.source.start)
      }, a = this.source.end ? {
        column: this.source.end.column + 1,
        line: this.source.end.line,
        offset: typeof this.source.end.offset == "number" ? this.source.end.offset : g(i, this.source.end) + 1
      } : {
        column: s.column + 1,
        line: s.line,
        offset: s.offset + 1
      };
      if (l.word) {
        let t = i.slice(g(i, this.source.start), a.offset).indexOf(l.word);
        t !== -1 && (s = this.positionInside(t), a = this.positionInside(t + l.word.length));
      } else
        l.start ? s = {
          column: l.start.column,
          line: l.start.line,
          offset: g(i, l.start)
        } : typeof l.index == "number" && (s = this.positionInside(l.index)), l.end ? a = {
          column: l.end.column,
          line: l.end.line,
          offset: g(i, l.end)
        } : typeof l.endIndex == "number" ? a = this.positionInside(l.endIndex) : typeof l.index == "number" && (a = this.positionInside(l.index + 1));
      return (a.line < s.line || a.line === s.line && a.column <= s.column) && (a = {
        column: s.column + 1,
        line: s.line,
        offset: s.offset + 1
      }), {
        end: a,
        start: s
      };
    }
    raw(l, i) {
      return new c().raw(this, l, i);
    }
    remove() {
      return this.parent && this.parent.removeChild(this), this.parent = void 0, this;
    }
    replaceWith(...l) {
      if (this.parent) {
        let i = this, s = !1;
        for (let a of l) a === this ? s = !0 : s ? (this.parent.insertAfter(i, a), i = a) : this.parent.insertBefore(i, a);
        s || this.remove();
      }
      return this;
    }
    root() {
      let l = this;
      for (; l.parent && l.parent.type !== "document"; ) l = l.parent;
      return l;
    }
    toJSON(l, i) {
      let s = i == null;
      i = i || /* @__PURE__ */ new Map();
      let a = [], t = [[
        this,
        a,
        0
      ]];
      for (let u = 0; u < t.length; u++) {
        let [d, b, v] = t[u], E = {};
        b[v] = E;
        for (let O in d) {
          if (!Object.prototype.hasOwnProperty.call(d, O) || O === "parent" || O === "proxyCache") continue;
          let x = d[O];
          if (Array.isArray(x)) {
            let w = [];
            E[O] = w;
            for (let C = 0; C < x.length; C++) {
              let M = x[C];
              typeof M == "object" && M.toJSON ? M.toJSON === Ft.prototype.toJSON ? t.push([
                M,
                w,
                C
              ]) : w[C] = M.toJSON(null, i) : w[C] = M;
            }
          } else if (typeof x == "object" && x.toJSON)
            x.toJSON === Ft.prototype.toJSON ? t.push([
              x,
              E,
              O
            ]) : E[O] = x.toJSON(null, i);
          else if (O === "source") {
            if (x == null) continue;
            let w = i.get(x.input);
            w == null && (w = i.size, i.set(x.input, w)), E[O] = {
              end: x.end,
              inputId: w,
              start: x.start
            };
          } else E[O] = x;
        }
      }
      let n = a[0];
      return s && (n.inputs = [...i.keys()].map((u) => u.toJSON())), n;
    }
    toProxy() {
      return this.proxyCache || (this.proxyCache = new Proxy(this, this.getProxyProcessor())), this.proxyCache;
    }
    toString(l = f) {
      l.stringify && (l = l.stringify);
      let i = "";
      return l(this, (s) => {
        i += s;
      }), i;
    }
    warn(l, i, s = {}) {
      let a = { node: this };
      for (let t in s) a[t] = s[t];
      return l.warn(i, a);
    }
  };
  r.exports = y, y.default = y;
})), bt = /* @__PURE__ */ j(((e, r) => {
  var o = vt(), c = class extends o {
    constructor(f) {
      super(f), this.type = "comment";
    }
  };
  r.exports = c, c.default = c;
})), St = /* @__PURE__ */ j(((e, r) => {
  var o = vt(), c = class extends o {
    get variable() {
      return this.prop.startsWith("--") || this.prop[0] === "$";
    }
    constructor(f) {
      f && typeof f.value < "u" && typeof f.value != "string" && (f = {
        ...f,
        value: String(f.value)
      }), super(f), this.type = "decl";
    }
  };
  r.exports = c, c.default = c;
})), Ee = /* @__PURE__ */ j(((e, r) => {
  var o = bt(), c = St(), f = vt(), { isClean: m, my: p } = wt(), h, g, y, S;
  function l(a) {
    let t = a.slice();
    for (; t.length > 0; ) {
      let n = t.pop();
      if (delete n.source, n.nodes) {
        n.nodes = n.nodes.slice();
        for (let u of n.nodes) t.push(u);
      }
    }
    return a.slice();
  }
  function i(a) {
    let t = [a];
    for (; t.length > 0; ) {
      let n = t.pop();
      if (n[m] = !1, n.proxyOf.nodes) for (let u of n.proxyOf.nodes) t.push(u);
    }
  }
  var s = class $t extends f {
    get first() {
      if (this.proxyOf.nodes)
        return this.proxyOf.nodes[0];
    }
    get last() {
      if (this.proxyOf.nodes)
        return this.proxyOf.nodes[this.proxyOf.nodes.length - 1];
    }
    append(...t) {
      for (let n of t) {
        let u = this.normalize(n, this.last);
        for (let d of u) this.proxyOf.nodes.push(d);
      }
      return this.markDirty(), this;
    }
    cleanRaws(t) {
      let n = [this];
      for (; n.length > 0; ) {
        let u = n.pop();
        if (u !== this && u.cleanRaws !== $t.prototype.cleanRaws) {
          u.cleanRaws(t);
          continue;
        }
        if (f.prototype.cleanRaws.call(u, t), u.nodes) for (let d of u.nodes) n.push(d);
      }
    }
    each(t) {
      if (!this.proxyOf.nodes) return;
      let n = this.getIterator(), u, d;
      for (; this.indexes[n] < this.proxyOf.nodes.length && (u = this.indexes[n], d = t(this.proxyOf.nodes[u], u), d !== !1); )
        this.indexes[n] += 1;
      return delete this.indexes[n], d;
    }
    every(t) {
      return this.nodes.every(t);
    }
    getIterator() {
      this.lastEach || (this.lastEach = 0), this.indexes || (this.indexes = {}), this.lastEach += 1;
      let t = this.lastEach;
      return this.indexes[t] = 0, t;
    }
    getProxyProcessor() {
      return {
        get(t, n) {
          return n === "proxyOf" ? t : t[n] ? n === "each" || typeof n == "string" && n.startsWith("walk") ? (...u) => t[n](...u.map((d) => typeof d == "function" ? (b, v) => d(b.toProxy(), v) : d)) : n === "every" || n === "some" ? (u) => t[n]((d, ...b) => u(d.toProxy(), ...b)) : n === "root" ? () => t.root().toProxy() : n === "nodes" ? t.nodes.map((u) => u.toProxy()) : n === "first" || n === "last" ? t[n].toProxy() : t[n] : t[n];
        },
        set(t, n, u) {
          return t[n] === u || (t[n] = u, (n === "name" || n === "params" || n === "selector") && t.markDirty()), !0;
        }
      };
    }
    index(t) {
      return typeof t == "number" ? t : (t.proxyOf && (t = t.proxyOf), this.proxyOf.nodes.indexOf(t));
    }
    insertAfter(t, n) {
      let u = this.index(t), d = this.normalize(n, this.proxyOf.nodes[u]).reverse();
      u = this.index(t);
      for (let v of d) this.proxyOf.nodes.splice(u + 1, 0, v);
      let b;
      for (let v in this.indexes)
        b = this.indexes[v], u < b && (this.indexes[v] = b + d.length);
      return this.markDirty(), this;
    }
    insertBefore(t, n) {
      let u = this.index(t), d = u === 0 ? "prepend" : !1, b = this.normalize(n, this.proxyOf.nodes[u], d).reverse();
      u = this.index(t);
      for (let E of b) this.proxyOf.nodes.splice(u, 0, E);
      let v;
      for (let E in this.indexes)
        v = this.indexes[E], u <= v && (this.indexes[E] = v + b.length);
      return this.markDirty(), this;
    }
    normalize(t, n) {
      if (typeof t == "string") t = l(g(t).nodes);
      else if (typeof t > "u") t = [];
      else if (Array.isArray(t)) {
        t = t.slice(0);
        for (let u of t) u.parent && u.parent.removeChild(u, "ignore");
      } else if (t.type === "root" && this.type !== "document") {
        t = t.nodes.slice(0);
        for (let u of t) u.parent && u.parent.removeChild(u, "ignore");
      } else if (t.type) t = [t];
      else if (t.prop) {
        if (typeof t.value > "u") throw new Error("Value field is missed in node creation");
        typeof t.value != "string" && (t.value = String(t.value)), t = [new c(t)];
      } else if (t.selector || t.selectors) t = [new S(t)];
      else if (t.name) t = [new h(t)];
      else if (t.text) t = [new o(t)];
      else throw new Error("Unknown node type in node creation");
      return t.map((u) => (u[p] || $t.rebuild(u), u = u.proxyOf, u.parent && u.parent.removeChild(u), u[m] && i(u), u.raws || (u.raws = {}), typeof u.raws.before > "u" && n && typeof n.raws.before < "u" && (u.raws.before = n.raws.before.replace(/\S/g, "")), u.parent = this.proxyOf, u));
    }
    prepend(...t) {
      t = t.reverse();
      for (let n of t) {
        let u = this.normalize(n, this.first, "prepend").reverse();
        for (let d of u) this.proxyOf.nodes.unshift(d);
        for (let d in this.indexes) this.indexes[d] = this.indexes[d] + u.length;
      }
      return this.markDirty(), this;
    }
    push(t) {
      return t.parent = this, this.proxyOf.nodes.push(t), this;
    }
    removeAll() {
      for (let t of this.proxyOf.nodes) t.parent = void 0;
      return this.proxyOf.nodes = [], this.markDirty(), this;
    }
    removeChild(t) {
      t = this.index(t), this.proxyOf.nodes[t].parent = void 0, this.proxyOf.nodes.splice(t, 1);
      let n;
      for (let u in this.indexes)
        n = this.indexes[u], n >= t && (this.indexes[u] = n - 1);
      return this.markDirty(), this;
    }
    replaceValues(t, n, u) {
      return u || (u = n, n = {}), this.walkDecls((d) => {
        n.props && !n.props.includes(d.prop) || n.fast && !d.value.includes(n.fast) || (d.value = d.value.replace(t, u));
      }), this.markDirty(), this;
    }
    some(t) {
      return this.nodes.some(t);
    }
    walk(t) {
      if (!this.proxyOf.nodes) return;
      let n = [{
        iterator: this.getIterator(),
        node: this.proxyOf
      }];
      for (; n.length > 0; ) {
        let { iterator: u, node: d } = n[n.length - 1], b = d.indexes[u];
        if (b >= d.proxyOf.nodes.length) {
          delete d.indexes[u], n.pop();
          let O = n[n.length - 1];
          O && (O.node.indexes[O.iterator] += 1);
          continue;
        }
        let v = d.proxyOf.nodes[b], E;
        try {
          E = t(v, b);
        } catch (O) {
          throw v.addToError(O);
        }
        if (E === !1) {
          for (let O of n) delete O.node.indexes[O.iterator];
          return !1;
        }
        v.walk && v.proxyOf.nodes ? n.push({
          iterator: v.getIterator(),
          node: v
        }) : d.indexes[u] += 1;
      }
    }
    walkAtRules(t, n) {
      return n ? t instanceof RegExp ? this.walk((u, d) => {
        if (u.type === "atrule" && t.test(u.name)) return n(u, d);
      }) : this.walk((u, d) => {
        if (u.type === "atrule" && u.name === t) return n(u, d);
      }) : (n = t, this.walk((u, d) => {
        if (u.type === "atrule") return n(u, d);
      }));
    }
    walkComments(t) {
      return this.walk((n, u) => {
        if (n.type === "comment") return t(n, u);
      });
    }
    walkDecls(t, n) {
      return n ? t instanceof RegExp ? this.walk((u, d) => {
        if (u.type === "decl" && t.test(u.prop)) return n(u, d);
      }) : this.walk((u, d) => {
        if (u.type === "decl" && u.prop === t) return n(u, d);
      }) : (n = t, this.walk((u, d) => {
        if (u.type === "decl") return n(u, d);
      }));
    }
    walkRules(t, n) {
      return n ? t instanceof RegExp ? this.walk((u, d) => {
        if (u.type === "rule" && t.test(u.selector)) return n(u, d);
      }) : this.walk((u, d) => {
        if (u.type === "rule" && u.selector === t) return n(u, d);
      }) : (n = t, this.walk((u, d) => {
        if (u.type === "rule") return n(u, d);
      }));
    }
  };
  s.registerParse = (a) => {
    g = a;
  }, s.registerRule = (a) => {
    S = a;
  }, s.registerAtRule = (a) => {
    h = a;
  }, s.registerRoot = (a) => {
    y = a;
  }, r.exports = s, s.default = s, s.rebuild = (a) => {
    let t = [a];
    for (; t.length > 0; ) {
      let n = t.pop();
      if (n.type === "atrule" ? Object.setPrototypeOf(n, h.prototype) : n.type === "rule" ? Object.setPrototypeOf(n, S.prototype) : n.type === "decl" ? Object.setPrototypeOf(n, c.prototype) : n.type === "comment" ? Object.setPrototypeOf(n, o.prototype) : n.type === "root" && Object.setPrototypeOf(n, y.prototype), n[p] = !0, n.nodes) for (let u of n.nodes) t.push(u);
    }
  };
})), Qt = /* @__PURE__ */ j(((e, r) => {
  var o = Ee(), c = class extends o {
    constructor(f) {
      super(f), this.type = "atrule";
    }
    append(...f) {
      return this.proxyOf.nodes || (this.nodes = []), super.append(...f);
    }
    prepend(...f) {
      return this.proxyOf.nodes || (this.nodes = []), super.prepend(...f);
    }
  };
  r.exports = c, c.default = c, o.registerAtRule(c);
})), Zt = /* @__PURE__ */ j(((e, r) => {
  var o = Ee(), c, f, m = class extends o {
    constructor(p) {
      super({
        type: "document",
        ...p
      }), this.nodes || (this.nodes = []);
    }
    toResult(p = {}) {
      return new c(new f(), this, p).stringify();
    }
  };
  m.registerLazyResult = (p) => {
    c = p;
  }, m.registerProcessor = (p) => {
    f = p;
  }, r.exports = m, m.default = m;
})), ho = /* @__PURE__ */ j(((e, r) => {
  var o = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict", c = (m, p = 21) => (h = p) => {
    let g = "", y = h | 0;
    for (; y-- > 0; ) g += m[Math.random() * m.length | 0];
    return g;
  }, f = (m = 21) => {
    let p = "", h = m | 0;
    for (; h-- > 0; ) p += o[Math.random() * 64 | 0];
    return p;
  };
  r.exports = {
    nanoid: f,
    customAlphabet: c
  };
})), xs = /* @__PURE__ */ j(((e, r) => {
  var { existsSync: o, readFileSync: c, realpathSync: f } = ge(), { dirname: m, isAbsolute: p, join: h, relative: g, sep: y } = ge(), { SourceMapConsumer: S, SourceMapGenerator: l } = ge();
  function i(t) {
    try {
      return f(t);
    } catch {
      return t;
    }
  }
  function s(t) {
    return Buffer ? Buffer.from(t, "base64").toString() : window.atob(t);
  }
  var a = class {
    constructor(t, n) {
      if (n.map === !1) return;
      n.unsafeMap && (this.unsafeMap = !0), this.loadAnnotation(t), this.inline = this.startWith(this.annotation, "data:");
      let u = n.map ? n.map.prev : void 0, d = this.loadMap(n.from, u);
      !this.mapFile && n.from && (this.mapFile = n.from), this.mapFile && (this.root = m(this.mapFile)), d && (this.text = d);
    }
    consumer() {
      return this.consumerCache || (this.consumerCache = new S(this.json || this.text)), this.consumerCache;
    }
    decodeInline(t) {
      let n = /^data:application\/json;charset=utf-?8;base64,/, u = /^data:application\/json;base64,/, d = t.match(/^data:application\/json;charset=utf-?8,/) || t.match(/^data:application\/json,/);
      if (d) return decodeURIComponent(t.substr(d[0].length));
      let b = t.match(n) || t.match(u);
      if (b) return s(t.substr(b[0].length));
      let v = t.slice(22);
      throw v = v.slice(0, v.indexOf(",")), new Error("Unsupported source map encoding " + v);
    }
    getAnnotationURL(t) {
      return t.replace(/^\/\*\s*# sourceMappingURL=/, "").trim();
    }
    isMap(t) {
      return typeof t != "object" ? !1 : typeof t.mappings == "string" || typeof t._mappings == "string" || Array.isArray(t.sections);
    }
    loadAnnotation(t) {
      let n = t.match(/\/\*\s*# sourceMappingURL=/g);
      if (!n) return;
      let u = t.lastIndexOf(n.pop()), d = t.indexOf("*/", u);
      u > -1 && d > -1 && (this.annotation = this.getAnnotationURL(t.substring(u, d)));
    }
    loadFile(t, n, u) {
      if (!u && !this.unsafeMap) {
        if (!/\.map$/i.test(t) || !n) return;
        let d = g(i(m(n)), i(t));
        if (d === ".." || d.startsWith(".." + y) || p(d)) return;
      }
      if (this.root = m(t), o(t))
        return this.mapFile = t, c(t, "utf-8").toString().trim();
    }
    loadMap(t, n) {
      if (n === !1) return !1;
      if (n) {
        if (typeof n == "string") return n;
        if (typeof n == "function") {
          let u = n(t);
          if (u) {
            let d = this.loadFile(u, t, !0);
            if (!d) throw new Error("Unable to load previous source map: " + u.toString());
            return d;
          }
        } else {
          if (n instanceof S) return l.fromSourceMap(n).toString();
          if (n instanceof l) return n.toString();
          if (this.isMap(n)) return JSON.stringify(n);
          throw new Error("Unsupported previous source map format: " + n.toString());
        }
      } else {
        if (this.inline) return this.decodeInline(this.annotation);
        if (this.annotation) {
          let u = this.annotation;
          t && (u = h(m(t), u));
          let d = this.loadFile(u, t, !1);
          if (d) try {
            this.json = JSON.parse(d.replace(/^\)]}'[^\n]*\n/, ""));
          } catch {
            return;
          }
          return d;
        }
      }
    }
    startWith(t, n) {
      return t ? t.substr(0, n.length) === n : !1;
    }
    withContent() {
      return !!(this.consumer().sourcesContent && this.consumer().sourcesContent.length > 0);
    }
  };
  r.exports = a, a.default = a;
})), xt = /* @__PURE__ */ j(((e, r) => {
  var { nanoid: o } = ho(), { isAbsolute: c, resolve: f } = ge(), { SourceMapConsumer: m, SourceMapGenerator: p } = ge(), { fileURLToPath: h, pathToFileURL: g } = ge(), y = Kt(), S = xs(), l = ge(), i = Symbol("lineToIndexCache"), s = !!(m && p), a = !!(f && c);
  function t(u) {
    if (u[i]) return u[i];
    let d = u.css.split(`
`), b = new Array(d.length), v = 0;
    for (let E = 0, O = d.length; E < O; E++)
      b[E] = v, v += d[E].length + 1;
    return u[i] = b, b;
  }
  var n = class {
    get from() {
      return this.file || this.id;
    }
    constructor(u, d = {}) {
      if (u === null || typeof u > "u" || typeof u == "object" && !u.toString) throw new Error(`PostCSS received ${u} instead of CSS string`);
      if (this.css = u.toString(), this.css[0] === "\uFEFF" || this.css[0] === "￾" ? (this.hasBOM = !0, this.css = this.css.slice(1)) : this.hasBOM = !1, this.document = this.css, d.document && (this.document = d.document.toString()), d.from && (!a || /^\w+:\/\//.test(d.from) || c(d.from) ? this.file = d.from : this.file = f(d.from)), a && s) {
        let b = new S(this.css, d);
        if (b.text) {
          this.map = b;
          let v = b.consumer().file;
          !this.file && v && (this.file = this.mapResolve(v));
        }
      }
      this.file || (this.id = "<input css " + o(6) + ">"), this.map && (this.map.file = this.from);
    }
    error(u, d, b, v = {}) {
      let E, O, x, w, C;
      if (d && typeof d == "object") {
        let A = d, R = b;
        if (typeof A.offset == "number") {
          w = A.offset;
          let N = this.fromOffset(w);
          d = N.line, b = N.col;
        } else
          d = A.line, b = A.column, w = this.fromLineAndColumn(d, b);
        if (typeof R.offset == "number") {
          x = R.offset;
          let N = this.fromOffset(x);
          O = N.line, E = N.col;
        } else
          O = R.line, E = R.column, x = this.fromLineAndColumn(R.line, R.column);
      } else if (b)
        w = this.fromLineAndColumn(d, b);
      else {
        w = d;
        let A = this.fromOffset(w);
        d = A.line, b = A.col;
      }
      let M = this.origin(d, b, O, E);
      return M ? C = new y(u, M.endLine === void 0 ? M.line : {
        column: M.column,
        line: M.line
      }, M.endLine === void 0 ? M.column : {
        column: M.endColumn,
        line: M.endLine
      }, M.source, M.file, v.plugin) : C = new y(u, O === void 0 ? d : {
        column: b,
        line: d
      }, O === void 0 ? b : {
        column: E,
        line: O
      }, this.css, this.file, v.plugin), C.input = {
        column: b,
        endColumn: E,
        endLine: O,
        endOffset: x,
        line: d,
        offset: w,
        source: this.css
      }, this.file && (g && (C.input.url = g(this.file).toString()), C.input.file = this.file), C;
    }
    fromLineAndColumn(u, d) {
      return t(this)[u - 1] + d - 1;
    }
    fromOffset(u) {
      let d = t(this), b = d[d.length - 1], v = 0;
      if (u >= b) v = d.length - 1;
      else {
        let E = d.length - 2, O;
        for (; v < E; )
          if (O = v + (E - v >> 1), u < d[O]) E = O - 1;
          else if (u >= d[O + 1]) v = O + 1;
          else {
            v = O;
            break;
          }
      }
      return {
        col: u - d[v] + 1,
        line: v + 1
      };
    }
    mapResolve(u) {
      return /^\w+:\/\//.test(u) ? u : f(this.map.consumer().sourceRoot || this.map.root || ".", u);
    }
    origin(u, d, b, v) {
      if (!this.map) return !1;
      let E = this.map.consumer(), O = E.originalPositionFor({
        column: d - 1,
        line: u
      });
      if (!O.source) return !1;
      let x;
      if (typeof b == "number") {
        let A = E.originalPositionFor({
          column: v - 1,
          line: b
        });
        A.source && (x = A);
      }
      let w;
      c(O.source) ? w = g(O.source) : w = new URL(O.source, g(this.map.mapFile || f(".") + "/"));
      let C = {
        column: O.column + 1,
        endColumn: x && x.column + 1,
        endLine: x && x.line,
        line: O.line,
        url: w.toString()
      };
      if (w.protocol === "file:")
        if (h) C.file = h(w);
        else
          throw new Error("file: protocol is not available in this PostCSS build");
      let M = E.sourceContentFor(O.source);
      return M && (C.source = M), C;
    }
    toJSON() {
      let u = {};
      for (let d of [
        "hasBOM",
        "css",
        "file",
        "id"
      ]) this[d] != null && (u[d] = this[d]);
      return this.map && (u.map = { ...this.map }, u.map.consumerCache && (u.map.consumerCache = void 0)), u;
    }
  };
  r.exports = n, n.default = n, l && l.registerInput && l.registerInput(n);
})), Je = /* @__PURE__ */ j(((e, r) => {
  var o = Ee(), c, f, m = class extends o {
    constructor(p) {
      super(p), this.type = "root", this.nodes || (this.nodes = []);
    }
    normalize(p, h, g) {
      let y = /* @__PURE__ */ new Set();
      for (let l of Array.isArray(p) ? p : [p]) l && typeof l == "object" && !l.parent && l.raws && typeof l.raws.before < "u" && y.add(l.raws);
      let S = super.normalize(p);
      if (h) {
        if (g === "prepend")
          this.nodes.length > 1 ? h.raws.before = this.nodes[1].raws.before : delete h.raws.before;
        else if (this.first !== h)
          for (let l of S) y.has(l.raws) || (l.raws.before = h.raws.before);
      }
      return S;
    }
    removeChild(p, h) {
      let g = this.index(p);
      return !h && g === 0 && this.nodes.length > 1 && (this.nodes[1].raws.before = this.nodes[g].raws.before), super.removeChild(p);
    }
    toResult(p = {}) {
      return new c(new f(), this, p).stringify();
    }
  };
  m.registerLazyResult = (p) => {
    c = p;
  }, m.registerProcessor = (p) => {
    f = p;
  }, r.exports = m, m.default = m, o.registerRoot(m);
})), Cs = /* @__PURE__ */ j(((e, r) => {
  var o = {
    comma(c) {
      return o.split(c, [","], !0);
    },
    space(c) {
      return o.split(c, [
        " ",
        `
`,
        "	"
      ]);
    },
    split(c, f, m) {
      if (typeof c != "string") return [];
      let p = [], h = "", g = !1, y = 0, S = !1, l = "", i = !1, s = !1;
      for (let t = 0; t < c.length; t++) {
        let n = c[t];
        if (s) {
          h += n, n === "*" && c[t + 1] === "/" && (h += "/", t += 1, s = !1);
          continue;
        }
        if (i) i = !1;
        else if (n === "\\") i = !0;
        else if (S)
          n === l && (S = !1);
        else if (n === '"' || n === "'")
          S = !0, l = n;
        else if (n === "/" && c[t + 1] === "*") {
          h += "/*", t += 1, s = !0;
          continue;
        } else n === "(" ? y += 1 : n === ")" ? y > 0 && (y -= 1) : y === 0 && f.includes(n) && (g = !0);
        if (g) {
          let u = h.trim();
          (m || u !== "") && p.push(u), h = "", g = !1;
        } else h += n;
      }
      let a = h.trim();
      return (m || a !== "") && p.push(a), p;
    }
  };
  r.exports = o, o.default = o;
})), er = /* @__PURE__ */ j(((e, r) => {
  var o = Ee(), c = Cs(), f = class extends o {
    get selectors() {
      return c.comma(this.selector);
    }
    set selectors(m) {
      let p = this.selector ? this.selector.match(/,\s*/) : null, h = p ? p[0] : "," + this.raw("between", "beforeOpen");
      this.selector = m.join(h);
    }
    constructor(m) {
      super(m), this.type = "rule", this.nodes || (this.nodes = []);
    }
  };
  r.exports = f, f.default = f, o.registerRule(f);
})), po = /* @__PURE__ */ j(((e, r) => {
  var o = Qt(), c = bt(), f = St(), m = xt(), p = xs(), h = Je(), g = er();
  function y(i, s) {
    return i.inputs ? i.inputs.map((a) => {
      let t = {
        ...a,
        __proto__: m.prototype
      };
      return t.map && (t.map = {
        ...t.map,
        __proto__: p.prototype
      }), t;
    }) : s;
  }
  function S(i, s, a) {
    let t = { ...i };
    if (delete t.inputs, delete t.nodes, t.source) {
      let { inputId: u, ...d } = t.source;
      t.source = d, u != null && (t.source.input = s[u]);
    }
    let n;
    if (t.type === "root") n = new h(t);
    else if (t.type === "decl") n = new f(t);
    else if (t.type === "rule") n = new g(t);
    else if (t.type === "comment") n = new c(t);
    else if (t.type === "atrule") n = new o(t);
    else throw new Error("Unknown node type: " + i.type);
    if (a) {
      n.nodes = a;
      for (let u of a) u.parent = n;
    }
    return n;
  }
  function l(i, s) {
    if (Array.isArray(i)) return i.map((n) => l(n));
    let a, t = [{
      childIndex: 0,
      children: [],
      inputs: y(i, s),
      json: i
    }];
    for (; t.length > 0; ) {
      let n = t[t.length - 1], u = n.json.nodes;
      if (u && n.childIndex < u.length) {
        let b = u[n.childIndex];
        n.childIndex += 1, t.push({
          childIndex: 0,
          children: [],
          inputs: y(b, n.inputs),
          json: b
        });
        continue;
      }
      t.pop();
      let d = S(n.json, n.inputs, u ? n.children : void 0);
      t.length > 0 ? t[t.length - 1].children.push(d) : a = d;
    }
    return a;
  }
  r.exports = l, l.default = l;
})), Os = /* @__PURE__ */ j(((e, r) => {
  var { dirname: o, relative: c, resolve: f, sep: m } = ge(), { SourceMapConsumer: p, SourceMapGenerator: h } = ge(), { pathToFileURL: g } = ge(), y = xt(), S = !!(p && h), l = !!(o && f && c && m), i = class {
    constructor(s, a, t, n) {
      this.stringify = s, this.mapOpts = t.map || {}, this.root = a, this.opts = t, this.css = n, this.originalCSS = n, this.usesFileUrls = !this.mapOpts.from && this.mapOpts.absolute, this.memoizedFileURLs = /* @__PURE__ */ new Map(), this.memoizedPaths = /* @__PURE__ */ new Map(), this.memoizedURLs = /* @__PURE__ */ new Map();
    }
    addAnnotation() {
      let s;
      this.isInline() ? s = "data:application/json;base64," + this.toBase64(this.map.toString()) : typeof this.mapOpts.annotation == "string" ? s = this.mapOpts.annotation : typeof this.mapOpts.annotation == "function" ? s = this.mapOpts.annotation(this.opts.to, this.root) : s = this.outputFile() + ".map";
      let a = `
`;
      this.css.includes(`\r
`) && (a = `\r
`), this.css += a + "/*# sourceMappingURL=" + s + " */";
    }
    applyPrevMaps() {
      for (let s of this.previous()) {
        let a = this.toUrl(this.path(s.file)), t = s.root || o(s.file), n;
        this.mapOpts.sourcesContent === !1 ? (n = new p(s.text), n.sourcesContent && (n.sourcesContent = null)) : n = s.consumer(), this.map.applySourceMap(n, a, this.toUrl(this.path(t)));
      }
    }
    clearAnnotation() {
      if (this.mapOpts.annotation !== !1) {
        if (this.root) {
          let s;
          for (let a = this.root.nodes.length - 1; a >= 0; a--)
            s = this.root.nodes[a], s.type === "comment" && s.text.startsWith("# sourceMappingURL=") && this.root.removeChild(a);
        } else if (this.css) {
          let s = "/*# sourceMappingURL=", a = "", t = 0, n;
          for (; (n = this.css.indexOf(s, t)) !== -1; ) {
            let u = this.css.indexOf("*/", n + 21);
            if (u === -1) break;
            for (; n > t && this.css[n - 1] === `
`; ) n--;
            a += this.css.slice(t, n), t = u + 2;
          }
          t > 0 && (this.css = a + this.css.slice(t));
        }
      }
    }
    generate() {
      if (this.clearAnnotation(), l && S && this.isMap()) return this.generateMap();
      {
        let s = "";
        return this.stringify(this.root, (a) => {
          s += a;
        }), [s];
      }
    }
    generateMap() {
      if (this.root) this.generateString();
      else if (this.previous().length === 1) {
        let s = this.previous()[0].consumer();
        s.file = this.outputFile(), this.map = h.fromSourceMap(s, { ignoreInvalidMapping: !0 });
      } else
        this.map = new h({
          file: this.outputFile(),
          ignoreInvalidMapping: !0
        }), this.map.addMapping({
          generated: {
            column: 0,
            line: 1
          },
          original: {
            column: 0,
            line: 1
          },
          source: this.opts.from ? this.toUrl(this.path(this.opts.from)) : "<no source>"
        });
      return this.isSourcesContent() && this.setSourcesContent(), this.root && this.previous().length > 0 && this.applyPrevMaps(), this.isAnnotation() && this.addAnnotation(), this.isInline() ? [this.css] : [this.css, this.map];
    }
    generateString() {
      this.css = "", this.map = new h({
        file: this.outputFile(),
        ignoreInvalidMapping: !0
      });
      let s = 1, a = 1, t = "<no source>", n = {
        generated: {
          column: 0,
          line: 0
        },
        original: {
          column: 0,
          line: 0
        },
        source: ""
      }, u, d;
      this.stringify(this.root, (b, v, E) => {
        if (this.css += b, v && E !== "end" && (n.generated.line = s, n.generated.column = a - 1, v.source && v.source.start ? (n.source = this.sourcePath(v), n.original.line = v.source.start.line, n.original.column = v.source.start.column - 1, this.map.addMapping(n)) : (n.source = t, n.original.line = 1, n.original.column = 0, this.map.addMapping(n))), d = b.match(/\n/g), d ? (s += d.length, u = b.lastIndexOf(`
`), a = b.length - u) : a += b.length, v && E !== "start") {
          let O = v.parent || { raws: {} };
          (!(v.type === "decl" || v.type === "atrule" && !v.nodes) || v !== O.last || O.raws.semicolon) && (v.source && v.source.end ? (n.source = this.sourcePath(v), n.original.line = v.source.end.line, n.original.column = v.source.end.column - 1, n.generated.line = s, n.generated.column = a - 2, this.map.addMapping(n)) : (n.source = t, n.original.line = 1, n.original.column = 0, n.generated.line = s, n.generated.column = a - 1, this.map.addMapping(n)));
        }
      });
    }
    isAnnotation() {
      return this.isInline() ? !0 : typeof this.mapOpts.annotation < "u" ? this.mapOpts.annotation : this.previous().length ? this.previous().some((s) => s.annotation) : !0;
    }
    isInline() {
      if (typeof this.mapOpts.inline < "u") return this.mapOpts.inline;
      let s = this.mapOpts.annotation;
      return typeof s < "u" && s !== !0 ? !1 : this.previous().length ? this.previous().some((a) => a.inline) : !0;
    }
    isMap() {
      return typeof this.opts.map < "u" ? !!this.opts.map : this.previous().length > 0;
    }
    isSourcesContent() {
      return typeof this.mapOpts.sourcesContent < "u" ? this.mapOpts.sourcesContent : this.previous().length ? this.previous().some((s) => s.withContent()) : !0;
    }
    outputFile() {
      return this.opts.to ? this.path(this.opts.to) : this.opts.from ? this.path(this.opts.from) : "to.css";
    }
    path(s) {
      if (this.mapOpts.absolute || s.charCodeAt(0) === 60 || /^\w+:\/\//.test(s)) return s;
      let a = this.memoizedPaths.get(s);
      if (a) return a;
      let t = this.opts.to ? o(this.opts.to) : ".";
      typeof this.mapOpts.annotation == "string" && (t = o(f(t, this.mapOpts.annotation)));
      let n = c(t, s);
      return this.memoizedPaths.set(s, n), n;
    }
    previous() {
      if (!this.previousMaps)
        if (this.previousMaps = [], this.root) this.root.walk((s) => {
          if (s.source && s.source.input.map) {
            let a = s.source.input.map;
            this.previousMaps.includes(a) || this.previousMaps.push(a);
          }
        });
        else {
          let s = new y(this.originalCSS, this.opts);
          s.map && this.previousMaps.push(s.map);
        }
      return this.previousMaps;
    }
    setSourcesContent() {
      let s = {};
      if (this.root) this.root.walk((a) => {
        if (a.source) {
          let t = a.source.input.from;
          if (t && !s[t]) {
            s[t] = !0;
            let n = this.usesFileUrls ? this.toFileUrl(t) : this.toUrl(this.path(t));
            this.map.setSourceContent(n, a.source.input.css);
          }
        }
      });
      else if (this.css) {
        let a = this.opts.from ? this.toUrl(this.path(this.opts.from)) : "<no source>";
        this.map.setSourceContent(a, this.css);
      }
    }
    sourcePath(s) {
      return this.mapOpts.from ? this.toUrl(this.mapOpts.from) : this.usesFileUrls ? this.toFileUrl(s.source.input.from) : this.toUrl(this.path(s.source.input.from));
    }
    toBase64(s) {
      return Buffer ? Buffer.from(s).toString("base64") : window.btoa(unescape(encodeURIComponent(s)));
    }
    toFileUrl(s) {
      let a = this.memoizedFileURLs.get(s);
      if (a) return a;
      if (g) {
        let t = g(s).toString();
        return this.memoizedFileURLs.set(s, t), t;
      } else throw new Error("`map.absolute` option is not available in this PostCSS build");
    }
    toUrl(s) {
      let a = this.memoizedURLs.get(s);
      if (a) return a;
      m === "\\" && (s = s.replace(/\\/g, "/"));
      let t = encodeURI(s).replace(/[#?]/g, encodeURIComponent);
      return this.memoizedURLs.set(s, t), t;
    }
  };
  r.exports = i;
})), mo = /* @__PURE__ */ j(((e, r) => {
  var o = 39, c = 34, f = 92, m = 47, p = 10, h = 32, g = 12, y = 9, S = 13, l = 91, i = 93, s = 40, a = 41, t = 123, n = 125, u = 59, d = 42, b = 58, v = 64, E = /[\t\n\f\r "#'()/;[\\\]{}]/g, O = /[\t\n\f\r !"#'():;@[\\\]{}]|\/(?=\*)/g, x = /.[\r\n"'(/\\]/, w = /[\da-f]/i;
  r.exports = function(M, A = {}) {
    let R = M.css.valueOf(), N = A.ignoreErrors, L, le, H, I, ue, U, Y, ee, K, ye, we = R.length, _ = 0, ve = [], te = [], ie = -1;
    function Me() {
      return _;
    }
    function ae(q) {
      throw M.error("Unclosed " + q, _);
    }
    function W() {
      return te.length === 0 && _ >= we;
    }
    function ne(q) {
      if (te.length) return te.pop();
      if (_ >= we) return;
      let Q = q ? q.ignoreUnclosed : !1;
      switch (L = R.charCodeAt(_), L) {
        case p:
        case h:
        case y:
        case S:
        case g:
          I = _;
          do
            I += 1, L = R.charCodeAt(I);
          while (L === h || L === p || L === y || L === S || L === g);
          U = ["space", R.slice(_, I)], _ = I - 1;
          break;
        case l:
        case i:
        case t:
        case n:
        case b:
        case u:
        case a: {
          let P = String.fromCharCode(L);
          U = [
            P,
            P,
            _
          ];
          break;
        }
        case s:
          if (ye = ve.length ? ve.pop()[1] : "", K = R.charCodeAt(_ + 1), ye === "url" && K !== o && K !== c && K !== h && K !== p && K !== y && K !== g && K !== S) {
            I = _;
            do {
              if (Y = !1, I = R.indexOf(")", I + 1), I === -1)
                if (N || Q) {
                  I = _;
                  break;
                } else ae("bracket");
              for (ee = I; R.charCodeAt(ee - 1) === f; )
                ee -= 1, Y = !Y;
            } while (Y);
            U = [
              "brackets",
              R.slice(_, I + 1),
              _,
              I
            ], _ = I;
          } else _ <= ie ? U = [
            "(",
            "(",
            _
          ] : (I = R.indexOf(")", _ + 1), le = R.slice(_, I + 1), I === -1 || x.test(le) ? (ie = I === -1 ? we : I, U = [
            "(",
            "(",
            _
          ]) : (U = [
            "brackets",
            le,
            _,
            I
          ], _ = I));
          break;
        case o:
        case c:
          ue = L === o ? "'" : '"', I = _;
          do {
            if (Y = !1, I = R.indexOf(ue, I + 1), I === -1)
              if (N || Q) {
                I = _ + 1;
                break;
              } else ae("string");
            for (ee = I; R.charCodeAt(ee - 1) === f; )
              ee -= 1, Y = !Y;
          } while (Y);
          U = [
            "string",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I;
          break;
        case v:
          E.lastIndex = _ + 1, E.test(R), E.lastIndex === 0 ? I = R.length - 1 : I = E.lastIndex - 2, U = [
            "at-word",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I;
          break;
        case f:
          for (I = _, H = !0; R.charCodeAt(I + 1) === f; )
            I += 1, H = !H;
          if (L = R.charCodeAt(I + 1), H && L !== m && L !== h && L !== p && L !== y && L !== S && L !== g && (I += 1, w.test(R.charAt(I)))) {
            for (; w.test(R.charAt(I + 1)); ) I += 1;
            R.charCodeAt(I + 1) === h && (I += 1);
          }
          U = [
            "word",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I;
          break;
        default:
          L === m && R.charCodeAt(_ + 1) === d ? (I = R.indexOf("*/", _ + 2) + 1, I === 0 && (N || Q ? I = R.length : ae("comment")), U = [
            "comment",
            R.slice(_, I + 1),
            _,
            I
          ], _ = I) : (O.lastIndex = _ + 1, O.test(R), O.lastIndex === 0 ? I = R.length - 1 : I = O.lastIndex - 2, U = [
            "word",
            R.slice(_, I + 1),
            _,
            I
          ], ve.push(U), _ = I);
      }
      return _++, U;
    }
    function D(q) {
      te.push(q);
    }
    return {
      back: D,
      endOfFile: W,
      nextToken: ne,
      position: Me
    };
  };
})), go = /* @__PURE__ */ j(((e, r) => {
  var o = Qt(), c = bt(), f = St(), m = Je(), p = er(), h = mo(), g = {
    empty: !0,
    space: !0
  };
  function y(i) {
    for (let s = i.length - 1; s >= 0; s--) {
      let a = i[s], t = a[3] || a[2];
      if (t) return t;
    }
  }
  function S(i, s, a) {
    let t = "";
    for (let n = s; n < a; n++) t += i[n][1];
    return t;
  }
  var l = class {
    constructor(i) {
      this.input = i, this.root = new m(), this.current = this.root, this.spaces = "", this.semicolon = !1, this.createTokenizer(), this.root.source = {
        input: i,
        start: {
          column: 1,
          line: 1,
          offset: 0
        }
      };
    }
    atrule(i) {
      let s = new o();
      s.name = i[1].slice(1), s.name === "" && this.unnamedAtrule(s, i), this.init(s, i[2]);
      let a, t, n, u = !1, d = !1, b = [], v = [];
      for (; !this.tokenizer.endOfFile(); ) {
        if (i = this.tokenizer.nextToken(), a = i[0], a === "(" || a === "[" ? v.push(a === "(" ? ")" : "]") : a === "{" && v.length > 0 ? v.push("}") : a === v[v.length - 1] && v.pop(), v.length === 0)
          if (a === ";") {
            s.source.end = this.getPosition(i[2]), s.source.end.offset++, this.semicolon = !0;
            break;
          } else if (a === "{") {
            d = !0;
            break;
          } else if (a === "}") {
            if (b.length > 0) {
              for (n = b.length - 1, t = b[n]; t && t[0] === "space"; ) t = b[--n];
              t && (s.source.end = this.getPosition(t[3] || t[2]), s.source.end.offset++);
            }
            this.end(i);
            break;
          } else b.push(i);
        else b.push(i);
        if (this.tokenizer.endOfFile()) {
          u = !0;
          break;
        }
      }
      s.raws.between = this.spacesAndCommentsFromEnd(b), b.length ? (s.raws.afterName = this.spacesAndCommentsFromStart(b), this.raw(s, "params", b), u && (i = b[b.length - 1], s.source.end = this.getPosition(i[3] || i[2]), s.source.end.offset++, this.spaces = s.raws.between, s.raws.between = "")) : (s.raws.afterName = "", s.params = ""), d && (s.nodes = [], this.current = s);
    }
    checkMissedSemicolon(i) {
      let s = this.colon(i);
      if (s === !1) return;
      let a = 0, t;
      for (let n = s - 1; n >= 0 && (t = i[n], !(t[0] !== "space" && (a += 1, a === 2))); n--)
        ;
      throw this.input.error("Missed semicolon", t[0] === "word" ? t[3] + 1 : t[2]);
    }
    colon(i) {
      let s = 0, a, t, n;
      for (let [u, d] of i.entries()) {
        if (t = d, n = t[0], n === "(" && (s += 1), n === ")" && (s -= 1), s === 0 && n === ":")
          if (!a) this.doubleColon(t);
          else {
            if (a[0] === "word" && a[1] === "progid") continue;
            return u;
          }
        a = t;
      }
      return !1;
    }
    comment(i) {
      let s = new c();
      this.init(s, i[2]), s.source.end = this.getPosition(i[3] || i[2]), s.source.end.offset++;
      let a = i[1].slice(2, -2);
      if (!a.trim())
        s.text = "", s.raws.left = a, s.raws.right = "";
      else {
        let t = a.match(/^(\s*)([^]*\S)(\s*)$/);
        s.text = t[2], s.raws.left = t[1], s.raws.right = t[3];
      }
    }
    createTokenizer() {
      this.tokenizer = h(this.input);
    }
    decl(i, s) {
      let a = new f();
      this.init(a, i[0][2]);
      let t = i[i.length - 1];
      t[0] === ";" && (this.semicolon = !0, i.pop()), a.source.end = this.getPosition(t[3] || t[2] || y(i)), a.source.end.offset++;
      let n = 0;
      for (; i[n][0] !== "word"; )
        n === i.length - 1 && this.unknownWord([i[n]]), n++;
      a.raws.before += S(i, 0, n), a.source.start = this.getPosition(i[n][2]);
      let u = n;
      for (; n < i.length; ) {
        let O = i[n][0];
        if (O === ":" || O === "space" || O === "comment") break;
        n++;
      }
      a.prop = S(i, u, n);
      let d = n, b;
      for (; n < i.length && (b = i[n], n++, b[0] !== ":"); )
        b[0] === "word" && /\w/.test(b[1]) && this.unknownWord([b]);
      a.raws.between = S(i, d, n), (a.prop[0] === "_" || a.prop[0] === "*") && (a.raws.before += a.prop[0], a.prop = a.prop.slice(1));
      let v = n;
      for (; n < i.length; ) {
        let O = i[n][0];
        if (O !== "space" && O !== "comment") break;
        n++;
      }
      let E = i.slice(v, n);
      i = i.slice(n), this.precheckMissedSemicolon(i);
      for (let O = i.length - 1; O >= 0; O--) {
        if (b = i[O], b[1].toLowerCase() === "!important") {
          a.important = !0;
          let x = this.stringFrom(i, O);
          x = this.spacesFromEnd(i) + x, x !== " !important" && (a.raws.important = x);
          break;
        } else if (b[1].toLowerCase() === "important") {
          let x = i.slice(0), w = "";
          for (let C = O; C > 0; C--) {
            let M = x[C][0];
            if (w.trim().startsWith("!") && M !== "space") break;
            w = x.pop()[1] + w;
          }
          w.trim().startsWith("!") && (a.important = !0, a.raws.important = w, i = x);
        }
        if (b[0] !== "space" && b[0] !== "comment") break;
      }
      i.some((O) => O[0] !== "space" && O[0] !== "comment") && (a.raws.between += E.map((O) => O[1]).join(""), E = []), this.raw(a, "value", E.concat(i), s), a.value.includes(":") && !s && this.checkMissedSemicolon(i);
    }
    doubleColon(i) {
      throw this.input.error("Double colon", { offset: i[2] }, { offset: i[2] + i[1].length });
    }
    emptyRule(i) {
      let s = new p();
      this.init(s, i[2]), s.selector = "", s.raws.between = "", this.current = s;
    }
    end(i) {
      this.current.nodes && this.current.nodes.length && (this.current.raws.semicolon = this.semicolon), this.semicolon = !1, this.current.raws.after = (this.current.raws.after || "") + this.spaces, this.spaces = "", this.current.parent ? (this.current.source.end = this.getPosition(i[2]), this.current.source.end.offset++, this.current = this.current.parent) : this.unexpectedClose(i);
    }
    endFile() {
      this.current.parent && this.unclosedBlock(), this.current.nodes && this.current.nodes.length && (this.current.raws.semicolon = this.semicolon), this.current.raws.after = (this.current.raws.after || "") + this.spaces, this.root.source.end = this.getPosition(this.tokenizer.position());
    }
    freeSemicolon(i) {
      if (this.spaces += i[1], this.current.nodes) {
        let s = this.current.nodes[this.current.nodes.length - 1];
        s && s.type === "rule" && !s.raws.ownSemicolon && (s.raws.ownSemicolon = this.spaces, this.spaces = "", s.source.end = this.getPosition(i[2]), s.source.end.offset++);
      }
    }
    getPosition(i) {
      let s = this.input.fromOffset(i);
      return {
        column: s.col,
        line: s.line,
        offset: i
      };
    }
    init(i, s) {
      this.current.push(i), i.source = {
        input: this.input,
        start: this.getPosition(s)
      }, i.raws.before = this.spaces, this.spaces = "", i.type !== "comment" && (this.semicolon = !1);
    }
    other(i) {
      let s = !1, a = null, t = !1, n = null, u = [], d = i[1].startsWith("--"), b = [], v = i;
      for (; v; ) {
        if (a = v[0], b.push(v), a === "(" || a === "[")
          n || (n = v), u.push(a === "(" ? ")" : "]");
        else if (d && t && a === "{")
          n || (n = v), u.push("}");
        else if (u.length === 0)
          if (a === ";")
            if (t) {
              this.decl(b, d);
              return;
            } else break;
          else if (a === "{") {
            this.rule(b);
            return;
          } else if (a === "}") {
            this.tokenizer.back(b.pop()), s = !0;
            break;
          } else a === ":" && (t = !0);
        else a === u[u.length - 1] && (u.pop(), u.length === 0 && (n = null));
        v = this.tokenizer.nextToken();
      }
      if (this.tokenizer.endOfFile() && (s = !0), u.length > 0 && this.unclosedBracket(n), s && t) {
        if (!d) for (; b.length && (v = b[b.length - 1][0], !(v !== "space" && v !== "comment")); )
          this.tokenizer.back(b.pop());
        this.decl(b, d);
      } else this.unknownWord(b);
    }
    parse() {
      let i;
      for (; !this.tokenizer.endOfFile(); )
        switch (i = this.tokenizer.nextToken(), i[0]) {
          case "space":
            this.spaces += i[1];
            break;
          case ";":
            this.freeSemicolon(i);
            break;
          case "}":
            this.end(i);
            break;
          case "comment":
            this.comment(i);
            break;
          case "at-word":
            this.atrule(i);
            break;
          case "{":
            this.emptyRule(i);
            break;
          default:
            this.other(i);
        }
      this.endFile();
    }
    precheckMissedSemicolon() {
    }
    raw(i, s, a, t) {
      let n, u, d = a.length, b = "", v = "", E = !0, O, x;
      for (let w = 0; w < d; w += 1)
        n = a[w], u = n[0], u === "space" && w === d - 1 && !t ? E = !1 : u === "comment" ? (x = a[w - 1] ? a[w - 1][0] : "empty", O = a[w + 1] ? a[w + 1][0] : "empty", !g[x] && !g[O] ? v === "," ? E = !1 : (b += n[1], v = n[1].slice(-1)) : E = !1) : (b += n[1], v = n[1].slice(-1));
      if (!E) {
        let w = a.reduce((C, M) => C + M[1], "");
        i.raws[s] = {
          raw: w,
          value: b
        };
      }
      i[s] = b;
    }
    rule(i) {
      i.pop();
      let s = new p();
      this.init(s, i[0][2]), s.raws.between = this.spacesAndCommentsFromEnd(i), this.raw(s, "selector", i), this.current = s;
    }
    spacesAndCommentsFromEnd(i) {
      let s, a = "";
      for (; i.length && (s = i[i.length - 1][0], !(s !== "space" && s !== "comment")); )
        a = i.pop()[1] + a;
      return a;
    }
    spacesAndCommentsFromStart(i) {
      let s, a = "";
      for (; i.length && (s = i[0][0], !(s !== "space" && s !== "comment")); )
        a += i.shift()[1];
      return a;
    }
    spacesFromEnd(i) {
      let s, a = "";
      for (; i.length && (s = i[i.length - 1][0], s === "space"); )
        a = i.pop()[1] + a;
      return a;
    }
    stringFrom(i, s) {
      let a = "";
      for (let t = s; t < i.length; t++) a += i[t][1];
      return i.splice(s, i.length - s), a;
    }
    unclosedBlock() {
      let i = this.current.source.start;
      throw this.input.error("Unclosed block", i.line, i.column);
    }
    unclosedBracket(i) {
      throw this.input.error("Unclosed bracket", { offset: i[2] }, { offset: i[2] + 1 });
    }
    unexpectedClose(i) {
      throw this.input.error("Unexpected }", { offset: i[2] }, { offset: i[2] + 1 });
    }
    unknownWord(i) {
      throw this.input.error("Unknown word " + i[0][1], { offset: i[0][2] }, { offset: i[0][2] + i[0][1].length });
    }
    unnamedAtrule(i, s) {
      throw this.input.error("At-rule without name", { offset: s[2] }, { offset: s[2] + s[1].length });
    }
  };
  r.exports = l;
})), tr = /* @__PURE__ */ j(((e, r) => {
  var o = Ee(), c = xt(), f = go();
  function m(p, h) {
    let g = new f(new c(p, h));
    try {
      g.parse();
    } catch (y) {
      throw process.env.NODE_ENV !== "production" && y.name === "CssSyntaxError" && h && h.from && (/\.scss$/i.test(h.from) ? y.message += `
You tried to parse SCSS with the standard CSS parser; try again with the postcss-scss parser` : /\.sass/i.test(h.from) ? y.message += `
You tried to parse Sass with the standard CSS parser; try again with the postcss-sass parser` : /\.less$/i.test(h.from) && (y.message += `
You tried to parse Less with the standard CSS parser; try again with the postcss-less parser`)), y;
    }
    return g.root;
  }
  r.exports = m, m.default = m, o.registerParse(m);
})), Es = /* @__PURE__ */ j(((e, r) => {
  var o = Ee(), { my: c } = wt(), f = class {
    constructor(m, p = {}) {
      if (this.type = "warning", this.text = m, p.node && p.node.source) {
        p.node[c] || o.rebuild(p.node);
        let h = p.node.rangeBy(p);
        this.line = h.start.line, this.column = h.start.column, this.endLine = h.end.line, this.endColumn = h.end.column;
      }
      for (let h in p) this[h] = p[h];
    }
    toString() {
      return this.node ? this.node.error(this.text, {
        index: this.index,
        plugin: this.plugin,
        start: this.start,
        word: this.word
      }).message : this.plugin ? this.plugin + ": " + this.text : this.text;
    }
  };
  r.exports = f, f.default = f;
})), rr = /* @__PURE__ */ j(((e, r) => {
  var o = Es(), c = class {
    get content() {
      return this.css;
    }
    constructor(f, m, p) {
      this.processor = f, this.messages = [], this.root = m, this.opts = p, this.css = "", this.map = void 0;
    }
    toString() {
      return this.css;
    }
    warn(f, m = {}) {
      m.plugin || this.lastPlugin && this.lastPlugin.postcssPlugin && (m.plugin = this.lastPlugin.postcssPlugin);
      let p = new o(f, m);
      return this.messages.push(p), p;
    }
    warnings() {
      return this.messages.filter((f) => f.type === "warning");
    }
  };
  r.exports = c, c.default = c;
})), Ms = /* @__PURE__ */ j(((e, r) => {
  var o = {};
  r.exports = function(f) {
    o[f] || (o[f] = !0, typeof console < "u" && console.warn && console.warn(f));
  };
})), Rs = /* @__PURE__ */ j(((e, r) => {
  var o = Ee(), c = Zt(), f = Os(), m = tr(), p = rr(), h = Je(), g = yt(), { isClean: y, my: S } = wt(), l = Ms(), i = {
    atrule: "AtRule",
    comment: "Comment",
    decl: "Declaration",
    document: "Document",
    root: "Root",
    rule: "Rule"
  }, s = {
    AtRule: !0,
    AtRuleExit: !0,
    Comment: !0,
    CommentExit: !0,
    Declaration: !0,
    DeclarationExit: !0,
    Document: !0,
    DocumentExit: !0,
    Once: !0,
    OnceExit: !0,
    postcssPlugin: !0,
    prepare: !0,
    Root: !0,
    RootExit: !0,
    Rule: !0,
    RuleExit: !0
  }, a = {
    Once: !0,
    postcssPlugin: !0,
    prepare: !0
  }, t = 0;
  function n(O) {
    return typeof O == "object" && typeof O.then == "function";
  }
  function u(O) {
    let x = !1, w = i[O.type];
    return O.type === "decl" ? x = O.prop.toLowerCase() : O.type === "atrule" && (x = O.name.toLowerCase()), x && O.append ? [
      w,
      w + "-" + x,
      t,
      w + "Exit",
      w + "Exit-" + x
    ] : x ? [
      w,
      w + "-" + x,
      w + "Exit",
      w + "Exit-" + x
    ] : O.append ? [
      w,
      t,
      w + "Exit"
    ] : [w, w + "Exit"];
  }
  function d(O) {
    let x;
    return O.type === "document" ? x = [
      "Document",
      t,
      "DocumentExit"
    ] : O.type === "root" ? x = [
      "Root",
      t,
      "RootExit"
    ] : x = u(O), {
      eventIndex: 0,
      events: x,
      iterator: 0,
      node: O,
      visitorIndex: 0,
      visitors: []
    };
  }
  function b(O) {
    let x = [O];
    for (; x.length > 0; ) {
      let w = x.pop();
      if (w[y] = !1, w.nodes) for (let C of w.nodes) x.push(C);
    }
    return O;
  }
  var v = {}, E = class Is {
    get content() {
      return this.stringify().content;
    }
    get css() {
      return this.stringify().css;
    }
    get map() {
      return this.stringify().map;
    }
    get messages() {
      return this.sync().messages;
    }
    get opts() {
      return this.result.opts;
    }
    get processor() {
      return this.result.processor;
    }
    get root() {
      return this.sync().root;
    }
    get [Symbol.toStringTag]() {
      return "LazyResult";
    }
    constructor(x, w, C) {
      this.stringified = !1, this.processed = !1;
      let M;
      if (typeof w == "object" && w !== null && (w.type === "root" || w.type === "document")) M = b(w);
      else if (w instanceof Is || w instanceof p)
        M = b(w.root), w.map && (typeof C.map > "u" && (C.map = {}), C.map.inline || (C.map.inline = !1), C.map.prev = w.map);
      else {
        let A = m;
        C.syntax && (A = C.syntax.parse), C.parser && (A = C.parser), A.parse && (A = A.parse);
        try {
          M = A(w, C);
        } catch (R) {
          this.processed = !0, this.error = R;
        }
        M && !M[S] && o.rebuild(M);
      }
      this.result = new p(x, M, C), this.helpers = {
        ...v,
        postcss: v,
        result: this.result
      }, this.plugins = this.processor.plugins.map((A) => typeof A == "object" && A.prepare ? {
        ...A,
        ...A.prepare(this.result)
      } : A);
    }
    async() {
      return this.error ? Promise.reject(this.error) : this.processed ? Promise.resolve(this.result) : (this.processing || (this.processing = this.runAsync()), this.processing);
    }
    catch(x) {
      return this.async().catch(x);
    }
    finally(x) {
      return this.async().finally(x);
    }
    getAsyncError() {
      throw new Error("Use process(css).then(cb) to work with async plugins");
    }
    handleError(x, w) {
      let C = this.result.lastPlugin;
      try {
        if (w && w.addToError(x), this.error = x, x.name === "CssSyntaxError" && !x.plugin)
          x.plugin = C.postcssPlugin, x.setMessage();
        else if (C.postcssVersion && process.env.NODE_ENV !== "production") {
          let M = C.postcssPlugin, A = C.postcssVersion, R = this.result.processor.version, N = A.split("."), L = R.split(".");
          (N[0] !== L[0] || parseInt(N[1]) > parseInt(L[1])) && console.error("Unknown error from PostCSS plugin. Your current PostCSS version is " + R + ", but " + M + " uses " + A + ". Perhaps this is the source of the error below.");
        }
      } catch (M) {
        console && console.error && console.error(M);
      }
      return x;
    }
    prepareVisitors() {
      this.listeners = {};
      let x = (w, C, M) => {
        this.listeners[C] || (this.listeners[C] = []), this.listeners[C].push([w, M]);
      };
      for (let w of this.plugins) if (typeof w == "object") for (let C in w) {
        if (!s[C] && /^[A-Z]/.test(C)) throw new Error(`Unknown event ${C} in ${w.postcssPlugin}. Try to update PostCSS (${this.processor.version} now).`);
        if (!a[C])
          if (typeof w[C] == "object") for (let M in w[C]) M === "*" ? x(w, C, w[C][M]) : x(w, C + "-" + M.toLowerCase(), w[C][M]);
          else typeof w[C] == "function" && x(w, C, w[C]);
      }
      this.hasListener = Object.keys(this.listeners).length > 0;
    }
    async runAsync() {
      this.plugin = 0;
      for (let x = 0; x < this.plugins.length; x++) {
        let w = this.plugins[x], C = this.runOnRoot(w);
        if (n(C)) try {
          await C;
        } catch (M) {
          throw this.handleError(M);
        }
      }
      if (this.prepareVisitors(), this.hasListener) {
        let x = this.result.root;
        for (; !x[y]; ) {
          x[y] = !0;
          let w = [d(x)];
          for (; w.length > 0; ) {
            let C = this.visitTick(w);
            if (n(C)) try {
              await C;
            } catch (M) {
              let A = w[w.length - 1].node;
              throw this.handleError(M, A);
            }
          }
        }
        if (this.listeners.OnceExit) for (let [w, C] of this.listeners.OnceExit) {
          this.result.lastPlugin = w;
          try {
            if (x.type === "document") {
              let M = x.nodes.map((A) => C(A, this.helpers));
              await Promise.all(M);
            } else await C(x, this.helpers);
          } catch (M) {
            throw this.handleError(M);
          }
        }
      }
      return this.processed = !0, this.stringify();
    }
    runOnRoot(x) {
      this.result.lastPlugin = x;
      try {
        if (typeof x == "object" && x.Once) {
          if (this.result.root.type === "document") {
            let w = this.result.root.nodes.map((C) => x.Once(C, this.helpers));
            return n(w[0]) ? Promise.all(w) : w;
          }
          return x.Once(this.result.root, this.helpers);
        } else if (typeof x == "function") return x(this.result.root, this.result);
      } catch (w) {
        throw this.handleError(w);
      }
    }
    stringify() {
      if (this.error) throw this.error;
      if (this.stringified) return this.result;
      this.stringified = !0, this.sync();
      let x = this.result.opts, w = g;
      x.syntax && (w = x.syntax.stringify), x.stringifier && (w = x.stringifier), w.stringify && (w = w.stringify);
      let C = this.result.root.source;
      if (x.map === void 0 && !(C && C.input && C.input.map)) {
        let A = "";
        return w(this.result.root, (R) => {
          A += R;
        }), this.result.css = A, this.result;
      }
      let M = new f(w, this.result.root, this.result.opts).generate();
      return this.result.css = M[0], this.result.map = M[1], this.result;
    }
    sync() {
      if (this.error) throw this.error;
      if (this.processed) return this.result;
      if (this.processed = !0, this.processing) throw this.getAsyncError();
      for (let x of this.plugins) if (n(this.runOnRoot(x))) throw this.getAsyncError();
      if (this.prepareVisitors(), this.hasListener) {
        let x = this.result.root;
        for (; !x[y]; )
          x[y] = !0, this.walkSync(x);
        if (this.listeners.OnceExit)
          if (x.type === "document") for (let w of x.nodes) this.visitSync(this.listeners.OnceExit, w);
          else this.visitSync(this.listeners.OnceExit, x);
      }
      return this.result;
    }
    then(x, w) {
      return process.env.NODE_ENV !== "production" && ("from" in this.opts || l("Without `from` option PostCSS could generate wrong source map and will not find Browserslist config. Set it to CSS file path or to `undefined` to prevent this warning.")), this.async().then(x, w);
    }
    toString() {
      return this.css;
    }
    visitSync(x, w) {
      for (let [C, M] of x) {
        this.result.lastPlugin = C;
        let A;
        try {
          A = M(w, this.helpers);
        } catch (R) {
          throw this.handleError(R, w.proxyOf);
        }
        if (w.type !== "root" && w.type !== "document" && !w.parent) return !0;
        if (n(A)) throw this.getAsyncError();
      }
    }
    visitTick(x) {
      let w = x[x.length - 1], { node: C, visitors: M } = w;
      if (C.type !== "root" && C.type !== "document" && !C.parent) {
        x.pop();
        return;
      }
      if (M.length > 0 && w.visitorIndex < M.length) {
        let [R, N] = M[w.visitorIndex];
        w.visitorIndex += 1, w.visitorIndex === M.length && (w.visitors = [], w.visitorIndex = 0), this.result.lastPlugin = R;
        try {
          return N(C.toProxy(), this.helpers);
        } catch (L) {
          throw this.handleError(L, C);
        }
      }
      if (w.iterator !== 0) {
        let R = w.iterator;
        w.descending && (w.descending = !1, C.indexes[R] += 1);
        let N;
        for (; N = C.nodes[C.indexes[R]]; ) {
          if (!N[y]) {
            N[y] = !0, w.descending = !0, x.push(d(N));
            return;
          }
          C.indexes[R] += 1;
        }
        w.iterator = 0, delete C.indexes[R];
      }
      let A = w.events;
      for (; w.eventIndex < A.length; ) {
        let R = A[w.eventIndex];
        if (w.eventIndex += 1, R === t) {
          C.nodes && C.nodes.length && (C[y] = !0, w.iterator = C.getIterator());
          return;
        } else if (this.listeners[R]) {
          w.visitors = this.listeners[R];
          return;
        }
      }
      x.pop();
    }
    walkSync(x) {
      x[y] = !0;
      let w = [{
        eventIndex: 0,
        events: u(x),
        iterator: 0,
        node: x
      }];
      for (; w.length > 0; ) {
        let C = w[w.length - 1], M = C.node;
        if (C.iterator !== 0) {
          let A = C.iterator;
          C.descending && (C.descending = !1, M.indexes[A] += 1);
          let R, N = !1;
          for (; R = M.nodes[M.indexes[A]]; ) {
            if (!R[y]) {
              R[y] = !0, C.descending = !0, w.push({
                eventIndex: 0,
                events: u(R),
                iterator: 0,
                node: R
              }), N = !0;
              break;
            }
            M.indexes[A] += 1;
          }
          if (N) continue;
          C.iterator = 0, delete M.indexes[A];
        }
        if (C.eventIndex < C.events.length) {
          let A = C.events[C.eventIndex];
          if (C.eventIndex += 1, A === t)
            M.nodes && M.nodes.length && (C.iterator = M.getIterator());
          else {
            let R = this.listeners[A];
            R && this.visitSync(R, M.toProxy()) && w.pop();
          }
          continue;
        }
        w.pop();
      }
    }
    warnings() {
      return this.sync().warnings();
    }
  };
  E.registerPostcss = (O) => {
    v = O;
  }, r.exports = E, E.default = E, h.registerLazyResult(E), c.registerLazyResult(E);
})), yo = /* @__PURE__ */ j(((e, r) => {
  var o = Os(), c = tr(), f = rr(), m = yt(), p = Ms(), h = class {
    get content() {
      return this.result.css;
    }
    get css() {
      return this.result.css;
    }
    get map() {
      return this.result.map;
    }
    get messages() {
      return [];
    }
    get opts() {
      return this.result.opts;
    }
    get processor() {
      return this.result.processor;
    }
    get root() {
      if (this._root) return this._root;
      let g, y = c;
      try {
        g = y(this._css, this._opts);
      } catch (S) {
        this.error = S;
      }
      if (this.error) throw this.error;
      return this._root = g, g;
    }
    get [Symbol.toStringTag]() {
      return "NoWorkResult";
    }
    constructor(g, y, S) {
      y = y.toString(), this.stringified = !1, this._processor = g, this._css = y, this._opts = S, this._map = void 0;
      let l = m;
      this.result = new f(this._processor, void 0, this._opts), this.result.css = y;
      let i = this;
      Object.defineProperty(this.result, "root", { get() {
        return i.root;
      } });
      let s = new o(l, void 0, this._opts, y);
      if (s.isMap()) {
        let [a, t] = s.generate();
        a && (this.result.css = a), t && (this.result.map = t);
      } else
        s.clearAnnotation(), this.result.css = s.css;
    }
    async() {
      return this.error ? Promise.reject(this.error) : Promise.resolve(this.result);
    }
    catch(g) {
      return this.async().catch(g);
    }
    finally(g) {
      return this.async().finally(g);
    }
    sync() {
      if (this.error) throw this.error;
      return this.result;
    }
    then(g, y) {
      return process.env.NODE_ENV !== "production" && ("from" in this._opts || p("Without `from` option PostCSS could generate wrong source map and will not find Browserslist config. Set it to CSS file path or to `undefined` to prevent this warning.")), this.async().then(g, y);
    }
    toString() {
      return this._css;
    }
    warnings() {
      return [];
    }
  };
  r.exports = h, h.default = h;
})), wo = /* @__PURE__ */ j(((e, r) => {
  var o = Zt(), c = Rs(), f = yo(), m = Je(), p = class {
    constructor(h = []) {
      this.version = "8.5.32", this.plugins = this.normalize(h);
    }
    normalize(h) {
      let g = [];
      for (let y of h)
        if (y.postcss === !0 ? y = y() : y.postcss && (y = y.postcss), typeof y == "object" && Array.isArray(y.plugins)) g = g.concat(y.plugins);
        else if (typeof y == "object" && y.postcssPlugin) g.push(y);
        else if (typeof y == "function") g.push(y);
        else if (typeof y == "object" && (y.parse || y.stringify)) {
          if (process.env.NODE_ENV !== "production") throw new Error("PostCSS syntaxes cannot be used as plugins. Instead, please use one of the syntax/parser/stringifier options as outlined in your PostCSS runner documentation.");
        } else throw new Error(y + " is not a PostCSS plugin");
      return g;
    }
    process(h, g = {}) {
      return !this.plugins.length && !g.parser && !g.stringifier && !g.syntax ? new f(this, h, g) : new c(this, h, g);
    }
    use(h) {
      return this.plugins = this.plugins.concat(this.normalize([h])), this;
    }
  };
  r.exports = p, p.default = p, m.registerProcessor(p), o.registerProcessor(p);
})), J = /* @__PURE__ */ co((/* @__PURE__ */ j(((e, r) => {
  var o = Qt(), c = bt(), f = Ee(), m = Kt(), p = St(), h = Zt(), g = po(), y = xt(), S = Rs(), l = Cs(), i = vt(), s = tr(), a = wo(), t = rr(), n = Je(), u = er(), d = yt(), b = Es();
  function v(...E) {
    return E.length === 1 && Array.isArray(E[0]) && (E = E[0]), new a(E);
  }
  v.plugin = function(O, x) {
    let w = !1;
    function C(...A) {
      console && console.warn && !w && (w = !0, console.warn(O + `: postcss.plugin was deprecated. Migration guide:
https://evilmartians.com/chronicles/postcss-8-plugin-migration`), process.env.LANG && process.env.LANG.startsWith("zh") && console.warn(O + `: 里面 postcss.plugin 被弃用. 迁移指南:
https://www.w3ctech.com/topic/2226`));
      let R = x(...A);
      return R.postcssPlugin = O, R.postcssVersion = new a().version, R;
    }
    let M;
    return Object.defineProperty(C, "postcss", { get() {
      return M || (M = C()), M;
    } }), C.process = function(A, R, N) {
      return v([C(N)]).process(A, R);
    }, C;
  }, v.stringify = d, v.parse = s, v.fromJSON = g, v.list = l, v.comment = (E) => new c(E), v.atRule = (E) => new o(E), v.decl = (E) => new p(E), v.rule = (E) => new u(E), v.root = (E) => new n(E), v.document = (E) => new h(E), v.CssSyntaxError = m, v.Declaration = p, v.Container = f, v.Processor = a, v.Document = h, v.Comment = c, v.Warning = b, v.AtRule = o, v.Result = t, v.Input = y, v.Rule = u, v.Root = n, v.Node = i, S.registerPostcss(v), r.exports = v, v.default = v;
})))());
J.default;
J.default.stringify;
J.default.fromJSON;
J.default.plugin;
J.default.parse;
J.default.list;
J.default.document;
J.default.comment;
J.default.atRule;
J.default.rule;
J.default.decl;
J.default.root;
J.default.CssSyntaxError;
J.default.Declaration;
J.default.Container;
J.default.Processor;
J.default.Document;
J.default.Comment;
J.default.Warning;
J.default.AtRule;
J.default.Result;
J.default.Input;
J.default.Rule;
J.default.Root;
J.default.Node;
var Mr;
(function(e) {
  e[e.NotStarted = 0] = "NotStarted", e[e.Running = 1] = "Running", e[e.Stopped = 2] = "Stopped";
})(Mr || (Mr = {}));
function vo(e) {
  let r = 0, o = [], c = null, f = null, m = null;
  const p = () => {
    o.length !== 0 && (e("cursor", { points: o }, r), o = [], r = 0);
  }, h = (u, d, b, v) => {
    const E = Math.round(d), O = Math.round(b);
    v === 0 && f && f.x === E && f.y === O && u - f.ts < 80 || (o.length === 0 && (r = u), o.push([Math.max(0, u - r), E, O, v]), f = { x: E, y: O, ts: u }, o.length >= 40 && p());
  }, g = () => {
    if (m = null, !c) return;
    const u = c;
    c = null, h(u.ts, u.x, u.y, 0);
  }, y = (u) => {
    c = { ts: Date.now(), x: u.clientX, y: u.clientY }, m === null && (m = window.requestAnimationFrame(g));
  }, S = (u) => {
    c && g(), h(Date.now(), u.clientX, u.clientY, 1), p();
  }, l = (u) => {
    c && g(), h(Date.now(), u.clientX, u.clientY, 2);
  }, i = window.setInterval(() => {
    c && g(), p();
  }, 250), s = () => {
    c && g(), p();
  }, a = typeof window.PointerEvent < "u" ? "pointermove" : "mousemove", t = typeof window.PointerEvent < "u" ? "pointerdown" : "mousedown", n = typeof window.PointerEvent < "u" ? "pointerup" : "mouseup";
  return window.addEventListener(a, y, { capture: !0, passive: !0 }), window.addEventListener(t, S, { capture: !0, passive: !0 }), window.addEventListener(n, l, { capture: !0, passive: !0 }), window.addEventListener("pagehide", s), () => {
    window.removeEventListener(a, y, !0), window.removeEventListener(t, S, !0), window.removeEventListener(n, l, !0), window.removeEventListener("pagehide", s), window.clearInterval(i), m !== null && (window.cancelAnimationFrame(m), m = null), c && g(), p();
  };
}
function bo(e, r) {
  const o = vo(r), c = Te({
    emit(f) {
      r("rrweb", f, f.timestamp);
    },
    maskAllInputs: e.maskAllInputs ?? !1,
    maskInputOptions: {
      password: !0
    },
    blockClass: e.blockClass ?? "sr-block",
    ignoreClass: e.ignoreClass ?? "sr-ignore",
    checkoutEveryNms: 6e4,
    checkoutEveryNth: 500,
    sampling: {
      mousemove: 16,
      mousemoveCallback: 100,
      mouseInteraction: !0,
      scroll: 50,
      input: "last"
    }
  });
  return () => {
    o(), typeof c == "function" && c();
  };
}
const it = "__sr_", So = /token|secret|password|passwd|auth|jwt|apikey|api_key|card|cvv/i, xo = 1024;
function Wt(e, r) {
  return r === null ? null : So.test(e) ? "[REDACTED]" : r.slice(0, xo);
}
function Rr(e) {
  const r = {};
  try {
    for (let o = 0; o < e.length; o += 1) {
      const c = e.key(o);
      if (!c || c.startsWith(it)) continue;
      const f = e.getItem(c);
      f !== null && (r[c] = Wt(c, f) ?? "");
    }
  } catch {
  }
  return r;
}
function Co(e) {
  e("storage", {
    action: "snapshot",
    area: "localStorage",
    entries: Rr(window.localStorage)
  }), e("storage", {
    action: "snapshot",
    area: "sessionStorage",
    entries: Rr(window.sessionStorage)
  });
  const r = Storage.prototype, o = r.setItem, c = r.removeItem, f = r.clear, m = (h) => {
    try {
      if (h === window.localStorage) return "localStorage";
      if (h === window.sessionStorage) return "sessionStorage";
    } catch {
      return null;
    }
    return null;
  };
  r.setItem = function(h, g) {
    const y = m(this), S = o.call(this, h, g);
    return y && !h.startsWith(it) && e("storage", {
      action: "set",
      area: y,
      key: h,
      value: Wt(h, String(g))
    }), S;
  }, r.removeItem = function(h) {
    const g = m(this), y = c.call(this, h);
    return g && !h.startsWith(it) && e("storage", {
      action: "remove",
      area: g,
      key: h
    }), y;
  }, r.clear = function() {
    const h = m(this), g = f.call(this);
    return h && e("storage", {
      action: "clear",
      area: h
    }), g;
  };
  const p = (h) => {
    const g = h.storageArea === window.localStorage ? "localStorage" : h.storageArea === window.sessionStorage ? "sessionStorage" : null;
    g && (h.key === null ? e("storage", { action: "clear", area: g }) : h.key.startsWith(it) || (h.newValue === null ? e("storage", { action: "remove", area: g, key: h.key }) : e("storage", {
      action: "set",
      area: g,
      key: h.key,
      value: Wt(h.key, h.newValue)
    })));
  };
  return window.addEventListener("storage", p), () => {
    r.setItem = o, r.removeItem = c, r.clear = f, window.removeEventListener("storage", p);
  };
}
async function Oo(e) {
  if (typeof CompressionStream > "u") return null;
  try {
    const r = new Blob([e]).stream().pipeThrough(new CompressionStream("gzip")), o = await new Response(r).arrayBuffer();
    return new Uint8Array(o);
  } catch {
    return null;
  }
}
function Eo(e, r) {
  const o = e.includes("?") ? "&" : "?";
  return `${e}${o}pk=${encodeURIComponent(r)}`;
}
class Mo {
  constructor(r, o, c) {
    k(this, "queue", []);
    k(this, "timer", null);
    k(this, "flushing", !1);
    k(this, "stopped", !1);
    k(this, "userId");
    k(this, "userEmail");
    k(this, "onUnload", () => {
      this.flush(!0);
    });
    k(this, "onVisibilityChange", () => {
      document.visibilityState === "hidden" && this.flush(!0);
    });
    this.config = r, this.sessionId = o, this.startedAt = c, this.userId = r.userId, this.userEmail = r.userEmail;
    const f = r.flushIntervalMs ?? 4e3;
    this.timer = window.setInterval(() => {
      this.flush(!1);
    }, f), window.addEventListener("pagehide", this.onUnload), document.addEventListener("visibilitychange", this.onVisibilityChange);
  }
  setIdentity(r, o) {
    this.userId = r, this.userEmail = o;
  }
  enqueue(r) {
    if (this.stopped) return;
    this.queue.push(r);
    const o = this.config.maxBatchSize ?? 40;
    this.queue.length >= o && this.flush(!1);
  }
  async flush(r = !1) {
    if (this.queue.length === 0 || this.flushing && !r) return;
    const o = this.queue.splice(0, this.queue.length), c = {
      session_id: this.sessionId,
      user_id: this.userId,
      user_email: this.userEmail,
      url: window.location.href,
      user_agent: navigator.userAgent,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight
      },
      started_at: this.startedAt,
      events: o
    }, f = JSON.stringify(c);
    if (r && typeof navigator.sendBeacon == "function") {
      const m = Eo(this.config.endpoint, this.config.projectKey);
      if (navigator.sendBeacon(
        m,
        new Blob([f], { type: "text/plain;charset=UTF-8" })
      )) return;
    }
    this.flushing = !0;
    try {
      const m = await Oo(f), p = {
        "Content-Type": "application/json",
        "X-Project-Key": this.config.projectKey
      };
      let h = f, g = f.length;
      m && (p["Content-Encoding"] = "gzip", h = new Blob([m.buffer], { type: "application/json" }), g = m.byteLength), (await window.fetch(this.config.endpoint, {
        method: "POST",
        headers: p,
        body: h,
        keepalive: g < 6e4,
        mode: "cors"
      })).status >= 500 && this.queue.length < 300 && this.queue.unshift(...o);
    } catch {
      this.queue.length < 300 && this.queue.unshift(...o);
    } finally {
      this.flushing = !1;
    }
  }
  stop() {
    this.stopped = !0, this.timer !== null && (window.clearInterval(this.timer), this.timer = null), window.removeEventListener("pagehide", this.onUnload), document.removeEventListener("visibilitychange", this.onVisibilityChange);
  }
}
const At = "__sr_session_meta__", Ro = 1800 * 1e3, Io = "X-Session-Replay-Id", Ir = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let pe = null;
function Ao() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  if (typeof crypto < "u" && typeof crypto.getRandomValues == "function") {
    const e = new Uint8Array(16);
    crypto.getRandomValues(e), e[6] = e[6] & 15 | 64, e[8] = e[8] & 63 | 128;
    const r = Array.from(e, (o) => o.toString(16).padStart(2, "0")).join("");
    return `${r.slice(0, 8)}-${r.slice(8, 12)}-${r.slice(12, 16)}-${r.slice(16, 20)}-${r.slice(20)}`;
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (e) => {
    const r = Math.random() * 16 | 0;
    return (e === "x" ? r : r & 3 | 8).toString(16);
  });
}
function _o(e, r) {
  const o = Date.now(), c = r?.trim(), f = c && Ir.test(c) ? c : void 0;
  try {
    const p = window.sessionStorage.getItem(At);
    if (p) {
      const h = JSON.parse(p);
      if (h.id && Ir.test(h.id) && (!f || h.id === f) && h.startedAt && h.pk === e && o - (h.lastAt ?? h.startedAt) < Ro)
        return window.sessionStorage.setItem(
          At,
          JSON.stringify({ ...h, lastAt: o })
        ), { id: h.id, startedAt: h.startedAt };
    }
  } catch {
  }
  const m = { id: f ?? Ao(), startedAt: o, lastAt: o, pk: e };
  try {
    window.sessionStorage.setItem(At, JSON.stringify(m));
  } catch {
  }
  return { id: m.id, startedAt: m.startedAt };
}
function As(e) {
  if (typeof window > "u" || typeof document > "u")
    return "";
  if (!e.projectKey || !e.endpoint)
    throw new Error("SessionReplay requires projectKey and endpoint");
  pe && _s();
  const r = _o(e.projectKey, e.sessionId), o = new Mo(e, r.id, r.startedAt), c = (p, h, g = Date.now()) => {
    o.enqueue({ channel: p, ts: g, data: h });
  }, f = [];
  e.captureStorage !== !1 && f.push(Co(c));
  let m = null;
  if (e.captureFriction !== !1 && (m = zs(c), f.push(() => m?.stop())), e.captureConsole !== !1 && f.push(Ps(c)), e.captureNetwork !== !1) {
    const p = e.propagateSessionHeader === !1 ? void 0 : e.sessionHeaderName?.trim() || Io;
    f.push(
      Gs(c, {
        ingestEndpoint: e.endpoint,
        captureBodies: e.captureNetworkBodies !== !1,
        maxBodyBytes: e.maxBodyBytes ?? 8192,
        sessionId: r.id,
        sessionHeaderName: p,
        propagateTraceContext: e.propagateTraceContext !== !1,
        propagateOrigins: e.propagateOrigins ?? [],
        onActivity: () => m?.notifyNetworkActivity()
      })
    );
  }
  f.push(bo(e, c)), pe = {
    sessionId: r.id,
    transport: o,
    cleanups: f
  };
  try {
    e.onSessionReady?.(r.id), window.dispatchEvent(new CustomEvent("sessionreplay:ready", { detail: { sessionId: r.id } }));
  } catch {
  }
  return r.id;
}
function ko() {
  return pe?.sessionId ?? null;
}
function No(e, r) {
  pe?.transport.setIdentity(e, r);
}
async function Lo() {
  pe && await pe.transport.flush(!1);
}
function _s() {
  if (pe) {
    for (const e of pe.cleanups)
      try {
        e();
      } catch {
      }
    pe.transport.flush(!0), pe.transport.stop(), pe = null;
  }
}
function Ar() {
  if (typeof document > "u" || pe) return;
  const e = document.currentScript ?? document.querySelector("script[data-project-key]");
  if (!e) return;
  const r = e.getAttribute("data-project-key")?.trim();
  if (!r) return;
  let c = e.getAttribute("data-endpoint")?.trim();
  if (!c && e.src)
    try {
      c = `${new URL(e.src, window.location.href).origin}/v1/ingest`;
    } catch {
      c = "/v1/ingest";
    }
  const f = e.getAttribute("data-propagate-origins"), m = f ? f.split(",").map((g) => g.trim()).filter(Boolean) : void 0, p = e.getAttribute("data-propagate-session-header"), h = e.getAttribute("data-propagate-trace-context");
  As({
    projectKey: r,
    endpoint: c || "/v1/ingest",
    sessionId: e.getAttribute("data-session-id") ?? void 0,
    userId: e.getAttribute("data-user-id") ?? void 0,
    userEmail: e.getAttribute("data-user-email") ?? void 0,
    maskAllInputs: e.getAttribute("data-mask-inputs") === "true",
    propagateSessionHeader: p === null ? !0 : p !== "false",
    propagateTraceContext: h === null ? !0 : h !== "false",
    sessionHeaderName: e.getAttribute("data-session-header") ?? void 0,
    propagateOrigins: m
  });
}
typeof document < "u" && (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", Ar, { once: !0 }) : Ar());
const To = {
  init: As,
  identify: No,
  getSessionId: ko,
  flush: Lo,
  stop: _s
};
export {
  To as SessionReplay,
  To as default,
  Lo as flush,
  ko as getSessionId,
  No as identify,
  As as init,
  As as initReplay,
  _s as stop,
  _s as stopReplay
};
//# sourceMappingURL=replay.es.js.map
