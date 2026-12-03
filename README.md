# Ayush Danthta — a Himalayan 3D portfolio

One continuous climb through Himachal Pradesh, rendered live in WebGL: a deodar
forest, a slate-roofed Bhimakali tower above the valley, the ridge behind Shimla.
Five chapters, keyed to scroll, built on the ThreeUI *Kage* engine and re-themed
from Kyoto to Sarahan.

The page is a single static `index.html` with no build step and no runtime
framework. Clerk adds the account layer on top, and one serverless function
serves the private admin register.

## Run it

```bash
python3 -m http.server 3000        # from the repository root
# http://localhost:3000
```

Any static server works. Debug query parameters:

| Parameter | Effect |
|---|---|
| `?shot=0…5` | Jump to a deterministic chapter (0 ridge, 1 atmosphere, 2 temple, 3 forest, 4 arrival, 5 footer) |
| `?q=low` | Half the trees, sprays, leaves and particles; no MSAA |
| `?dpr=1.4` | Cap device pixel ratio |
| `?post=0` | Skip bloom and the composite pass |
| `?detail=0` | Skip the HD detail layer: the court surface, the star dome, the snow range, the snow field on the paving and the lamps on the stair |

The nav carries a **quality toggle** — Auto, Sharp, Smooth — stored per device
in `localStorage` (`kage.quality`) and applied in place, without a reload. Auto
reads the device (pointer type, core count, memory, pixel ratio) and picks the
pixel cap; Sharp keeps the panel's full detail with the governor held at .85;
Smooth caps the ratio lower and starts at .85 scale for older phones.

## How the page is built

`index.html` is **generated**. `tools/theme_kage.py` rewrites the canonical
engine in `vendor/kage/kage.html` — geometry, copy, textures, palette, the
Himachali temple, the deodar forest and the portrait section. Every edit asserts
that it matched exactly once, so a change upstream fails loudly instead of
silently drifting.

```bash
python3 tools/theme_kage.py       # rebuild index.html
```

Do not hand-edit `index.html`: the next run overwrites it. Change
`tools/theme_kage.py` instead.

```
vendor/kage/kage.html      canonical ThreeUI engine (reference copy)
tools/theme_kage.py        every Himachal edit, in order
tools/make_fg.py           foreground cut-outs (ridge, grass) from the photos
tools/make_grove.py        the deodar treeline band
tools/prepare_portrait.py  studio photo → clean cut-out
tools/*.py                 Python 3 + Pillow + numpy
```

Assets live under `assets/`. The supplied field photographs are in
`assets/img/hp/`; the 3D textures and foreground cut-outs are in
`assets/kage/`.

## The portrait

`assets/img/portrait-source.png` is the original studio frame. Run:

```bash
python3 tools/prepare_portrait.py
```

It floods the white field from the border, drops the two-pixel halo that a plain
binary mask leaves around the hair, rebuilds that rim from pixel darkness,
un-composites white from the soft edge, trims, and writes:

```
assets/img/portrait-cutout.webp       up to 1400px tall
assets/img/portrait-cutout@800.webp   800px tall
```

Options: `--tolerance 26`, `--erode 3`, `--feather 0.9`, `--height 1400`.
On the page the print is stacked with a second, brighter copy revealed through a
mask that follows the pointer, plus a small counter-rotation — the cursor
behaves like a lantern crossing the photograph.

## Contact

`Start a project` in the closing chapter opens a card rather than a mail
client: WhatsApp (+91 83530 11030) first with the number in view, then the
same number as a call link, then the address. The trigger keeps its `mailto:`,
so the page still emails without JavaScript. The footer carries the number
too.

## The environment

The world is detailed in layers, and every layer is paid for in assets rather
than in draw calls:

- **The court.** A dressed-slate albedo, normal and roughness map, generated
  once at build time and tiled at true flagstone scale — the flags, the moss in
the joints, the needle litter and the chipped corners are the same three
  texture slots the floor material already sampled.
- **The snow range.** Two alpha planes behind the deodar belt: a hard crest, a
  ragged snow line and gullies cut down the face, with fog off so a range at a
  hundred metres does not come back as a pale band of fog colour.
- **The stars.** A dome of points with a twinkle in the vertex shader, instead
  of the 512 px star field baked into the sky gradient.
- **Winter on the building.** Snow lying on every pent, on the terrace parapet
  and on the gate roof (merged into one buffer), and a fringe of icicles under
  the eaves (one instanced cone buffer).
- **The lamps.** Brass diyas down both cheeks of the flight, with flames in a
  single additive points buffer. No extra lights: the temple's own lamps still
  do the lighting.

New geometry joins an existing merged group or shares one instanced buffer, so
the whole layer is a handful of draw calls. `?detail=0` removes it if a device
still struggles, and the resolution governor in the engine keeps trading pixels
for frame rate underneath either way.

## Accounts and the admin register

The nav carries Clerk's account control: `Sign in`, then the avatar, which
opens a small menu holding the account settings, sign-out, and — for Ayush's
verified address only — the admin register. The register used to sit inline in
the nav and was hidden below 1080 px, so it could not be reached on a phone;
the menu replaces that with one control at every width. Clerk is loaded lazily
from the instance's own frontend API host by
`assets/kage/clerk-boot.js` after the scene has started, so nothing third-party
delays the first paint.

The loader asks for ClerkJS `@6` plus the Core 3 UI bundle (`@clerk/ui@1`) and
hands the UI to `Clerk.load()`. That is not cosmetic: instances created after
November 2026 refuse ClerkJS older than 6.40 and answer "This app uses an
outdated version of Clerk", and since Core 3 the prebuilt UI is a separate
package that `openSignIn()` needs.

- `assets/kage/clerk-key.js` holds the **publishable** key. That key is public by
  design (the same value as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`).
- The **secret** key never enters this repository. Set it in Vercel:

  | Variable | Where | Value |
  |---|---|---|
  | `CLERK_SECRET_KEY` | Vercel → Settings → Environment Variables → Production (and Preview) | Clerk secret key for the project |

`admin.html` at `/admin.html` is the register. It is inert until someone signs
in; `api/admin.mjs` then:

1. verifies the Clerk session token against the instance JWKS (RS256, `exp`,
   `nbf`, `iss`, `azp`),
2. loads that user and requires a **verified** `ayushdanthta@gmail.com`,
3. returns a trimmed list of accounts and four counters, `no-store`.

Anyone else gets `403`. If `CLERK_SECRET_KEY` is missing the endpoint answers
`503` with the fix, and the page prints it rather than failing silently.

To change who may open the register, edit `ADMIN_EMAIL` in `api/admin.mjs` and
`assets/kage/clerk-boot.js` together. To hide the admin link but keep the page,
remove the `href` — but the API check is the real gate, not the link.

## Editing the site without touching code

`admin.html` opens on two tabs: **Accounts** (the Clerk register, with search,
sort and CSV export) and **Content** — every headline, paragraph, lesson,
contact number and link on the page, plus the snowfall density.

The page's own copy is still markup, so it reads correctly with JavaScript off.
Each editable element carries `data-cms="key"`; `assets/kage/content.js` reads
`content.json` from the site root and paints the published values over those
defaults.

- **Save draft** writes to `localStorage` in this browser.
- **Preview draft** opens the site in a new tab, where the draft is applied —
  the real scene, before anything is published.
- **Publish** posts the content to `api/content.mjs`, which verifies the Clerk
  session and the owner address, sanitises the map (known key shape, strings
  only, 900 characters) and commits `content.json` to this repository through
  the GitHub API. The page reads that file at runtime, so the change is live on
  the next load — no rebuild, no upload.
- On a files-only host (GitHub Pages) that endpoint does not exist, so the same
  button commits `content.json` straight from the browser instead, using a
  fine-grained GitHub token the owner pastes once under **GitHub token**. The
  token stays in that browser's `localStorage` (`kage:gh:token`), is sent only
  to `api.github.com`, and the same button can replace or forget it. Both paths
  write the same sanitised shape, so a direct commit and a server commit leave
  an identical file.
- **Download content.json** is the zero-setup path and needs no token, no
  server and no Vercel: it writes the sanitised file the site already reads
  (`version`, `copy`, `settings`, `updated`), so uploading that one file replaces
  the publish. On GitHub open `content.json`, drag the download onto the page and
  press **Commit changes**.
- If **Publish** finds no token it downloads that file and says the same thing in
  words, instead of failing. **Copy JSON** stays for pasting by hand.

| Variable | Where | Value |
|---|---|---|
| `GITHUB_TOKEN` | Vercel → Settings → Environment Variables | Fine-grained token for this repository, **Contents: read and write** |
| `GITHUB_REPO` | optional | defaults to `WizardAyush0099/Ayush-Danthta` |
| `GITHUB_BRANCH` | optional | defaults to `main` |

`content.defaults.json` is generated (it is what the page ships with, and what
the editor shows as the default); `content.json` is the data the owner
publishes, and `tools/theme_kage.py` seeds it once and never overwrites it.

`python3 tools/theme_kage.py` therefore does not undo published copy: it only
writes `content.defaults.json` and leaves `content.json` alone.

The site deploys as a static project with one Vercel Node function: no build
command, no framework preset required. On a files-only host such as GitHub Pages
the portfolio, sign-in and Content publishing work, but `api/admin` does not
exist: listing accounts needs a server holding the Clerk secret key, so the
Accounts tab says so and the Content tab stays open. Open the Vercel deployment
for the register, or point the page at one with
`window.CLERK_ADMIN_API = 'https://your-app.vercel.app/api/admin'` loaded before
`admin.html`'s module script.

## Checks used

- `python3 tools/theme_kage.py` regenerates cleanly and every substitution
  asserts.
- The inline page script, `assets/kage/*.js`, `api/admin.mjs` and the admin
  script pass `node --check`.
- The page boots with no console or page errors in a WebGL2 browser; the
  portrait, forest, temple joinery, Clerk sign-in dialog and admin gate were
  exercised on the preview host.
- The admin endpoint was smoke-tested for its `503` (no secret) and `401`
  (bad token) paths; a full signed-in read needs the deployed secret key.
- The environment layer was checked in a WebGL browser: the star dome, both
  snow ranges, the snow field, the lamps and 900 snowfall points are all in
  `window.__kage.WORLD`, with no shader or script errors.
- The content layer was checked end to end in a browser: a value changed in
  `content.json` reached the page — including the hero headline, which the
  engine's word-reveal rewrites into spans.
- Publishing itself needs `GITHUB_TOKEN` deployed; the dashboard's
  `404`/`503` paths and the no-token download fallback were exercised instead.
- The downloaded file was parsed back: it is in the same sanitised shape the page
  and `api/content.mjs` both write, so uploading it is a valid publish.

## Known limits

- The development Clerk instance shows a "Development mode" ribbon until the
  application is claimed and moved to a production instance.
- Bloom and the high-quality path need a GPU; the preview used the low-quality
  software path, so the high-quality post stack is verified by code only.
- `Hp Img/` holds the original photographs and is not used by the page at
  runtime.
