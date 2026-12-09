<img src="assets/icon.svg" width="64" height="64" alt="">

# test_task

Created in [T3 Code](https://t3.codes).

## Future improvements

Ideas discussed while designing the app and deliberately left out of the first version:

- **Selection counter** in the photo modal, e.g. "12 из 20 выбрано".
- **Text progress** next to the progress bar, e.g. "Фото 7/18", "Сегмент видео 3/4".
- **Limit parallel photo downloads** (e.g. at most 6 at a time) to be gentle on the CDN and the browser.
- **Product summary on the page** (name, first Photo as a thumbnail) before opening the modal.
- **Web Worker** for video conversion and zipping, if profiling ever shows UI jank.
- **Geo-CDN hosts** (`recommend` group in upstreams) once their host-selection rule is known.
