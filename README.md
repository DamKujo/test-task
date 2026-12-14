<img src="assets/icon.svg" width="64" height="64" alt="">

# WB Media Downloader

A static web app: enter a Wildberries Article and download that Product's Photos as a ZIP and its Video as an MP4. No backend and no proxy (see [ADR 0001](docs/adr/0001-product-data-from-cdn-not-wb-api.md)). Domain terms are in [GLOSSARY.md](GLOSSARY.md).

Stack: Vite, React, TypeScript (strict), Mantine, TanStack Query, Vitest.

## Getting started

Requires Node.js 22.12+ or 24+.

```sh
npm install
```

| Command             | What it does                                                 |
| ------------------- | ------------------------------------------------------------ |
| `npm run dev`       | Start the dev server with hot reload.                        |
| `npm run build`     | Type-check, then build a static bundle into `dist/`.         |
| `npm run preview`   | Serve the built `dist/` locally.                             |
| `npm run typecheck` | Strict type-check only (`noImplicitAny` and friends are on). |
| `npm run lint`      | Oxlint (no explicit `any`) and Steiger (FSD layer rules).    |
| `npm test`          | Run the Vitest suite once (`npm run test:watch` to watch).   |

Type-checking uses two configs. `tsconfig.app.json` covers `src/` with browser types only, so using `process` or `describe` there is a type error. `tsconfig.node.json` covers `vite.config.ts`, `vitest.setup.ts`, the tests and shared test helpers (`*.test-utils.ts`).

The bundle uses relative asset URLs, so `dist/` works from any static host and any sub-path, with no special headers and no proxy.

## Project structure

The code follows [Feature-Sliced Design](https://feature-sliced.design/). Layers in `src/`, from top to bottom; a layer may import only from layers below it (`npm run lint` checks this):

| Layer       | Holds                                                                    |
| ----------- | ------------------------------------------------------------------------ |
| `app/`      | Entry point, providers (Mantine, TanStack Query), global styles.         |
| `pages/`    | Full pages. Currently only `home`. It also holds code only it uses: the Article lookup form and the Photo modal. |
| `widgets/`  | Large self-contained UI blocks composed from features and entities.      |
| `features/` | User actions. `features/download-photos`: fetching the selected Photos into the ZIP. `features/download-video`: fetching the Video's segments and converting them to an MP4. Each download kind (`download-photos`, `download-video`) is a separate slice on purpose, though `pages/home` is its only consumer: it is a user action with its own model. Steiger's `insignificant-slice` rule is off for `features/download-*` only. |
| `entities/` | Domain objects. `entities/product`: the Product and Photo model and the CDN queries (`productQuery`, `upstreamsQuery`). |
| `shared/`   | Domain-agnostic code: UI kit, API clients (WB goes in `shared/api/wb`). `shared/lib/download` runs one download at a time (progress, cancel, save); every download feature hands it a `DownloadTask`. `shared/lib/retry` retries a failed request twice, after 300 ms and then 1 s. `shared/lib/mp4` remuxes MPEG-TS into MP4 with mux.js and writes the duration measured from the samples into its headers (`mvhd`, `tkhd`, `mdhd`, `mvex/mehd`). |

`ArticleId` lives in `shared/lib/article` on purpose: `shared/api/wb` needs it, and `shared` can't import from `entities`.

Import across slices through each slice's `index.ts` using the `@/` alias (`@/pages/home`).

## Future improvements

Ideas discussed while designing the app and deliberately left out of the first version:

- **Selection counter** in the photo modal, e.g. "12 из 20 выбрано".
- **Text progress** next to the progress bar, e.g. "Фото 7/18", "Сегмент видео 3/4".
- **Limit parallel photo downloads** (e.g. at most 6 at a time) to be gentle on the CDN and the browser.
- **Product summary on the page** (name, first Photo as a thumbnail) before opening the modal.
- **Web Worker** for video conversion and zipping, if profiling ever shows UI jank.
- **Stream segments into mux.js** as they arrive (push each one, then only `flush()` when converting) instead of holding every segment until the end. That would cut peak memory from roughly 3–4× the Video size and spread the parsing out over the download.
- **Geo-CDN hosts** (`recommend` group in upstreams) once their host-selection rule is known.
