# WB Media Downloader

**English** · [Русская версия](README.ru.md)

A static web app: enter a Wildberries Article (or a product link) and download that Product's Photos as a ZIP and its Video as an MP4. No backend and no proxy (see [ADR 0001](docs/adr/0001-product-data-from-cdn-not-wb-api.md)). Domain terms are in [GLOSSARY.md](GLOSSARY.md); the original investigation is in [docs/research/wb-media-download.md](docs/research/wb-media-download.md).

Stack: Vite, React, TypeScript (strict), Mantine, TanStack Query, Vitest.

- [How media is fetched](#how-media-is-fetched)
- [Limitations we ran into](#limitations-we-ran-into)
- [What's left for production](#whats-left-for-production)
- [Getting started](#getting-started)
- [Project structure](#project-structure)

## How media is fetched

**Approach: read everything straight from the WB CDN in the browser.** No backend, no proxy, no WB product API.

### Why this approach

- **CORS allows it.** Upstreams, `card.json`, images, playlists and video segments all answer with `Access-Control-Allow-Origin: *`, so the browser can `fetch()` them directly. That's what makes a ZIP and an MP4 possible without a server.
- **The WB product API isn't usable.** `wildberries.ru/__internal/card/cards/v4/detail` returned 403 every time, even from a real browser tab that had passed WB's bot check. `card.json` on the CDN has everything we need instead.
- **A static app is the simplest thing that works.** It deploys to any static host, has nothing to keep running, and needs no secrets.

### The flow

1. **Hosts.** The CDN host table comes from the live `cdn.wbbasket.ru/api/v3/upstreams` (`origin` group) and is cached for the session. Basket ranges are **never hardcoded**: they shift over time (Article `2400000021` moved from `basket-60` to `basket-59` between our research and the recorded sample).
   - Photos: `mediabasket_route_map`, `vol = floor(Article / 1e5)`.
   - Video: `videonme_route_map`, `vol = Article % 144`.
2. **Product data.** `…/info/ru/card.json` on the photo host gives the name, `media.photo_count`, `media.has_video` and `media.best_qualities_photos`. Cached for 5 minutes per Article.
3. **Photos → ZIP.**
   - The modal shows small `c246x328` previews; the ZIP gets `hq` (1800×2400) for Photos listed in `best_qualities_photos` and `big` (900×1200) for the rest.
   - Photos are fetched in parallel with retries (300 ms, then 1 s). If one Photo fails all retries, the whole download is aborted, so no partial ZIP is ever saved.
   - The ZIP is built with **fflate** at compression level 0: WebP is already compressed (compressing 20 real photos saved 0.14%), and fflate is ~5 KB gzipped against ~30 KB for JSZip.
4. **Video → MP4.**
   - The Video is HLS: one `index.m3u8` playlist with unencrypted MPEG-TS segments (H.264, AAC when there is sound).
   - Segments are downloaded with the same retries, then remuxed into MP4 with **mux.js** (~20 KB gzipped, a 7 MB Video in ~110 ms). We chose it over **ffmpeg.wasm**, which produces a clean MP4 but downloads ~10 MB and has a GPL-licensed core.
   - mux.js leaves the duration "unknown", so desktop players showed no length and couldn't seek. `shared/lib/mp4` measures each track's real length from its samples and writes it into `mvhd`, `tkhd`, `mdhd` and a new `mvex/mehd`.
5. **One download at a time.** Photos and Video share one download controller (progress, cancel, save), so the two buttons lock each other. Closing the modal cancels the download and nothing is saved.

## Limitations we ran into

**The CDN**
- **The CDN layout is undocumented.** Only the host table is fetched live; URL patterns, `card.json` fields and folder names could change without notice.
- **The reference helpers didn't match reality.** The types in the gist we started from describe route maps that don't exist and miss entry kinds that do. We validate the real upstreams response instead.
- **Regional CDN hosts are unused.** The `recommend` group (geo hosts) has no documented selection rule, so we use `origin` only.
- **Photos are WebP only** (every `.jpg` URL returned 404), and `hq` exists only for some Photos.
- **`card.json` quirks:** `has_video` is missing rather than `false` when there's no Video, and some Products have an empty `media` (zero Photos).
- **Article numbers go above 2³¹**, so the code avoids 32-bit integer tricks.

**The Video**
- **No quality choice.** Each Product has one playlist, always in a folder named `1440p`, whatever the real resolution (we saw 720×720 to 1080×1440). The code still falls back to lower folders on a 4xx.
- **Some Videos have no sound.** Two of the four we sampled had no audio track; the MP4 is built with whatever tracks exist.
- **Unsupported playlists:** `#EXT-X-BYTERANGE` and `#EXT-X-DISCONTINUITY` are rejected with «Видео недоступно» rather than producing a corrupt file.
- **Length can differ from WB's player by a fraction of a second.** We take the longest track measured from the samples; WB's player sums the playlist. Players also round differently (28.6 s may show as 0:28 in one and 0:29 in another).
- **The MP4 isn't interleaved.** Each track is one `moof` + `mdat`, so one track's data comes entirely before the other's. Fine for short product Videos; not ideal for long ones.

**Tooling**
- **mux.js** hasn't had a release since 2023 and ships no TypeScript types; we wrote `mux.js.d.ts` by hand.
- **TypeScript 7** has no compiler API yet, so typescript-eslint isn't an option; linting uses **Oxlint** (no explicit `any`) and **Steiger** (FSD layers).
- **Safari wasn't tested** (no Mac). Chrome, Firefox and Windows Media Player / VLC were checked by hand.

## What's left for production

**Video**
- **Stream segments into mux.js as they arrive** instead of holding them all until the end. Today peak memory is roughly 3–4× the Video size, and all parsing happens in one main-thread block.
- **Save via a stream** (File System Access API where available) instead of building the whole file as a `Blob` — matters for long Videos and on mobile.
- **Move remuxing (and zipping) to a Web Worker** if profiling shows UI jank on slow devices.
- **Interleave audio and video in `mdat`** for longer Videos.
- **Replace or vendor mux.js**: it's unmaintained. Options are a small in-house TS→MP4 remuxer for this narrow case, or lazy-loading ffmpeg.wasm only on click (with its licence reviewed).
- **Preserve the original A/V start offset** instead of starting both tracks at 0, to match the source length exactly.
- **Test Safari and iOS**, including `Blob` size limits and download behaviour there.

**Resilience**
- **Contract checks against the live CDN** (a scheduled job that resolves a few known Articles and validates `upstreams`, `card.json` and a playlist), so a silent CDN change is noticed before users notice it.
- **Error reporting** (e.g. Sentry) with the failing URL and status, since most failures will come from the CDN, not the code.
- **A fallback proxy** ready to switch on if the CDN ever drops `Access-Control-Allow-Origin: *`.
- **Geo-CDN hosts** (`recommend` group) once their selection rule is known.
- **Limit parallel Photo downloads** (e.g. 6 at a time) to be gentle on the CDN and the browser.
- **End-to-end tests** (Playwright) for the full flow: lookup, ZIP, MP4.

**UX**
- Selection counter in the photo modal, e.g. «12 из 20 выбрано».
- Text progress next to the bar, e.g. «Фото 7/18», «Сегмент видео 3/4».
- Product summary (name, first Photo) on the page before opening the modal.

## Getting started

Requires Node.js 22.12+ or 24+.

```sh
npm install
```

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload. |
| `npm run build` | Type-check, then build a static bundle into `dist/`. |
| `npm run preview` | Serve the built `dist/` locally. |
| `npm run typecheck` | Strict type-check only (`noImplicitAny` and friends are on). |
| `npm run lint` | Oxlint (no explicit `any`) and Steiger (FSD layer rules). |
| `npm test` | Run the Vitest suite once (`npm run test:watch` to watch). |

Type-checking uses two configs. `tsconfig.app.json` covers `src/` with browser types only, so using `process` or `describe` there is a type error. `tsconfig.node.json` covers `vite.config.ts`, `vitest.setup.ts`, the tests and shared test helpers (`*.test-utils.ts`).

The bundle uses relative asset URLs, so `dist/` works from any static host and any sub-path, with no special headers and no proxy.

## Project structure

The code follows [Feature-Sliced Design](https://feature-sliced.design/). Layers in `src/`, from top to bottom; a layer may import only from layers below it (`npm run lint` checks this):

| Layer | Holds |
|---|---|
| `app/` | Entry point, providers (Mantine, TanStack Query), global styles. |
| `pages/` | Full pages. Currently only `home`. It also holds code only it uses: the Article lookup form and the Photo modal. |
| `widgets/` | Large self-contained UI blocks composed from features and entities. |
| `features/` | User actions. `features/download-photos`: fetching the selected Photos into the ZIP. `features/download-video`: fetching the Video's segments and converting them to an MP4. Each download kind is a separate slice on purpose, though `pages/home` is its only consumer: it is a user action with its own model. Steiger's `insignificant-slice` rule is off for `features/download-*` only. |
| `entities/` | Domain objects. `entities/product`: the Product and Photo model and the CDN queries (`productQuery`, `upstreamsQuery`). |
| `shared/` | Domain-agnostic code: UI kit, API clients (WB goes in `shared/api/wb`). `shared/lib/download` runs one download at a time (progress, cancel, save); every download feature hands it a `DownloadTask`. `shared/lib/retry` retries a failed request twice, after 300 ms and then 1 s. `shared/lib/mp4` remuxes MPEG-TS into MP4 with mux.js and writes the duration measured from the samples into its headers (`mvhd`, `tkhd`, `mdhd`, `mvex/mehd`). |

`ArticleId` lives in `shared/lib/article` on purpose: `shared/api/wb` needs it, and `shared` can't import from `entities`.

Import across slices through each slice's `index.ts` using the `@/` alias (`@/pages/home`).
