# Research: downloading Wildberries product photos (ZIP) and video (MP4) in the browser

Date: 2026-12-08. Every claim below comes from a real request made that day (curl from a desktop
Windows machine, or Node 24 `fetch`), from library source code or package files installed from npm,
or from WB's own public frontend bundle. Anything not checked with a real request is marked
**UNVERIFIED**.

Abbreviations: `nm` = nmId (product article number), `B(nm)` = the product's basket base URL, `V(nm)` = the product's video base URL. Both are defined in Q1.

## TL;DR / recommendations

1. **No backend or proxy is needed.** Everything the app needs is served with `Access-Control-Allow-Origin: *`: the upstreams config, the per-product `card.json`, the images, the HLS playlists and the HLS segments. Preflights return 204. The only CORS-hostile thing is the `wildberries.ru` card API, and the app does not need it.
2. **Data source: the basket-hosted `card.json`, not the wildberries.ru card API.**
   - `GET B(nm)/info/ru/card.json` → `media: { photo_count, has_video?, best_qualities_photos? }`.
   - `www.wildberries.ru/__internal/(u-)card/cards/v4/detail` returns **403** to anything that is not WB's own page script: curl, and even a same-origin `fetch()` from inside a real browser tab that had already passed the anti-bot challenge. Don't use it.
3. **Host resolution: use `upstreams.origin.*_route_map`**. Those entries use `method: "range"` with explicit `vol_range_from/to`.
   - Photos: `origin.mediabasket_route_map`, keyed by `vol = floor(nm/1e5)`.
   - Video: `origin.videonme_route_map`, keyed by `vol = nm % 144`.
   - The `recommend.*` group uses `method: "mod"` (a list of geo-CDN hosts with no ranges). Its hashing key is **UNVERIFIED**. Every `mow-*-cdn-NN` host returned the same file for any path, so a recommend host is only a cache-locality optimisation.
   - `docs/reference/wb-media/api.ts` types are **out of date** compared with the real response (see Q1).
4. **Photos:** `B(nm)/images/{size}/{i}.webp`, where `i` runs from 1 to `photo_count`. Only WebP exists; every `.jpg` returned 404.
   - Best quality is `hq` (1800×2400). It exists only for the indexes listed in `best_qualities_photos`.
   - Use `big` (900×1200) for every other index. `big` was always present.
5. **Video:** there is no master playlist and no quality ladder. Each product has a single media playlist at `V(nm)/hls/1440p/index.m3u8`.
   - The playlist uses MPEG-TS segments (`1.ts…N.ts`) with no encryption.
   - Codecs are H.264 High plus, optionally, AAC-LC stereo. Some videos have no audio track.
   - The `1440p` folder name is not the real resolution. Resolutions seen: 1080×1440, 1080×1080, 810×1080, 720×720.
   - In every sampled product the other quality folders returned 404.
6. **Video → MP4: recommend mux.js** (`Transmuxer`, ~20 KB gzip) over ffmpeg.wasm (~10 MB gzip wasm).
   - On the real segments, mux.js turned 7 MB of TS into MP4 in ~110 ms in Node.
   - Caveat: mux.js writes fragmented MP4 with `mvhd` duration `0xffffffff`. Some desktop players may then show a bogus duration (**UNVERIFIED** in real players). Fixing it needs a small box patch (partly tested), or ffmpeg.wasm if the spec requires a "clean" MP4.
7. **ZIP: recommend fflate.** Use `zip`/`zipSync` with `level: 0` (STORE).
   - Size: 4.9 KB gzip for `zipSync` only, against JSZip's 30.2 KB.
   - Built-in TS types, actively maintained, streaming API available.
   - DEFLATE saves only 0.14 % on WebP, so use STORE.

---

## Q1. Route maps, groups, and the URL resolution algorithm

### Upstreams: live response vs. the snapshot

The request and its response headers:

```
GET https://cdn.wbbasket.ru/api/v3/upstreams   (Origin: http://localhost:5173)
HTTP/1.1 200 OK
Content-Type: application/json
Access-Control-Allow-Origin: *
Vary: Origin
```

Body: 18,599 bytes, with top-level keys `recommend`, `origin`, `metrics_url` (`""`).

**Drift:** none. The live response is identical to `docs/reference/wb-media/upstreams.sample.json` after normalising key order; only the key order differs. (Checked with a deep compare script.)

**Drift against `docs/reference/wb-media/api.ts` (the types are stale):**

| map | `recommend` | `origin` |
|---|---|---|
| `mediabasket_route_map` | `method:"mod"`, 60 hosts `mow-basket-cdn-01..60.geobasket.ru`, **no ranges** | `method:"range"`, 71 hosts `basket-01..71.wbbasket.ru` |
| `videonme_route_map` | `method:"mod"`, 60 hosts `mow-videonme-cdn-NN.geobasket.ru` | `method:"range"`, 12 hosts `videonme-basket-01..12.wbbasket.ru`, ranges of 12 (0–11, …, 132–143) |
| `content_route_map` | absent | range; 5 hosts, all with 0–7 (not used for product media) |
| `*_uuid_route_map` (content, feedback, videofeedback, wibes) | `method:"uuid"`, `{shard_name, host}` | same |
| `staticbasket_route_map` | mod, 1 host | range, 7 hosts |
| `feedback_route_map` (non-uuid) | **absent** (api.ts declares it) | **absent** (api.ts declares it) |
| `videofeedback_route_map` | absent | range |

Problems with `api.ts`:

- `RouteMapEntry.method` is typed as the literal `'range'`, but `'mod'` and `'uuid'` also occur.
- `HostRange` assumes `vol_range_from`/`vol_range_to` always exist. They are missing in `mod` and `uuid` entries.
- `feedback_route_map` is declared but missing from the response.
- `*_uuid_route_map` keys are missing from the types.

The app should parse defensively, for example with a schema that validates only the one map it uses.

Origin `mediabasket_route_map` covers vol 0–33413, contiguous with no gaps (checked by script). The last entry is `{32646–33413 → basket-71}`. The highest product found was nm 2,400,000,021 (vol 24000 → basket-59). Products at nm 2.5e9–3.3e9 returned 404, so they don't exist yet. Every vol has a host.

### Which map and group

- **Photos:** `origin.mediabasket_route_map` (range). Verified by fetching.
- **Video:** `origin.videonme_route_map` (range). Verified by fetching.
- `content_route_map` is **not** used for product photos or video.

WB's own frontend uses the same keys. In `https://static-basket-01.wbbasket.ru/vol2/site/app/14.35.5-host-remoteEntry.js`:

```js
setImgFunc(e,t){ … case"mediabasket_route_map":this.volHostV2Cdn=t; … case"videonme_route_map":this.volVideoHostCdn=t; … }
volHostV2(e){ if(this.volHostV2Cdn){…} let r=~~(e/1e5),n=this.resolveMediabasketShard(r); return `basket-${n}.wbbasket.ru/vol${r}` }
volVideoHost(e){ if(this.volVideoHostCdn){…} let r,n=e%144; switch(!0){case n>=0&&n<=11:r="01";… case n<=143:r="12"} return `videonme-basket-${r}.wbbasket.ru/vol${n}` }
```

WB's frontend also hardcodes a fallback table, `{minVol,maxVol,shard}`, identical to the origin ranges. So upstreams `origin` is the dynamic version of that same table.

**`recommend` group (mod):** the function that turns a `mod` map into a host lives in a chunk I did not locate, so its hashing key is **UNVERIFIED** (it could be `nm % 60`, `vol % 60`, or something else).

I fetched the same photo from `mow-basket-cdn-{01,02,07,27,42,60}.geobasket.ru` and the playlist plus segments from `mow-videonme-cdn-07`. All returned 200 with identical bytes (73,960 B for the photo), with `ACAO: *`. So these are path-agnostic caching proxies. Picking any recommend host works today, but it relies on undocumented behaviour. The `mow` prefix suggests the recommend list is geo-dependent (possibly per client IP) — **UNVERIFIED**.

**Recommendation:** use `origin` ranges, which are deterministic and verified. Recommend hosts can optionally serve as a fallback.

### Algorithm (verified)

```
upstreams = GET https://cdn.wbbasket.ru/api/v3/upstreams      (cache it; e.g. TanStack staleTime ~1h)
pick(map, v) = map[0].hosts.find(h => v >= h.vol_range_from && v <= h.vol_range_to).host

Photos / card.json:
  vol  = floor(nm / 1e5);  part = floor(nm / 1e3)
  host = pick(upstreams.origin.mediabasket_route_map, vol)
  B(nm) = https://{host}/vol{vol}/part{part}/{nm}
  card  = B(nm)/info/ru/card.json
  photo = B(nm)/images/{size}/{i}.webp          i = 1..photo_count (1-based; 0.webp → 404)

Video:
  vvol  = nm % 144;  vpart = floor(nm / 1e4)
  vhost = pick(upstreams.origin.videonme_route_map, vvol)
  V(nm) = https://{vhost}/vol{vvol}/part{vpart}/{nm}/hls
  playlist = V(nm)/1440p/index.m3u8 ; segments are relative (1.ts … N.ts)
```

nmIds go above 2^31: nm 2,400,000,021 exists. Never use `|0` or `~~` on `nm` itself; use `Math.floor`. WB's own `~~(e/1e5)` is safe only because the quotient is small.

### Verification fetches

Hosts were resolved by the script from the live upstreams.

| nm | basket host | card.json `media` | video host | HLS folders 1440p/1080p/720p/480p/360p |
|---|---|---|---|---|
| 604174866 | basket-30 | `{"has_video":true,"photo_count":20,"best_qualities_photos":[1..15,18,19,20]}` | videonme-basket-10 (vol114) | 200/404/404/404/404 |
| 12345678 (old) | basket-01 | `{"has_video":true,"photo_count":5}` | videonme-basket-11 | 200/404/… |
| 150000000 | basket-10 | `{"photo_count":2}` (no video) | – | all 404 |
| 1000000000 | basket-41 | `{"photo_count":3}` (no video) | – | – |
| 1100000000 | basket-42* | `{"photo_count":7,"has_video":true}` | videonme-basket-11 | 200/404/… |
| 2400000021 (>2^31) | basket-59 | `{"photo_count":6,"has_video":true}` | videonme-basket-10 (vol117) | 200/404/… |
| 900015554 | basket-39 | `{}` — no photos; `big/1.webp` → 404 | – | – |
| 2500000000…3300000000 | basket-55…71 | card.json → **404** (product doesn't exist yet) | – | – |

\*Host computed by the same function; not re-printed in the log.

### Image size variants

Probed for nm 604174866, photo 1. Dimensions were read from the WebP header.

| size | `.webp` | `.jpg` | dimensions / bytes |
|---|---|---|---|
| `hq` | 200 | 404 | 1800×2400, 217 KB |
| `big` | 200 | 404 | 900×1200, 74 KB |
| `c516x688` | 200 | 404 | 41.7 KB |
| `c246x328` | 200 | 404 | 13.3 KB |
| `tm` | 200 | 404 | 2.8 KB |

- `hq/16.webp` and `hq/17.webp` → 404, while `big/16` and `big/17` → 200. `best_qualities_photos` omits exactly 16 and 17, so **it lists which indexes have an `hq` variant**.
- Old products have no `best_qualities_photos` and no `hq`: for nm 12345678 and 1000000000, `hq/1` → 404 and `big/1` → 200.
- **JPG never worked** on old or new products, so the `.jpg` variant mentioned in the brief does not exist.
- WB's own page adds `?picsUpdate=0`, which isn't required: the request without it returned 200.
- Image responses carry `cache-control: public, max-age=86400`.

For "best available quality" in the ZIP: use `hq` if `i ∈ best_qualities_photos`, otherwise `big`. Use `c246x328` or `c516x688` for modal thumbnails.

## Q2. Photo count and video detection

`GET B(nm)/info/ru/card.json` returns about 7.5 KB of JSON for 604174866. The response headers are `200`, `ACAO: *`, `cache-control: public, max-age=86400`. Top-level keys:

```
imt_id, nm_id, nm_uuid, has_rich, imt_name, slug, subj_name, subj_root_name, vendor_code, description,
options, compositions, sizes_table, certificate, nm_colors_names, colors, kinds, kinds_id, season,
full_colors, selling, media, data, grouped_options, …, update_date, create_date
```

The relevant excerpt:

```json
"imt_name": "Джинсы бананы широкие",
"media": {"has_video": true, "photo_count": 20, "best_qualities_photos": [1,2,…,15,18,19,20]}
```

- `media.photo_count` gives the number of photos. Indexes are `1..photo_count`; `big/{photo_count}` → 200 and `big/{photo_count+1}` → 404, as verified for 604174866 (20 / 21).
- `media.has_video` is **absent, not `false`**, when there is no video. Treat a missing value as `false`. In about 30 sampled products, `has_video: true` always matched a 200 on `hls/1440p/index.m3u8`, and a missing flag always matched 404.
- `media` can be `{}`, as for nm 900015554. That means zero photos: `big/1` → 404. The UI needs an empty state for this case.
- If card.json is missing (404), the product doesn't exist. This happened for nmIds above the current maximum.
- **Fallback probing** is possible because 404s also carry `ACAO: *` (verified on an image 404 and on a videonme 404):
  - photos: `HEAD big/{i}.webp` until a 404;
  - video: `GET hls/1440p/index.m3u8`.
  Both are slower and should only be used as a fallback.

**wildberries.ru card API (`/__internal/card/cards/v4/detail`, `/__internal/u-card/cards/v4/detail`, `card.wb.ru`, `u-card.wb.ru`):**

- Every curl request returned **403 Forbidden**, with an empty body and `Server: wbaas`. The response still reflected `Access-Control-Allow-Origin: http://localhost:5173`. Query sets tried: none; `nm`; `appType=1&curr=rub&dest=-1257786&nm=…`; the same plus `spp=30`.
- The product page itself returned **HTTP 498** with an anti-bot challenge (`/__wbaas/challenges/antibot…`, `X-Wbaas-Token: get`).
- A real browser tab passed the challenge: it received the `x_wbaas_token` cookie, and the page's own request `GET /__internal/u-card/cards/v4/detail?appType=1&curr=rub&dest=1259570991&spp=30&lat=…&lon=…&lang=ru&hide_vflags=4294967296&mtype=257&ab_testing=false&nm=604174866` returned 200.
- Re-issuing that **exact URL** with `fetch(..., {credentials:'include'})` from the same tab returned **403**. So the request needs extra client-side signing or behavioural tokens (`behavior-tracker_v1.0.3.js` is loaded), which we should not try to get around.
- The response shape of this API is therefore **UNVERIFIED**. It isn't needed, because card.json has the fields the app uses.

## Q3. HLS video: format and conversion to MP4

### Real playlist (nm 604174866)

```
GET https://videonme-basket-10.wbbasket.ru/vol114/part60417/604174866/hls/1440p/index.m3u8
200, Content-Type: application/vnd.apple.mpegurl, Access-Control-Allow-Origin: *, Cache-Control: max-age=86400

#EXTM3U
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-TARGETDURATION:5
#EXT-X-VERSION:3
#EXT-X-MEDIA-SEQUENCE:0
#EXTINF:4.433
1.ts
#EXTINF:2.6
2.ts
#EXTINF:2.866
3.ts
#EXTINF:1.533
4.ts
#EXT-X-ENDLIST
```

- **No master playlist.** `hls/index.m3u8`, `hls/master.m3u8` and `hls/playlist.m3u8` all returned 404.
- Only the `1440p` folder exists. `1080p`, `720p`, `480p` and `360p` returned 404 for every video sampled (4 products). So "highest quality" means "the one rendition". The app should still try `1440p → 1080p → 720p` in case other folders appear; the reference `VideoQuality` enum lists those three.
- **No `#EXT-X-KEY`**, so there is no encryption.
- No `#EXT-X-MAP`, and segments are `.ts`, so the container is **MPEG-TS, not fMP4/CMAF**. Segments are served as `video/mp2t`.

### Segment and stream details

I parsed the PAT/PMT by script, then transmuxed and inspected the result with mp4box.js.

| nm | segments | total TS bytes | video | audio | duration |
|---|---|---|---|---|---|
| 604174866 | 4 (3.34 / 1.64 / 1.37 / 1.02 MB) | 7.37 MB | H.264 High, `avc1.640020`, 1080×1440, ~4.8 Mbps | AAC-LC `mp4a.40.2` 44.1 kHz stereo | 11.4 s |
| 1100000000 | 10 | 7.96 MB | `avc1.64001f` 720×720 | AAC-LC 44.1 kHz stereo | 30 s |
| 2400000021 | 4 | 2.07 MB | `avc1.640020` 1080×1080 | **none** | 15.5 s |
| 12345678 | 1 | 0.65 MB | `avc1.64001f` 810×1080 | **none** | 5.2 s |

PMT for 604174866: PID 256 has stream type `0x1b` (H.264) and PID 257 has type `0x0f` (AAC ADTS). Videos are short product clips, a few MB each, so loading them fully into memory is fine.

### Options for producing one MP4

All measured with esbuild 0.28 `--bundle --minify --format=esm`, then `gzip -9`.

| option | JS (min / gzip) | wasm | measured speed on real segments | notes |
|---|---|---|---|---|
| **mux.js 6.3.0**, `mp4.Transmuxer` only (`mux.js/lib/mp4/transmuxer.js`) | 68 KB / **20.3 KB** | – | 7.37 MB TS → 7.06 MB MP4 in **112 ms** (Node 24) | Pure JS, works in a Worker or on the main thread, no special headers. Output is **fragmented MP4** (`ftyp, moov, moof×N, mdat×N`). Handles video-only input (verified on 2 audio-less clips). No TS types (`@types/mux.js` doesn't exist on npm). Last release **2023-02-22**. Apache-2.0. |
| mux.js full default import | 118 KB / 33.7 KB | – | – | Import the transmuxer subpath instead. |
| **ffmpeg.wasm** `@ffmpeg/ffmpeg` 0.12.15 + `@ffmpeg/core` 0.12.10 (single-thread) | wrapper 5 KB / 2.2 KB, plus core JS 112 KB | **32.2 MB raw / 10.2 MB gzip** | Core init 117 ms; `-f concat -c copy -bsf:a aac_adtstoasc -movflags +faststart` took **284 ms**, giving 7.06 MB | Output is a clean **non-fragmented, faststart MP4** (`ftyp, moov, free, mdat`) with correct duration (11.65 s). The run used the core directly in Node; **in-browser timing is UNVERIFIED**. Downloads 10 MB of wasm on first use (CDN or self-hosted). Core is **GPL-2.0-or-later**. Last publish 2025-01. |
| ffmpeg.wasm `@ffmpeg/core-mt` | – | 32.7 MB / 10.3 MB gzip | not tested | The core creates a shared `WebAssembly.Memory` and checks for `SharedArrayBuffer` (`ffmpeg-core.js`). That needs a cross-origin-isolated page: `COOP: same-origin` + `COEP: require-corp`. With COEP, WB CDN responses would need `Cross-Origin-Resource-Policy`, or the page must use `COEP: credentialless`. Not worth it for a `-c copy` remux. The FAQ says MT gives "around 2x speed … but consume a lot more memory". |
| mp4box.js 2.6.0 | 207 KB / 47.6 KB | – | – | Parses and writes ISO-BMFF but **cannot demux MPEG-TS**, so it can't do the job alone. It could rewrite mux.js's fMP4 into a flat MP4 (**UNVERIFIED**). Too heavy for that. |
| Plain concatenation | 0 | – | – | Only valid for fMP4/CMAF segments. These are TS, so plain concatenation gives a `.ts` file, not an MP4. |

Sources:

- `node_modules/mux.js/lib/mp4/mp4-generator.js:308`: `box(types.moov, mvhd(0xffffffff), …)`. The movie duration is hard-coded to the "unknown" value.
- `:640`: `track.duration = track.duration || 0xffffffff`.
- ffmpeg.wasm docs: https://raw.githubusercontent.com/ffmpegwasm/ffmpeg.wasm/main/apps/website/docs/overview.md (single-thread vs multi-thread cores, lines 34–73) and `.../faq.md` lines 14–21.

**The mux.js duration caveat.** After transmuxing, mp4box.js reports `duration 47721.86 s` (0xffffffff / 90000). Browsers play fragmented MP4 from `moof` and `trun` data, and VLC/ffmpeg typically scan the fragments. Desktop players that trust `mvhd` may show a wrong length or a broken seek bar. **UNVERIFIED** in actual players.

A partial fix was tested: patching the `mvhd` duration bytes (and `tkhd`) with the sum of `#EXTINF` made mp4box report 11.43 s for the movie. Track `mdhd` durations still read 0xffffffff, so a complete patch has to rewrite `mvhd`, `tkhd` and `mdhd`, or add an `mvex/mehd` box.

### Recommendation

Fetch the playlist and segments with plain `fetch()`, then transmux with **mux.js** (`Transmuxer({remux: true})`):

- push every segment, then call `flush()` once (or once per segment);
- concatenate `initSegment` and the `data` chunks;
- save the result as a `Blob` of type `video/mp4`.

Run it in a Web Worker if the UI must stay perfectly smooth. Wrap mux.js in a small typed adapter, because there are no TS types, and add the duration patch.

Fall back to **ffmpeg.wasm single-thread, lazy-loaded** only if the spec requires a flat MP4 with exact duration and faststart. It costs about 10 MB gzip on first use and adds a GPL core.

## Q4. CORS

Every request sent `Origin: http://localhost:5173`.

| endpoint | request | result |
|---|---|---|
| `cdn.wbbasket.ru/api/v3/upstreams` | GET | 200, `Access-Control-Allow-Origin: *`, `Vary: Origin` |
| same | OPTIONS + `Access-Control-Request-Method: GET`, `-Headers: range` | 204, `ACAO: *`, `ACAM: GET`, `ACAH: range` |
| `basket-30.wbbasket.ru/…/info/ru/card.json` | GET / OPTIONS | 200 / 204, `ACAO: *`, `ACAC: true`, `ACAM: GET, HEAD, OPTIONS`, `ACAH: *`, `timing-allow-origin: *` |
| `basket-30…/images/big/1.webp` | GET / OPTIONS | 200 / 204, same headers |
| `basket-30…/images/big/0.webp` (missing) | GET | **404 still with `ACAO: *`**, so the JS can read the status |
| `mow-basket-cdn-07.geobasket.ru/…/big/1.webp` | GET | 200, `ACAO: *` |
| `videonme-basket-10…/hls/1440p/index.m3u8` and `1.ts` | GET | 200, `ACAO: *` |
| `videonme-basket-10…/hls/1080p/index.m3u8` (missing) | GET | 404 with `ACAO: *` |
| `videonme-basket-10…/1.ts` | OPTIONS | 204, `ACAO: *`, `Access-Control-Allow-Private-Network: true` (no `ACAH` returned; plain GETs need no preflight) |
| `mow-videonme-cdn-07.geobasket.ru/…` m3u8 and ts | GET | 200, `ACAO: *` |
| `www.wildberries.ru/__internal/(u-)card/cards/v4/detail` | GET | **403** (anti-bot), with `ACAO` reflecting the origin; 403 even same-origin from a real browser |

**Conclusion:**

- No Vite proxy and no serverless proxy are needed for the recommended design.
- Use plain `fetch(url)` with no credentials and no custom headers. That keeps every request a "simple" CORS request with no preflight.
- Avoid adding headers such as `Range` to video fetches: they trigger a preflight, which videonme answers without `ACAH`.
- Only the wildberries.ru card API would need a proxy, and even a proxy would likely be blocked by the anti-bot layer (server IPs get 403 too). Don't depend on it.

**Note:** CORS headers were checked by curl. That a real browser enforces them the same way is very likely but **UNVERIFIED** with an actual cross-origin fetch from a `localhost:5173` page. The fetches done inside the browser tab were same-origin on wildberries.ru.

## Q5. Client-side ZIP: fflate vs JSZip

Benchmarked on the 20 real `big` WebP photos of 604174866 (1,592,114 B total), in Node 24:

| | fflate 0.8.4 | JSZip 3.10.2 |
|---|---|---|
| bundle (min / gzip) | `zipSync` only: 9.8 KB / **4.9 KB**; zip + zipSync + streaming `Zip`: 14.4 KB / 6.8 KB | 98.8 KB / **30.2 KB** |
| STORE time / size | 13 ms, 1,593,918 B | 21 ms, 1,593,918 B |
| DEFLATE time / size | 112 ms, 1,589,923 B (−0.14 %) | 116 ms, 1,590,087 B |
| API | `zipSync({name: [u8, {level:0}]})` → `Uint8Array`; async `zip()` runs in workers; streaming `Zip` + `ZipPassThrough` | `new JSZip().file(name, data)`, then `generateAsync({type:'blob', compression:'STORE'})` |
| TS types | bundled (`lib/index.d.ts`) | bundled (`index.d.ts`) |
| maintenance | last publish **2026-12-07** | last publish 2026-09-08 |
| license | MIT | MIT OR GPL-3.0 |

**Recommendation: fflate, with `level: 0` (STORE).** WebP is already compressed, so DEFLATE wastes CPU for nothing. Use `zipSync`, or `zip()` to stay off the main thread. For 30 `hq` photos (about 200 KB each, around 6 MB in total), building the ZIP in memory is fine.

## Risks

- **Undocumented, unofficial CDN layout.** Path formats, `card.json` fields and the hardcoded `% 144` and `/1e4` video math could change without notice. Only the host table is dynamic (upstreams).
- **`api.ts` reference types don't match reality** (`mod`/`uuid` methods, missing maps). Code generated from them would mis-type the response. Validate at runtime.
- **The `recommend` (geo-CDN) hashing rule is unknown.** Using origin hosts may be slower or rate-limited for real users; no rate limiting was observed during this testing.
- **Quality folders.** Only `1440p` was ever observed. If WB adds real ladders (1080p, 720p) or switches to fMP4/CMAF, the pipeline must adapt: check for `#EXT-X-MAP` and `#EXT-X-KEY` and fail loudly.
- **mux.js output.** The fragmented MP4 has an "unknown" duration header, the library has had no release since 2023, and it has no TS types.
- **Audio-less videos are common** (2 of 4 sampled). Code must not assume an audio track exists.
- **`media` can be `{}`** (zero photos), and card.json returns 404 for nmIds that don't exist.
- nmIds go above 2^31, so validate input as a positive safe integer, not an int32.

## Open decisions to resolve before writing a spec

1. Is a fragmented MP4 with a patched (or unpatched) duration acceptable? Or is a flat, faststart MP4 required, which means lazy-loaded ffmpeg.wasm (+10 MB gzip, GPL core)?
2. Photo quality in the ZIP: `hq` where available with `big` as fallback (recommended), or always `big`? Thumbnails: `c246x328` or `c516x688`?
3. Host group: origin ranges only (recommended, verified), or also try `recommend` geo-CDN hosts once the `mod` key is known?
4. Should transmuxing and zipping run in a Web Worker? Probably unnecessary at these sizes (≤ 10 MB, ≤ 120 ms).
5. File naming inside the ZIP and for the MP4, e.g. `{nm}_{i}.webp` and `{nm}.mp4`.
6. Should "has video" come only from `card.json` `media.has_video`, or also from probing `hls/{1440p,1080p,720p}/index.m3u8` as a fallback?
7. How long to cache upstreams (it is static per session; its CDN sends no `cache-control` header) and card.json (`max-age=86400`)?
