# Lyme Park GPS field trial

A static experiment for Lyme Park, Cheshire. It uses a local Leaflet bundle, a small geographical vector map and two independently calibrated image sheets. Use the paths and access information posted on site.

The owner accepted App v5. The header shows the app version and **Position and replay diagnostics** shows the cache release. Load a local GPX file to reveal the seekable timeline, transport, speed and elapsed time directly below the map. Playback continues when you switch maps. Real-device outdoor GPS and offline restart checks are outstanding. [Open the public trial](https://greyilocks2.github.io/confhub-geo-demo/)

## First setup on the phone

1. Open the GitHub Pages **HTTPS** URL in your normal phone browser while online. For a Home Screen trial on iOS, add it from Safari and then open that installed app while still online.
2. Open **Offline readiness** and tap **Check offline readiness**. Wait for the complete file count. If an update is waiting, close all trial tabs and installed windows, then open the trial online and check again.
3. Turn on Airplane Mode and disable any Wi-Fi that remains enabled. Close and reopen the same app or URL. Switch through **Lyme Park geographical map**, **Estate overview** and **Hall and gardens · rotated** and repeat the readiness check. This tests the exact browser or Home Screen app you will use in the field.
4. Outdoors, open **Live GPS and recording** and tap **GPS acquisition** to grant location access. Enable **Record Track** separately when ready. Compare the marker and circle across the maps with **Follow Me** on and off. Switch off GPS acquisition and recording at the end. Under **Field notes and saved samples**, export a CSV to a private location and verify it before deleting local records.

GPS availability and accuracy depend on the phone and permissions. Keep the page visible during sample collection. The app marks readings older than 15 seconds as stale, and the accuracy circle shows the browser’s estimate. Airplane Mode or the loss of assisted positioning may delay a fix. Browser storage can be cleared or evicted. [Geolocation requirements](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition) · [Storage limits and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

For calibration, open an image map and **Image calibration and validation**. Use **Pick on map** for the intrinsic X/Y of two well-separated features. Enter known WGS84 coordinates or use fresh GPS fixes taken at the features. Use a separately measured landmark to check the residual in metres. Bundled reference points test registration and rotation. Saved edits persist in browser storage per sheet and artwork revision.

All captured GPS records stay in the browser’s local storage when available. Recording is opt-in and uses fresh samples no more often than every three seconds, up to 5,000 combined records. The CSV contains UTC times and coordinates. Treat exports as private. The app sends no GPS readings, landmark names, calibration inputs or tracks to the site. GitHub serves public static files.

## Local development

From the experiment worktree, use a separate port:

```sh
python3 -m http.server 8091 --bind 127.0.0.1 --directory experiments/geo
```

Open `http://localhost:8091/` on that computer. Use HTTPS on the phone. A plain HTTP LAN IP does not give the phone a secure context. [Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts)

## GitHub Pages deployment

This standalone repository serves the public trial from the root of its `main` branch. Publish only the runtime files, including `.nojekyll`, the catalogue and referenced artwork, credits and Leaflet assets. Keep development tools, source repository history, local configuration, field recordings and installation data out of the public repository.

For a new release, update the displayed app version and the cache version in `sw.js`, then repeat the offline test. [Publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https)

## Maps and licences

The geographical map draws selected features from a small bundled OSM vector extract. The overview sheet covers approximately 2.28 × 1.81 km at 1.9 m/px and is north up. The hall and gardens sheet covers approximately 594 × 451 m at 0.55 m/px and has north 29° clockwise from image up. Both images were rendered locally. Each has its own controls and coverage. The geographical map has finite coverage around Lyme Park. External attribution links require internet access.

Data © OpenStreetMap contributors under ODbL 1.0. The derived vector database accompanies the rendered images. This trial requests no online map tiles. The standard OSM tile service forbids offline prefetching. Leaflet is bundled under its BSD licence. [Credits and source extract](map-credits.txt) · [OSM licence](https://www.openstreetmap.org/copyright) · [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/) · [Leaflet licence](vendor/Leaflet-LICENSE.txt)

The optional map-generation tool takes the bounded source XML described in the credits and uses Pillow. Hosting and running the finished site needs only a static HTTP server. Run `node --test experiments/geo/tools/calibration.test.mjs` from the worktree root for the calibration checks.
