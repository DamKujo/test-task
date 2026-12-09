# Product data comes from the WB CDN, not the wildberries.ru card API; no backend

The obvious source of Product data is the wildberries.ru card API (`/__internal/card/cards/v4/detail`), but it returns 403 to anything other than WB's own page script, even same-origin from a browser that passed the anti-bot check, and a proxy would hit the same wall. Instead the app reads everything from the media CDN: hosts from `cdn.wbbasket.ru/api/v3/upstreams` (the `origin` group's range maps), Product data from the basket-hosted `info/ru/card.json`, Photos and the Video's HLS playlist from the resolved hosts. All of these send `Access-Control-Allow-Origin: *`, so the app is a static frontend with no backend or proxy.

## Consequences

- The CDN layout (paths, `card.json` fields, the video `% 144` math) is undocumented and may change without notice; only the host table is fetched at runtime.
- The `recommend` (geo-CDN) host group is not used because its host-selection rule is unknown.

See `docs/research/wb-media-download.md` for the requests behind this decision.
