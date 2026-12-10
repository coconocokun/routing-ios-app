# Walking Study

Expo SDK 58 app for planning walks, recording GPS and reviewing local trials. The iPhone build supports background GPS and optional heart-rate recording with Apple Watch.

## Test in a browser

Use Node 22.13 or later and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm web
```

Open the localhost URL printed by Expo. Choose **Plan a new walk → Explore demo routes** to test route comparison, trial history, replay, HR charts and ZIP downloads without granting location access. Trials are saved in browser storage for that origin.

For a live GPS-only test, set the start and destination by searching or tapping the map. The start also supports **Use current location**. Once the routes appear, select one in the bottom sheet, authorize recording, enter an optional trial label, and select **Start navigation**. Grant location access when prompted and keep the tab open and visible during the walk. Use localhost or HTTPS for browser location access. Live planning requires internet access and providers that allow browser requests.

## Install the standalone iPhone and Apple Watch build

Use macOS with Node 22.13 or later, pnpm, Xcode with the iOS 27 SDK (and watchOS 11+ support), and CocoaPods. Keep this directory alongside the Watch project. Add your Apple account in Xcode and set `WALKING_STUDY_APPLE_TEAM_ID` to your signing team ID in the terminal or in `.env.local`. Connect and unlock the paired iPhone, trust the Mac, and enable **Developer Mode** on **both** the iPhone and the paired Apple Watch. [Watch project](../watch_app/README.md)

```sh
pnpm install --frozen-lockfile
pnpm prebuild:ios --clean   # required on first native build or after Watch file/config changes
pnpm ios:release --device
```

Select the physical iPhone when prompted, or pass its name after `--device`. Running `pnpm ios:release --device` builds **both** the iPhone app and the embedded watchOS 11+ companion (`WalkingStudyWatch`) in Release mode in a single build, with JavaScript and assets bundled and Metro disabled. (Running `pnpm ios:release --device` from `watch_app` runs this same Release build.)

Before building, the build scripts copy Watch source files from `../watch_app/targets/walk` into `targets/walk`, so edits to existing Swift files are picked up automatically. Edit Watch source in `watch_app/targets/walk`, and rerun `pnpm prebuild:ios --clean` after adding or removing Watch source files or changing native/target configuration (`app.config.js`, `WALKING_STUDY_APPLE_TEAM_ID`, `expo-target.config.js`, or the Watch `Info.plist`).

Use the same signing team for both targets. If Xcode has not created provisioning profiles for both targets yet, open `ios/*.xcworkspace` in Xcode to verify automatic signing and HealthKit capability on both targets. The local install uses an Xcode development provisioning profile; rebuild and reinstall with a renewed profile when it expires.

After installation, you can stop Metro and disconnect the iPhone from the Mac, then open **Walking Study** from the iPhone Home Screen. Live route planning, place search, and basemap tiles still use internet providers; local trials can be opened without a server. If **Walking Study** does not install automatically on the Apple Watch, open the **Watch** app on the iPhone and install it manually.

GPS-only tests are the default. To test paired heart-rate recording on real devices, open **Walking Study** on the Apple Watch and iPhone, turn on **Record heart rate with Apple Watch** during walk setup on the iPhone, start the trial, and confirm **Start walk** on the Watch. Grant HealthKit permissions on the Watch (heart-rate reading and walking workout saving) and location permissions on the iPhone.

Debug and Release use the bundle IDs `org.walkingstudy.phone` and `org.walkingstudy.phone.watchkitapp`. A Release install signed by the same team replaces the Debug app in place and keeps its local trials. If your team needs different IDs, change the phone ID in `app.config.js` and the matching `WKCompanionAppBundleIdentifier` value in `../watch_app/targets/walk/Info.plist`, then rerun `pnpm prebuild:ios --clean` before rebuilding.

## Develop on an iPhone

```sh
pnpm ios --device
```

For subsequent development sessions, start Metro with `pnpm start`. After changing native configuration, regenerate the iOS project with `pnpm prebuild:ios --clean`, then rebuild.

## Routing and map data

After both endpoints are selected, the app builds a local pedestrian graph from OpenStreetMap data and samples elevations from Mapzen Terrarium tiles. It searches for the shortest route and the lowest-energy route. In **Options**, choose between lowest total predicted energy (J/kg, the default) and lowest average energy per meter (J/kg/m). The average-energy route can be up to 30% longer than the shortest route by default. Set **Maximum extra distance (%)** to change that limit. The planner also searches for a grade-constrained route with slopes between −8% and +8% and a detour of at most 30%. All searches use the same modeled graph and snapped endpoints. See the [routing design](IOS_APP_DEVELOPMENT_PLAN.md#4-routing--predicted-walking-cost-algorithm) and [terrain data attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

The planner sends a bounding box derived from the endpoints to the provider configured by `EXPO_PUBLIC_OVERPASS_URL` in `.env.local`. If that request fails or times out, it tries `overpass-api.de`, Private.coffee, and VK Maps (`maps.mail.ru`) in order, skipping any duplicate endpoint. Without an override, it starts with `overpass-api.de`. The elevation host receives regional tile indices. Place search sends a debounced query and an approximate map center rounded to 0.1 degrees to Photon. See [.env.example](.env.example), [Overpass public instance guidance](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html), [Private.coffee’s privacy policy](https://overpass.private.coffee/#privacy-policy), [VK Maps Overpass](https://maps.mail.ru/osm/tools/overpass/), and [Photon’s demo server usage](https://github.com/komoot/photon#demo-server).

Expo includes `EXPO_PUBLIC_OVERPASS_URL` in the client bundle. For distribution, keep personal API keys on a server and configure its Overpass-compatible proxy URL here.

The planner uses the [OpenFreeMap Liberty basemap](https://openfreemap.org/quick_start/) on iPhone and web. Choose **Show on map** to fit numbered place results, then select a pin or its matching list entry. The start and destination use A and B pins, and routes match their card colors. Set `EXPO_PUBLIC_PLANNER_MAP_STYLE_URL` in `.env.local` to use a different MapLibre style.

The iPhone Replay and HR map tabs use MapLibre Native with the [OpenFreeMap Positron basemap](https://openfreemap.org/quick_start/). Set `EXPO_PUBLIC_TRIAL_MAP_STYLE_URL` in `.env.local` to use a different MapLibre style. Basemap requests include tile coordinates for the visible area. Trial overlays are rendered from local data. If the basemap fails to load, the route and trace use a plain background. Tap a colored trace segment to inspect its heart-rate reading and jump to that time in replay.

## Data handling

Trials and measurements are stored in SQLite on the iPhone or in the browser. The paired Watch uses a durable outbox and a verified final manifest. The phone processes its native inbox when the app is active. Grade estimates use the selected DEM-backed corridor where the observed trace matches it. Deviations without a reliable match display missing grade.

The full ZIP contains exact coordinates and timestamps. The reduced ZIP omits exact locations, absolute timestamps and raw identifiers. It still retains enough measurement detail that privacy depends on the study’s sharing rules. Deletion removes the app’s records and queues a Watch deletion for paired trials. Apple Health workouts and already shared copies are managed separately.

## Verification

```sh
pnpm typecheck
pnpm test
pnpm exec expo export --platform web
pnpm exec expo export --platform ios --no-bytecode
```

The fixtures cover signed grade, graph-based route search, pedestrian access, missing elevation, manifest integrity, UTC clock alignment, pauses and GPS/HR gaps. Paired-device verification requires signed builds and physical hardware. Before participant use, verify screen-lock GPS, permission denial, a 30–60 minute Watch workout, disconnect and delayed sync, app relaunch, and export round trips under the approved study protocol.
