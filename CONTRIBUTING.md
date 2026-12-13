# Contributing

Use Node 22+, Bun, and Chromium for the existing browser tests. Keep component
contracts separate from host services and application policy.

## Install development dependencies

The source-reading peers are not yet published. Obtain a matching set of all six
Repokit npm tarballs, then choose its directory explicitly:

```sh
ARTIFACTS=/absolute/path/to/repokit-tarballs
bun install --frozen-lockfile --ignore-scripts --no-env-file
npm run dev:artifacts -- "$ARTIFACTS"
npm run build
```

The required package identities/versions are declared in
[`expectedArtifacts`](scripts/lib/artifacts.mjs). There is no assumed source
checkout location. To produce the bundle yourself, run this **inside a Repokit
checkout you choose**:

```sh
npm ci --ignore-scripts
npm run verify
mkdir -p "$ARTIFACTS"
npm pack --workspaces --ignore-scripts --offline --pack-destination "$ARTIFACTS"
```

Use a clean bundle directory: one tarball per package, all from the same build.
This is trusted local tooling, not a security sandbox. Validation checks exact
identities/versions, dependency closure, MIT notices and compiled exports, and
refuses unsafe paths/member types. Limits are 64 MiB per archive, 128 MiB per set,
16 MiB per file and 10,000 members per archive.

The entire bundle is validated before replacement; an exclusive lock rejects
concurrent staging. Only its six dependency directories in node_modules are
replaced. Staging rejects linked targets and does not fetch packages, execute
lifecycle scripts, create CLI shims or change manifests/lockfiles. Restage after
any dependency reinstall or new bundle; do not commit tarballs.

Ordinary replacement errors roll back. Staging is not crash-safe: if a killed
process leaves node_modules/.chatworks-artifacts.lock, inspect the retained staging
backups before removing the lock manually.

## CI dependency handoff

[CI](.github/workflows/ci.yml) builds packages from the public
[`pders01/repokit`](https://github.com/pders01/repokit) repository at the full
`REPOKIT_REVISION` recorded in that workflow. A separate producer job installs
Repokit's locked dependencies, runs its verification suite, and uploads all six
compiled npm tarballs as a current-run artifact. The Chatworks job downloads that
bundle, validates/stages it with `dev:artifacts`, and builds public exports before
typechecking stories. It never imports a producer checkout's source files.

No package registry publication, cross-repository token, or manually supplied
bundle is needed for this public-repository CI path. Only download caches are
reused; installed private peers and `dist` are prepared afresh. CI also runs the
packed consumers, tooling/unit checks, static catalog, all three feature-browser
suites and the Storybook matrix, plus lint/format checks. Browser gates remain
sequential. Workflow regressions use the pinned Bun runtime's YAML parser.

To adopt a Repokit update, first push its intended commit to GitHub, then change
`REPOKIT_REVISION` deliberately and verify that its six artifacts still match
`expectedArtifacts`. Publish amended/rebased Repokit commits before referencing
them in Chatworks CI. A branch name is not an immutable dependency selection.
This workflow does not automatically follow Repokit's `main` or publish packages.

## Component boundaries

For presentation changes, compare **Compositions → Document defaults** in
Storybook at wide and narrow widths. The browser preset resets typography
inside Storybook; also try a bare page with only public imports. Inherit
document text, keep ordinary controls native and reserve opaque surfaces
for content that overlays other elements. Preserve public styling hooks.
Don't compensate for component defaults by applying a theme in a fixture.

Match the source group and Storybook category to the smallest usable unit:

- `src/components/primitives/`: inputs and feedback without chat or repository
  knowledge. Prefer native elements when they already express the interaction.
- `src/components/{chat,repository,settings,workbench}/`: domain components. Keep
  feature-specific helpers beside the component, not in the public API.
  The three optional source-reading entries keep their own directories under
  `src/` and stay out of the default registration list.
- `src/components/compositions/`: assembled workflows. These can use domain
  components, never the reverse. The dashboard belongs to the chat view.
- `src/lib/`: helpers and the workbench runtime. Don't import renderers here.
  `src/host.ts` defines capabilities. Only the adapter layer in `src/adapters/`
  needs to know how to reach git-chat; `src/gen/` forwards wire descriptors.

For a new element, document the import, required properties or host, events
and failure states. Use a `cw-` tag, a `Cw` class and a typed tag map. Pass
structured inputs as properties, keep transient UI state local, and emit typed
`cw:` events for user intent. Keep existing tags, event names and payloads
compatible. Use slots for caller content, parts for styling, and clean up
external subscriptions on disconnect. Don't introduce a new tag just to
split up a long implementation.

A component entry registers the element and its rendered children, not an
application. Check new boundaries in `src/import-rules.test.ts` and through
the packed consumer. Avoid relying on registrations from another story.

## Documentation

After staging the six packages and running `npm run build`, use Node 22.23.4+
and npm to install the separate documentation project:

```sh
npm ci --prefix docs/site --ignore-scripts
npm run docs        # http://127.0.0.1:4174/
npm run docs:build  # validates internal links and builds the search index
npm --prefix docs/site run preview
```

Edit the six packaged guides in `docs/*.md` and the introductory pages in
`docs/site/src/content/docs/`. Starlight prepares the packaged guides at
startup. TypeDoc reads the compiled declarations listed in `package.json`.
After changing API comments, rebuild Chatworks and restart the docs server.
Don't edit generated `guides/`, `api/` or `protocol/` pages. Storybook remains
the place for interactive states and component tests.

CI sets `DOCS_URL=https://pders01.github.io/chatworks/` for the static build.
Set the same variable for both build and preview to test that subpath.
The check does not publish the site.

Run `npm run docs:screenshots` with the project's Chromium installed to
rebuild Storybook and capture the documented states in light and dark.
Review the PNGs in `docs/site/src/assets/screenshots/` and commit the
intended pairs. Use synthetic stories only. The site build optimizes the
checked-in images; it doesn't need a browser, and npm doesn't ship them.

## Catalog and examples

```sh
npm run storybook          # builds public entries, then serves the catalog
npm run storybook:build    # static catalog in storybook-static/
```

Use the toolbar to inspect light/dark modes and narrow layouts. Stories should
show the current public API, not project history or an application roadmap:

- Import compiled public entries; do not mix source and dist registrations.
- Separate standalone components from host-connected compositions.
- Keep fixtures synthetic, deterministic and backend-free; reset their state per
  story and clean up listeners, timers and controllers.
- Include meaningful empty/loading/error/read-only states and keyboard/event
  assertions. Keep axe enabled and fixtures small enough for its normal budget;
  stress bounds belong in the focused browser suites.
- Style only fixture-owned content, not a catalog-wide component skin. Use native
  controls and review visual changes in light/dark and wide/narrow layouts.

For component-development HMR, start the catalog first, then run
`npm run build:watch` in a second terminal. Standalone examples live under
`examples/`; their READMEs contain launch commands.

## Verify

```sh
npm run check
npm run lint
npm test
npm run test:tooling
npm run test:package -- "$ARTIFACTS"
npm run test:source-annotations
npm run test:commits-reader
npm run test:repository-ui
npm run test:storybook
```

Install the project's pinned Playwright Chromium once if it is missing. Run
build/browser gates sequentially: each feature runner owns a strict loopback port.

The packed check rebuilds Chatworks and extracts seven maintained package
artifacts into an isolated consumer. To prevent lifecycle execution, Chatworks is
packed from an owned copy of its packaging surface with scripts omitted. Only
third-party dependencies use installed fixtures; this is not a fresh registry or
offline reinstall test. DOM-shim registration checks do not replace real-browser
behavior tests. The Storybook matrix covers Chromium desktop light/dark and
mobile dark; it is not cross-browser or assistive-technology certification.

Keep task progress and one-off verification results in ignored local notes.
Public docs describe current contracts and support limits, not migration diaries.
