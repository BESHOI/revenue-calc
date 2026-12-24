---
name: tanstack-start-router-query
description: TanStack Start + Router + Query setup and best practices. Use when creating routes, loaders, server functions, middleware, SSR, search/params validation, prefetching, mutations, navigation, or structuring large projects. Covers TkDodo doctrines, file-based routing, and when to use vs not use each primitive.
---

# TanStack Start + Router + Query

Single-cache doctrine: **Query owns data, Router owns when**. Loader initiates, component subscribes with the same `queryOptions` object.

## 1. Setup (Start, per-request client)

```tsx
// src/router.tsx
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const queryClient = new QueryClient({
    // staleTime is the load-bearing default (no refetch right after hydration).
    // gcTime/retry/refetch flags stay on Query defaults until measured need.
    defaultOptions: { queries: { staleTime: 30_000 } },
  });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0, // let Query decide freshness
    scrollRestoration: true,
    defaultStructuralSharing: true,
    defaultPendingMs: 1000,
    defaultPendingMinMs: 200,
    defaultPreloadDelay: 50,
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
```

```tsx
// src/routes/__root.tsx
import { createRootRouteWithContext } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()();
```

Rules:

- `new QueryClient()` **inside** `getRouter()`, never module scope (cross-user leak). Test-only: per-test instance with `{ retry: false, gcTime: Infinity }`.
- Don't add a second `QueryClientProvider` or manual `dehydrate`/`HydrationBoundary` when using the integration; add manual hydration only for state not owned by Query (e.g. a separate client store). Devtools: `@tanstack/react-query-devtools` + `@tanstack/react-router-devtools` only.
- `defaultPreloadStaleTime: 0` when Query is cache owner. Query `staleTime: 30_000–60_000` prevents instant refetch after hydration.
- `useSuspenseQuery` streams in SSR; plain `useQuery` is client-only unless loader `await`s it.
- Axios projects: if errors stay raw, `declare module '@tanstack/react-query' { interface Register { defaultError: AxiosError } }`; if an interceptor normalizes them (recommended for envelope APIs), register the normalized error type instead and preserve transport and structured error metadata (`status`, error code, field errors). Read status via `e.response?.status ?? e.status` (see §11 retry/§12 `throwOnError`).

## 2. Loader + component (TkDodo core)

```ts
// features/posts/api.ts — single source of truth
// signal/cancellation: fetch takes signal directly; axios takes { signal } in config; for serverFns see §3 note
import { queryOptions } from "@tanstack/react-query";
export const postsOptions = (page: number) =>
  queryOptions({
    queryKey: ["posts", "list", page], // array, JSON-serializable, every queryFn var in key
    queryFn: ({ signal }) => fetchPosts(page, signal), // axios: api.get('/posts', { params: { page }, signal }).then(r => r.data)
  });
```

```tsx
// routes/posts.index.tsx — thin route, no return (cuts inference cost)
export const Route = createFileRoute("/posts/")({
  validateSearch: z.object({ page: z.number().catch(1) }),
  loaderDeps: ({ search }) => ({ page: search.page }), // only what loader uses
  loader: ({ context, deps }) => {
    context.queryClient.query({ ...postsOptions(deps.page), staleTime: "static" });
  },
  component: PostsPage,
});
function PostsPage() {
  const { data } = useSuspenseQuery(postsOptions(Route.useLoaderDeps().page));
}
```

Rules (from `tkdodo.eu/blog/tan-stack-router-and-query`):

- Same `queryOptions` object in loader + component. Never `useLoaderData` alone for Query data (no observers → no focus/invalidation refetch, GC risk).
- Prefer `queryOptions()` factories over inline `{ queryKey, queryFn }` objects — one typed definition (with inferred `data` tag) reused in loader, component, and `query()` / `infiniteQuery()` calls. Inline objects are for one-off overrides only.
- `await queryClient.query({ ...opts, staleTime: 'static' })` + `useSuspenseQuery` = blocking (shows `pendingComponent`, throws to boundary). Fire-and-forget `void queryClient.query(opts).catch(() => undefined)` + suspense = streaming SSR; with `useQuery` = deferred inline skeleton.
- `fetchQuery` / `ensureQueryData` / `prefetchQuery` (+ infinite variants) are `@deprecated` in v5 latest (removed in v6) — `query()` / `infiniteQuery()` replace them. Same for `fetchInfiniteQuery` / `ensureInfiniteQueryData`.
- Check `data` first: `if (data) return <List/>; if (error) ...`.
- Execution order: `params.parse → validateSearch → beforeLoad` (serial top-down) → `loader`s (parallel). Use `Promise.all` inside one loader; stream non-critical via un-awaited `query()`. `router.invalidate()` re-runs loaders.
- Loader extras: `({ abortController, cause, preload })` — `signal: abortController.signal` for fetch; `cause: 'enter'|'preload'|'stay'`; `preload: true` → lighter payload.
- Drift fix: construct options from the same factory args in loader (`deps`) and component (`Route.useLoaderDeps()`) — never duplicate literals. The `context: ({ params, deps }) => ({ q })` variant from TkDodo's prefetching article fails type-inference (`deps` → `{}`) on router 1.170/1.171; use it only if your version infers it.

```tsx
// Alternative (only if your router version infers deps in context):
context: ({ params, deps }) => ({ q: dashboardOptions(params.id, deps) }),
loader: ({ context }) => context.queryClient.query({ ...context.q, staleTime: "static" }),
// component: const { q } = Route.useRouteContext(); useSuspenseQuery(q)
```

- Non-Query deferred path (rare): return un-awaited promise from loader + `<Await promise={...}>` inside `<Suspense>` (SSR-streams). Prefer Query deferred pattern above.
- Errors: `if (!post) throw notFound()` (never return null); `throw redirect({ to: '/login', search: { redirect: location.href } })`; in catch, `if (isRedirect(e)) throw e`. Retry = `router.invalidate()`, not `reset()`. `onError`/`onCatch` = logging only. Set `errorComponent` once on the root; don't add `defaultErrorComponent` only to delegate.

## 3. Server functions

```ts
import { createServerFn } from "@tanstack/react-start";
export const getPosts = createServerFn({ method: "GET" }) // GET = prefetchable/cacheable; POST never auto-called
  .validator(z.object({ page: z.number().catch(1) })) // or plain fn: .validator((d: { page: number }) => d)
  .handler(async ({ data }) => db.posts.list(data));
export const createPost = createServerFn({ method: "POST" })
  .validator(z.object({ title: z.string().min(1).max(200) }))
  .handler(async ({ data }) => db.posts.insert({ title: data.title })); // allowlist fields, never spread raw data (excludes role/isAdmin)
```

| Call site              | How                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `loader`               | direct call OK: `loader: () => getPosts({ data })`                                                     |
| component + `useQuery` | **must** wrap: `const fn = useServerFn(getPosts); useQuery({ queryKey, queryFn: () => fn({ data }) })` |
| mutation/event         | `const fn = useServerFn(createPost); await fn({ data })`                                               |

- Shared `queryOptions` whose `queryFn` is a raw serverFn works in loader + component as-is. Wrap with `useServerFn` at the component callsite only when you need custom headers/`sendContext`: `useSuspenseQuery({ ...postsOptions(p), queryFn: () => fn({ data: { page: p } }) })`.

- Headers/status: `getRequestHeader('Authorization')`, `setResponseHeader('Cache-Control', 'public, max-age=300')`, `setResponseStatus(401)` from `@tanstack/react-start/server`. `getRequest()` for raw body/signature (webhooks).
- No closing over client locals — extracted to separate bundles; I/O must be serializable. `strict: true` default, keep it.
- Status table: 400 validation · 401 redirect login · 403 generic · 404 `notFound()` · 409 conflict · 500 sanitized + `console.error` server-side. `notFoundMode: 'fuzzy'` (nearest parent) vs `'root'`.
- `throw notFound({ routeId: '/org/$orgId' })` targets parent handler; `throw redirect({ href })` for external, `{ to }` internal (add `statusCode: 301` for SSR SEO).
- Don't mutate in `GET`. Don't use for public third-party APIs — use server routes (§6). FormData: `z.object({...}).parse({ name: data.get('name') })`.
- Don't read `process.env.SECRET` at module top or return secrets from loaders. Read inside `.handler()` or `createServerOnlyFn`. Never `VITE_SECRET` — `VITE_*` = client-bundled.
- Static import only (compiler stubs client). Single `{ data }` arg.

## 4. Server vs client code + env

| API                                                                                              | Use for                                                                               |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `createServerFn`                                                                                 | DB, auth, secrets, validated writes (RPC)                                             |
| `createServerOnlyFn(fn)`                                                                         | `process.env`, `fs` — throws on client                                                |
| `createClientOnlyFn(fn)`                                                                         | `localStorage`, DOM — throws on server                                                |
| `createIsomorphicFn().server().client()`                                                         | per-env branches                                                                      |
| `<ClientOnly>` / `useHydrated()`                                                                 | browser-only render (canvas, timezone, theme)                                         |
| `*.server.ts` (no-client) / `*.functions.ts` (RPC-safe) / `*.schema.ts` (shared) / `*.client.ts` | file-level split; dynamic-import `.server.ts` inside handler, `import type` for types |

```ts
// src/env.d.ts + fail-fast
// ImportMetaEnv { VITE_APP_NAME: string }; NodeJS.ProcessEnv { DATABASE_URL: string; SESSION_SECRET: string }
z.object({ DATABASE_URL: z.string().url(), SESSION_SECRET: z.string().min(32) }).parse(process.env);
// .env (committed) < .env.production < .env.local (gitignored). Runtime flag to client: serverFn returning { flags } via loader.
```

Start has no Next-style `"use client"` islands. Never render `Date.now()/Math.random()/window` in SSR — pass from loader, UTC-format server-side, or `ClientOnly`/effect fallback (`suppressHydrationWarning` sparingly).

## 5. Middleware + auth + cookies

```ts
export const authMw = createMiddleware().server(async ({ next, request }) => {
  const session = await auth.getSession({ headers: request.headers });
  if (!session) throw redirect({ to: "/login" });
  return next({ context: { session } });
});
export const adminMw = createMiddleware({ type: "function" })
  .middleware([authMw])
  .server(async ({ next, context }) => {
    if (context.session.role !== "admin") throw redirect({ to: "/unauthorized" });
    return next();
  });
export const getOrders = createServerFn({ method: "GET" })
  .middleware([authMw]) // chain via .middleware([...]); context accumulates via next({ context })
  .handler(async ({ context }) => db.orders.byUser(context.session.userId));
```

| Need                                     | Use                                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| authN/authZ on data                      | `.middleware([authMw])` on the serverFn (the data boundary)                        |
| input coercion on middleware             | `.validator(zodValidator(schema))` (function middleware only)                      |
| per-call header/fetch tweak              | `.client(({ next }) => next({ headers, sendContext }))` or call-site `{ headers }` |
| cross-cutting (CSRF, logging, requestId) | global `requestMiddleware` / `functionMiddleware` in `src/start.ts`                |
| route UX guard/redirect                  | route `beforeLoad` (NOT security)                                                  |

- Types: `request` (all SSR/serverFn requests) vs `function` (`type: 'function'`, serverFn-only).
- `beforeLoad` is UI gating only — re-authorize inside each serverFn. `sendContext` is opt-in both directions and must be re-validated (shape ≠ authZ).
- Session: `useSession({ name, password: process.env.SESSION_SECRET!, cookie: { httpOnly: true, secure: prod, sameSite: 'lax', maxAge: 60 * 60 * 24 * 7 } })`. Store id/role only, `update()` on login, `clear()` on logout, rotate on role change. Derive user from session, never client `userId`; never select `passwordHash`; `getCurrentUser` returns `null` when optional, `throw redirect` when required.
- CSRF: POST-only mutations (GET replayable via `<img>`), `sameSite: 'lax'`, OAuth `state = crypto.randomUUID()` verified on callback.

## 6. SSR, prerender, API routes, deploy

```tsx
export const Route = createFileRoute("/posts/$id")({
  ssr: true, // default: SEO/FCP · 'data-only': loader server + component client · false: all client
});
```

- Inheritance only gets more restrictive; functional `ssr: ({ params, search }) => ...` is server-only. Root `ssr: false` still needs `shellComponent` (`<html><HeadContent/><body>{children}<Scripts/>`). Global off: `createStart(() => ({ defaultSsr: false }))`.
- Don't disable SSR globally for one hydration bug — scope to route.
- Prerender/ISR: `tanstackStart({ prerender: { enabled: true, crawlLinks: true, filter: ({ path }) => !path.startsWith('/app') } })`. ISR = `Cache-Control` header, no framework API: `public, s-maxage=300, stale-while-revalidate=600`; user data `private, no-store`. On-demand: `POST /api/revalidate { secret, path }`.
- API routes (external consumers, webhooks, non-JSON only — internal RPC uses serverFns):

```ts
export const Route = createFileRoute("/api/users")({
  server: {
    middleware: [apiKeyMw],
    handlers: {
      GET: async ({ request }) =>
        Response.json(await db.users.findMany(), {
          headers: { "Cache-Control": "public, max-age=60" },
        }),
      POST: async ({ request }) => {
        const p = schema.safeParse(await request.json());
        if (!p.success) return Response.json({ error: p.error.flatten() }, { status: 400 });
        return Response.json(await db.users.create({ data: p.data }), { status: 201 });
      },
    },
  },
});
// webhook: const raw = await request.text(); stripe.webhooks.constructEvent(raw, sig, secret)
```

- Deploy via `vite.config.ts` (`tanstackStart()` before `viteReact()`; `app.config.ts` is legacy): `cloudflare()` + `wrangler.jsonc` · `@netlify/vite-plugin-tanstack-start` · nitro/vite preset (`node-server`/`vercel`/`netlify`/`cloudflare-pages`/`aws-lambda`/`deno-server`/`bun`). Verify: `vite build && vite preview`.

## 7. Validation: search vs path params

```tsx
// Zod v4: pass the schema directly (Standard Schema — no adapter; the adapter
// peer-deps zod v3 and won't install beside v4). Zod v3: wrap with
// zodValidator() from @tanstack/zod-adapter.
export const Route = createFileRoute("/shop/")({
  validateSearch: z.object({ page: z.number().default(1).catch(1) }),
  // .default() = Link/navigate search optional (fills when absent);
  // .catch() = invalid values fall back at runtime instead of throwing.
  loaderDeps: ({ search: { page } }) => ({ page }),
  loader: ({ deps }) => fetchProducts(deps),
  params: { parse: (p) => ({ id: Number(p.id) }), stringify: (p) => ({ id: String(p.id) }) },
});
```

| Layer                             | Validates                                              | Use                             |
| --------------------------------- | ------------------------------------------------------ | ------------------------------- |
| `validateSearch` / `params.parse` | URL shape (client-controllable)                        | always for consumed search/path |
| `beforeLoad`                      | access/context (`return { user }`, `throw redirect()`) | guards                          |
| `loader`                          | data via `deps`/`params`/`context`                     | reads via serverFn              |
| serverFn `.validator()`           | RPC payload + authZ                                    | trust boundary                  |

- `loaderDeps` pure/side-effect-free. Don't return whole `search`, don't read `search` in loader. `parse` returning `false` falls through (numeric `$postId` vs `$slug`).
- Inheritance: child reads parent search via `useSearch({ from: '/posts' })`; root globals via `useSearch({ from: '__root__' })`. Updates preserve it: `<Link to="." search={prev => ({ ...prev, tab: 'x' })}>`, `navigate({ search: prev => ({ ...prev, page: 1 }) })` (reset pagination on filter change).
- Middleware: `search: { middlewares: [retainSearchParams(['locale'])] }` (root), `stripSearchParams({ page: 1 })` (route), custom `({ search, next }) => next(search)`.
- Global codec: `createRouter({ search: { serialize: s => JSURL.stringify(s), parse: s => JSURL.parse(s) || {} } })` (`strict: true` optional).
- Link/navigate/redirect search is required unless every field has `.default()` (v4) — `.catch()` alone keeps it required. Then pass explicit `search` at every site, or functional updates. (v3: `fallback().default()` via adapter.)
- Params with a default: prefer `.default(x).catch(x)` so consumers get a definite type; `.optional().catch()` leaves `undefined` in the type and forces `?? x` at every read.

Path vs search:

|          | Path (`/posts/$postId`)       | Search (`/posts?page=2`)       |
| -------- | ----------------------------- | ------------------------------ |
| Meaning  | resource identity, hierarchy  | view/filter/sort/pagination    |
| Cache    | automatic (pathname key)      | only if listed in `loaderDeps` |
| Required | required (`{-$opt}` optional) | optional with schema defaults  |

Same view different entity → path param; same entity different presentation → search param.

- Out-of-range pages (offset/page pagination): clamp in the loader from the list's pagination metadata and `throw redirect()` with the corrected `page`; don't clamp in `queryFn`. If the API echoes the requested page and returns an empty page, the orphaned cache entry is acceptable; the redirect re-runs the loader.

## 8. File routing + typed access

| Pattern                                        | Meaning                                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `__root.tsx`                                   | required root, `createRootRouteWithContext`, never splits; must render `<Outlet/>`                                       |
| `_name.tsx`                                    | pathless layout (auth shells), no URL segment, no dynamic segments; can define `beforeLoad/loader/validateSearch`        |
| `(group)/`                                     | organizational only, excluded from URL                                                                                   |
| `-` prefix                                     | excluded from route tree (route-private helpers)                                                                         |
| `posts.$postId.tsx` / `posts.$postId.edit.tsx` | `/posts/:postId` (+ `/edit`) without directories                                                                         |
| `$.tsx` catch-all (`_splat`) / `index.tsx`     | unknown paths / exact parent URL                                                                                         |
| `route.tsx`                                    | directory layout; `route.lazy.tsx` / `createLazyFileRoute` splits only `component/pending/error/notFound` — loader stays |

`routeTree.gen.ts` never hand-edited. Standalone Router: `tanstackRouter({ autoCodeSplitting: true })` (bundler plugin only, not CLI). **Start enables it by default** — the option is intentionally omitted from `tanstackStart()`'s schema; nothing to configure. Either way: never `export` helpers from route files (kills splitting). Match precedence: index > static > dynamic > splat. Virtual route: `.lazy.tsx` alone with no main file (main needed only for loader/beforeLoad/validation).

```tsx
// typed access — in-file first, from-form in shared code
const { postId } = Route.useParams();
const { page } = Route.useSearch();
const p = useParams({ from: "/posts/$postId" }); // exact, not union
const r = getRouteApi("/posts/$postId");
r.useLoaderData(); // avoids import cycle in .lazy.tsx
const loose = useParams({ strict: false }); // cross-route shared components only
// hooks: useSearch/useLoaderData/useRouteContext/useRouterState/useLocation/useMatches/useMatch/useLinkProps/useMatchRoute
// head: description + OG tags only matter on public/crawlable pages (unfurlers
// fetch without auth and hit the login wall) — authed dashboards need just title.
head: ({ loaderData }) => ({ meta: [{ title: loaderData.title }] });
```

## 9. Navigation: Link, navigate, preload, masks, blocker

```tsx
<Link
  to="/posts/$postId"
  params={{ postId }}
  search={(prev) => ({ ...prev, tab: "c" })}
  preload="intent"
  preloadDelay={100}
  hash="section"
  activeOptions={{ exact: true }}
  activeProps={{ className: "active", "aria-current": "page" }}
/>;
// CSS-only: a[data-status='active']{...} · render-prop: <Link>{({ isActive }) => ...}</Link>
const navigate = Route.useNavigate(); // or useNavigate({ from: '/posts/new' }) — from at hook level
navigate({
  to: "..",
  search: (prev) => ({ ...prev, page: 2 }),
  replace: true,
  resetScroll: true,
  viewTransition: true,
});
router.history.back(); // history: back()/forward()
```

- `<Link>` over `useNavigate` for clicks (real `<a>`: cmd-click/SEO/a11y). Never interpolate URLs — use `params/search/hash` opts. Never `router.navigate()` in components; `<Navigate/>` only for immediate mount redirect.
- Relative: `from="/posts/$postId" to="."` current, `".."` first parent. Per-route `preload: false` for sensitive/heavy.
- Strategies: `intent` (hover/focus, default) · `render` (mount, critical next) · `viewport` (below-fold/mobile) · `false` (heavy-rare). Manual: `router.preloadRoute({ to: '/wizard/step-3' })` (predictive), `router.loadRouteChunk(router.routesByPath['/dashboard'])` (JS only, try/catch).
- Cache: `preloadStaleTime` 30s (preload freshness) vs `staleTime` 0 (nav freshness) vs `gcTime` 30min. Per-route overrides (`/live-feed` 5s/0, `/about` 60s/Infinity).
- Masks (modal URLs): `<Link to="/posts/$postId" params mask={{ to: '/posts', search: { modal: postId } }} />` — unmask = same navigate without mask + `replace: true`.
- Unsaved changes: `const { proceed, reset, status } = useBlocker({ shouldBlockFn: () => isDirty, withResolver: true })`.
- Scroll: `createRouter({ scrollRestoration: true })` only. `<ScrollRestoration />` is deprecated (use the router option); per-route `scrollRestoration: true` still works for overrides.
- Not-found: `throw notFound()` / `throw notFound({ data })` (read via `Route.useMatch().data`, see §2 error rules); truly-unknown: `createFileRoute('/$')`; global `defaultNotFoundComponent`.

## 10. Huge-project structure

```
src/
  routes/__root.tsx _authed.tsx _authed.invoices.$id.tsx  # thin ≤30 lines: schema + loaderDeps + loader + re-export
  routes/-components/
  features/invoices/api/invoices.queries.ts               # queryOptions factories
  features/invoices/api/invoices.server.ts                # serverFns
  features/invoices/InvoicePage.tsx components/
  components/ui/ lib/ hooks/ server/ (db, auth)
```

- Colocate `queryOptions` + `queryFn` per feature; fuzzy-invalidate via base key.
- Component homes (one per UI, no splits): route-private UI → `routes/.../-components/` (dash-excluded) or `components/<feature>/` (TanStarter convention: `components/auth`, `components/dashboard` — no `feature-` prefix); shared primitives → package (`@emed/ui`); app-composed blocks → `apps/coverage-web/components/` (shadcn monorepo rule).
- DI: `createRootRouteWithContext<{ queryClient; auth }>`; extend via `beforeLoad` return; no hooks in `beforeLoad` — live values via `<RouterProvider router context={{ v }} />`; `router.invalidate()` on context change. `throw notFound()` in `beforeLoad` always hits root handler.
- Auth guard = pathless `_authed.tsx` `beforeLoad` → `throw redirect(...)`, plus per-serverFn `.middleware([auth])`.
- BFF: one serverFn aggregates (`Promise.all` in handler) → one round-trip, one `queryOptions`.
- Monorepo: `apps/coverage-web` + `packages/ui|backend|tsconfig`.

## 11. Query extras (keys, fetching, infinite, perf)

```ts
// keys: array + serializable (date.toISOString, never fn/Map/Set/Symbol); {b:2,a:1}=={a:1,b:2}
queryKey: ["todos"]; // never 'todos'; invalidateQueries({ queryKey: ['todos'] }) prefix-matches
// merged factory: key-only levels for invalidation, queryOptions where read
export const todoQueries = {
  all: () => ["todos"] as const,
  lists: () => [...todoQueries.all(), "list"] as const,
  list: (filters: string) =>
    queryOptions({
      queryKey: [...todoQueries.lists(), filters],
      queryFn: () => fetchTodos(filters),
    }),
  details: () => [...todoQueries.all(), "detail"] as const,
  detail: (id: number) =>
    queryOptions({
      queryKey: [...todoQueries.details(), id],
      queryFn: () => fetchTodo(id),
      staleTime: 5_000,
    }),
};
invalidateQueries({ queryKey: ["user", "profile"], exact: true });
invalidateQueries({ predicate: (q) => q.queryKey[0] === "todos" && q.state.data?.userId === cur });
// hybrid: setQueryData(['todos','list'], ...) + invalidateQueries({ queryKey: ['todos','count'] })
setQueryDefaults(["todos"], { staleTime: 10_000 });
```

```tsx
useQuery({ queryKey: ['products', page], queryFn: () => fetchProducts(page),
  placeholderData: keepPreviousData }) // isPlaceholderData → dim + disable
// cache-seeded placeholder: placeholderData: () => qc.getQueryData(['users'])?.find(u => u.id === id)
// initialData = fresh cache-level (seed detail from list + initialDataUpdatedAt); placeholderData = observer-level, never cached
useQueries({ queries: ids.map(id => ({ queryKey: ['user', id], queryFn: () => fetchUser(id) })),
  combine: r => ({ data: r.map(x => x.data), pending: r.some(x => x.isPending) }) })
useSuspenseQueries({ queries: [...] }) // parallel suspense
useQuery({ ..., enabled: !!user.data }) // dependent query
// status: isLoading/isFetching/isPending/status/fetchStatus/isStale/dataUpdatedAt/refetch
// options: refetchInterval/InBackground/OnMount/OnWindowFocus/OnReconnect, select, meta
const { data } = useQuery({ queryKey: ['todos'], queryFn: fetchTodos }) // destructure only rendered fields (tracked props)
```

- `useQueries` does not throw for individual results. Inspect each result's `isError`/`data`; don't map missing data to an empty state. If any failure should fail the page, aggregate and throw explicitly (or use `useSuspenseQueries`). For N per-row requests, prefer a batch endpoint or summary fields in the list response.
- Cancellation: `queryFn: ({ signal }) => fetch(url, { signal })` — serverFn calls take it too (`fn({ data, signal })`), axios ≥0.22 takes it per request the same way. Nothing auto-attaches it: an unforwarded request keeps consuming bandwidth while Query only reverts state. Auto-cancel on key-change/unmount; `await cancelQueries()` mandatory before optimistic; manual `queryClient.cancelQueries({ queryKey })`.
- Offline: `networkMode: 'online'` default (pauses, `fetchStatus === 'paused'` → banner); `'always'` runs offline; paused mutations via `useMutationState(...).filter(m => m.state.isPaused)`.
- Infinite (v5 requires `initialPageParam`): `getNextPageParam/getPreviousPageParam`, `maxPages` needs previous-param fn; guard `disabled={!hasNextPage || isFetching}`; `isFetchingNextPage` = page-fetch only. Prefer cursors over offsets for live data; render `data.pages.flatMap(p => p.items)`. Hover: `onMouseEnter={() => { void qc.query({ queryKey, queryFn, staleTime: 5000 }).catch(() => undefined); }}`; `void qc.infiniteQuery({ queryKey, queryFn, initialPageParam: 0 }).catch(() => undefined)`.
- staleTime by data kind: prefs/config `3_600_000` (1h) · catalog `300_000` (5m) · live feed `0` + `refetchInterval: 30_000`.
- Structural sharing default `true` (JSON-only; custom fn for Map/Set/Date/class; unchanged refs safe in effect deps).
- Pitfalls: `staleTime > gcTime` = GC'd while "fresh"; retry only transport errors (no `status`) and 5xx — `retry: (n, e) => { const s = e.response?.status ?? e.status; return n < 3 && (s == null || s >= 500); }`. 4xx and application-level failures are final. Disable retries on the server (`environmentManager.isServer()`); `retryDelay: i => Math.min(1000 * 2 ** i, 30000)`; mutations 0. Axios: status lives at `e.response?.status` — use `const s = e.response?.status ?? e.status` in `retry`/`throwOnError`.
- Axios instance (auth + base URL in one place, alternative to per-call headers):

```ts
export const api = axios.create({ baseURL: "/api", withCredentials: true });
api.interceptors.request.use(async (c) => {
  c.headers.Authorization = `Bearer ${await getToken()}`;
  return c;
});
api.interceptors.response.use(undefined, (e) =>
  e.response?.status === 401 ? (clearAuth(), Promise.reject(e)) : Promise.reject(e),
);
// usage: queryFn: ({ signal }) => api.get('/posts', { params: { page }, signal }).then(r => r.data)
```

- Envelope APIs: normalize once at the client boundary. If the API can return HTTP 2xx with an application-level failure flag, reject it there; also reject 4xx/5xx. Attach transport and structured error metadata (`status`, error code, field errors) to one normalized error. Keep the parser success-only and unwrap the payload once (plus any concurrency metadata); don't repeat envelope checks in every endpoint. Map field errors to forms at the UI boundary; keep a human message for toasts.
- Persist: `persistQueryClient({ queryClient, persister: createSyncStoragePersister({ storage: localStorage }), maxAge: 86400000 })` needs `gcTime: 24h + staleTime: 5m`; exclude sessions via `shouldDehydrateQuery`.

## 12. Mutations (full lifecycle)

```tsx
const qc = useQueryClient();
const todosKey = ["todos", "list"] as const;
const { mutate, mutateAsync, isPending, variables, reset } = useMutation({
  // isPending, not isLoading (v5)
  mutationKey: ["create-todo"], // enables useMutationState cross-component
  mutationFn: (v) => createFn({ data: v }),
  onMutate: async (v) => {
    await qc.cancelQueries({ queryKey: todosKey });
    const prev = qc.getQueryData(todosKey);
    qc.setQueryData(todosKey, (o = []) => [...o, v]);
    return { prev };
  },
  onError: (e, v, ctx) => qc.setQueryData(todosKey, ctx.prev), // hook onError = every call; mutate-call onError = last only
  onSettled: () => qc.invalidateQueries({ queryKey: todosKey }), // always; return invalidate promise to hold pending
});
```

- Prefer invalidation over `setQueryData` unless the mutation response is complete. Invalidation fuzzy-matches keys: only **active** queries refetch, the rest are marked stale (cheap — this is why invalidate-everything is viable). Direct updates duplicate backend logic (sorted lists, filters) and rot; optimistic UI re-creates server filtering/sorting on the client. Optimistic only for high-confidence, instant-feedback cases (toggles) — never forms/dialogs/redirects (impossible to undo well).
- `useMutation` is imperative (never auto-runs) and instances don't share state — share via `mutationKey` + `useMutationState`. Mutations take a **single** variables argument — pass an object for multiples.
- `mutate` (fire-forget, errors swallowed) > `mutateAsync` (unhandled rejection risk without try/catch). `mutateAsync` only when you need the Promise itself (concurrent `Promise.all`, dependent chains).
- Callback split (ordering + unmount): hook callbacks fire first; `mutate`-call callbacks **never fire if the component unmounted**. Logic (invalidation) in hook callbacks, UI (redirects/toasts) in `mutate` callbacks. Return the invalidate promise to hold `pending`; `cancelRefetch: false` picks up the already in-flight refetch instead of firing a duplicate.
- Global auto-invalidate (5 lines, then scope down, not up):

```tsx
new QueryClient({
  mutationCache: new MutationCache({ onSuccess: () => queryClient.invalidateQueries() }),
});
// scope: mutationKey: ['issues'] → invalidate that key · meta: { invalidates: [['issues']] } via matchQuery predicate · 'static' staleTime opts out of invalidation
declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { invalidates?: Array<QueryKey> };
  }
}
```

- Concurrent optimistic guard: a focus-triggered refetch racing your optimistic write causes flicker — `cancelQueries` in `onMutate` closes it, except when a second mutation starts mid-first (nothing to cancel; first `onSettled` reverts the second). Guard it imperatively (`useIsMutating()` goes stale in closures):

```tsx
onSettled: () => {
  if (queryClient.isMutating({ mutationKey: ["items"] }) === 1)
    queryClient.invalidateQueries({ queryKey });
};
// === 1 because your own mutation still counts as in-flight inside onSettled
```

- `invalidateQueries` = Query cache; `router.invalidate()` = Router loader data/context — both only if mutation affects both. A loader that only warms Query (`queryClient.query` with no returned data) is not Router-owned; `invalidateQueries` alone is enough. Add `router.invalidate()` when a loader returns data read via `useLoaderData`, or the mutation changes route context/auth.
- Errors: `throwOnError: e => (e.response?.status ?? e.status) >= 500` (axios-safe) → per-route boundary (`<ErrorBoundary><Suspense>` wrapper); global toast via `QueryCache({ onError })` only when `data !== undefined` — global fires once per request, per-observer handlers would toast once per component; use a stable toast `id` to dedupe; retry via `useQueryErrorResetBoundary().reset()` + `router.invalidate()`.
- Non-suspense `useQuery` initial/background split: `throwOnError: (_e, q) => q.state.data === undefined` sends first-load failures to the route boundary; background refetch failures keep stale data and surface via the global toast. Pair with `QueryCache.onError` gated on `data !== undefined` to avoid double-toasting.
- v5 removed `onError`/`onSuccess` from `useQuery` — errors surface via the `error` field, cache callbacks, or `throwOnError` only. And `fetch` never rejects on 4xx/5xx: throw on `!res.ok` inside `queryFn` yourself (axios and serverFn transports already throw).
- Every mutation handles failure: 2xx success (incl. 201/202) → `onSuccess`; transport failures and any application-level failure rejected by the client reach `onError`/`isError`. HTTP transports: switch status — 401 → sign out + login redirect; 403 → toast; 404 → refresh/notFound; 409 → conflict message; 500+ → generic + log. ServerFn transport carries no status — branch on `error.message`/codes instead.

## 13. Don't list

Don't: module-scope `QueryClient` · `useLoaderData` for Query data · raw serverFn in `queryFn` · secrets in loaders/keys · `GET` mutations · `beforeLoad`-only auth · whole-`search` in `loaderDeps` · `search` read directly in loader · dynamic import of serverFns · closing over client vars in serverFn · spreading raw `data` into DB · global `ssr: false` for one hydration bug · `sort()` on props (use `toSorted()`) · `useQuery` for SSR-critical HTML · `...rest` destructure of `useQuery` (breaks tracked props) · `gcTime: 0` on server (min 2s) · non-serializable queryKeys · interpolating URLs instead of `params`/`search` opts · `router.navigate()` in components · retrying 4xx or application-level failures · treating `useQueries` missing data as empty.

## Sources

- Docs: `tanstack.com/{router,start,query}/latest` — Router `integrations/query`, `guide/external-data-loading`, `guide/code-splitting`; Start `guide/tanstack-query`, `guide/server-functions`, `guide/middleware`, `guide/selective-ssr`; Query `guides/ssr`, `guides/query-options`.
- TkDodo: `tkdodo.eu/blog/{tan-stack-router-and-query, reliable-query-prefetching-with-tanstack-router, the-beauty-of-tan-stack-router, context-inheritance-in-tan-stack-router, practical-react-query, effective-react-query-keys, the-query-options-api, mastering-mutations-in-react-query, automatic-query-invalidation-after-mutations, concurrent-optimistic-updates-in-react-query}`.
- Skills merged: `deckardger/tanstack-agent-skills` (`tanstack-router` 36 rules, `tanstack-start` 32, `tanstack-query` 32+, `tanstack-integration` 13) · `tanstack-skills/tanstack-skills` (`tanstack-router`, `tanstack-start`, `tanstack-query` API refs).
- Codebases: `TanStack/router/examples`, `Kiranism/tanstack-start-dashboard`, `dung204/tanstack-start-starter-template`, `daveyplate/better-auth-tanstack-starter`.
