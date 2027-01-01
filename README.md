# Web AR Museum Guide

Web AR that runs in the phone browser — no app install, no QR marker.

A visitor picks their language, browses the gallery, and points the camera at
an artwork to make it answer.

1. **Language** — asked once, before anything else, and remembered. The
   deployed gallery offers English, Sinhala, Tamil, Korean, Chinese and
   Japanese; the list is editable in the portal.
2. **Explore** — every artwork in the gallery as a grid of cards, with a bottom
   bar: Explore · Map · **AR** · Feedback · Settings. Tapping a card opens its
   full label — photograph, title in each language, what it carries, the
   museum's text, **Listen**, and **View in AR**.
3. **Artwork** — the AR button starts the camera. It finds the piece and its
   media plays mapped exactly onto it: a video, or a still such as an archival
   photograph. Once it is up, **More details** appears, and **View in 3D** too
   if that exhibit has a 3D object.
   Nothing found for ten seconds (`scanHelpAfter` in `js/config.js`)? The
   viewfinder offers the paintings that have a figure, and a tap opens the
   floor scene with that one, while the camera goes on looking.
4. **Details** — the same label, this time as a sheet that slides up over the
   artwork rather than replacing it, so the piece stays visible while you read.
5. **Floor** — image tracking and the video stop. Point the phone at the floor;
   when a surface holds still, **Place on the floor** appears.
6. **Placed** — the object stands where you put it, and the shutter button
   takes a photo of the whole scene for the visitor to keep.

**✕**, top-left, leaves AR at any point: the camera is released and the visitor
lands back in Explore.

Scenes 4 and 5 are deliberately independent of the artwork: nothing in them
needs it, so you can walk away, and the buttons stay on screen once earned
rather than vanishing the moment the artwork leaves the frame.

The page can carry **any number of exhibits**. An exhibit is one artwork —
a target image, the video or picture projected onto it, what the label says in
each language with the recording of it, and optionally a 3D object — and you add
them in the **Studio** rather than by editing code.

Built on [A-Frame](https://aframe.io) 1.5.0 + [MindAR](https://hiukim.github.io/mind-ar-js-doc/) 1.2.5,
with [Firebase](https://firebase.google.com) behind it and [three.js](https://threejs.org) 0.186 in the Studio.
Works on Android (Chrome) and iOS (Safari 11.3+).

**Live:** https://infinitybrainnetworks.github.io/web-ar-museum-guide/
**Studio:** add `/studio/` to that URL · **Photo wall:** `/photobooth/` · **Offline portal:** `/admin.html`

## Four pieces, one gallery

| | Who it is for | Where |
|---|---|---|
| **The guide** | Visitors, on their own phones | `/` — `index.html`, `js/` |
| **The Studio** | The museum's staff, signed in with Google | `/studio/` |
| **The photo wall** | A screen in the gallery, and anyone with the link | `/photobooth/` |
| **Firebase** | Holds the exhibits, the releases, the photos and the feedback | `firestore.rules`, `storage.rules` |

The flow is: staff build exhibits in the Studio and stand each 3D figure on
the floor in its **floor editor**; **Publish** freezes the gallery into a
release, which they open on a phone from a QR code before putting it live;
visitors' phones download that release **once**, behind a progress screen,
and keep it — after that the guide works with no network at all. A visitor
who takes an AR photo can share it to the **photo wall**, with their consent
and only after a moderator says yes, and can leave **feedback** that lands in
the Studio's inbox.

**Without a Firebase project nothing of this is required.** With
`firebase: null` in `js/cloud/config.js` the guide reads
`assets/content/content.json` from the repo exactly as it always did, and the
offline portal (`admin.html`) is how exhibits are made. **SETUP-FIREBASE.md**
connects a project in about 20 minutes, and the Studio imports the deployed
gallery in one click.

Open it on the phone, choose a language, and you are in Explore. Tap the
round **AR** button in the middle of the bottom bar, allow the camera, and
point at one of the artworks in the grid.

## The landing page — the front door

A plain visit to `/` opens on a landing page (`#landing` in `index.html`,
`css/landing.css`): **Begin the tour** (the guide), **Visitor gallery**
(`/photobooth/`) and a quiet **Staff sign-in** (`/studio/`). It is shown once
per tab session. Any link with a query or a hash - every QR code, `?source=`,
`?emu=1`, `?preview=1` - skips it and opens the guide straight away.

## Phones without browser AR

The floor scene uses WebXR (ARCore) where Chrome has it and a gyro fallback
elsewhere. On Android, when the gyro engine is in use, the floor hint offers
**View in your space with Google AR**: a Scene Viewer intent with the
exhibit's `.glb`, which gives real plane tracking, light and shadow on phones
the browser cannot do AR on. With WebXR, `light-estimation` steers the scene's
lights and leans the shadow away from the room's main light, and a soft
contact patch darkens where the figure meets the floor. See
`docs/RELEASE-CHECKLIST.md` for the device matrix to run before a release.

## The two halves — browse and AR

The app is two halves that never run at once, and knowing which is which
explains most of the code.

| | Owns | Lives in |
|---|---|---|
| **Browse** | Explore, the label page, Settings, the bottom bar | `#shell` · `js/shell.js` · `css/shell.css` |
| **AR** | The camera, the scene, the scan HUD, the details sheet, the floor | `#overlay` · `js/app.js` · `css/style.css` |

`js/app.js` publishes a small one-directional interface, `window.ARViewer`:
the shell reads the exhibits app.js has already loaded, renders them, and asks
for the camera to start or stop. It never reaches into the scene.

**`#shell` is a sibling of `#overlay`, not a child of it — keep it that way.**
`#overlay` is WebXR's dom-overlay element, and A-Frame injects
`.a-dom-overlay:not(.a-no-style) > * { pointer-events: auto }` into the page.
Every full-bleed direct child of `#overlay` therefore swallows taps meant for
the ones beneath it; that has cost this project two bugs. The browse screens
never coexist with a WebXR session, so they belong outside it.

`#overlay` sits at `z-index: 45`, **above** the shell. That is safe only
because it is transparent to pointers and its children opt back in one by one.
It is that way so the debug button and the error banner stay reachable while
browsing — which is exactly when someone is staring at a start screen
wondering why nothing works.

### Feedback and Map

**Feedback** is built once the guide has a Firebase project: five stars, an
optional "about" (the whole visit or one artwork, by its title in the
visitor's language) and a few words, sent anonymously into the Studio's
**Feedback** inbox, with an average and the best-loved exhibit on top. An
admin can switch it off in the Studio's Settings. Without a project the tab
keeps saying what it is waiting for.

**Map** is the gallery's floor plan from the Studio (**Map** screen: upload a
plan, then click to drop a numbered pin where each exhibit hangs, drag to move
it). In the guide every artwork is a pin, **jade once it has been found** with
the camera; tapping one shows the artwork with **Open**, and a label page's
**On the map** comes back here with its pin lit. The plan travels inside the
release and is kept offline with the rest. With no plan published the tab
says what it is waiting for.

**Found** — every painting a phone has recognised is remembered on that phone
(only there; nothing is sent). Explore stamps its card and counts them in the
heading ("9 artworks · 3 found"), and the Map marks its pin: the visit's own
passport.

### Settings

Language, **Reduce motion** (which does the same thing as the OS-level
preference), **Debug log** — the switch that shows or hides the 🐞 button
over the camera — and:

- **Offline gallery** — how much of the gallery is on this phone; tap to
  download the rest, or to remove it.
- **Museum staff** (only with a Firebase project) — a curator signs in with
  Google on their own phone, and **Adjust** then saves straight into the
  Studio's draft of the exhibit: the numbers found standing in front of the
  real painting, with no copying and pasting.

The preferences are remembered per device in `localStorage`, and every read
is wrapped: a private window makes the accessor throw rather than return
nothing.

**The gear (Adjust) and the dashed "LOGO" placeholders only show to the people
who tune exhibits** — staff signed in on that phone, or anyone with the debug
log on. The debug log is on by default (`ui.debugButtonByDefault` in
`js/config.js`); set that to `false` when the gallery opens to the public, and
visitors see neither.

## The look

The palette, the motion tokens and the atmosphere layers in `css/theme.css`
are ported from the Kotlin app's `design/shared/theme.css`, value for value, so
the two apps read as one product. **`css/theme.css` is the single source of
truth for colour** — the names in `style.css`, `shell.css` and `admin.css` are
each file's own vocabulary pointed at it. Change a colour there, not in three
places.

Type is a dual serif/sans hierarchy: a serif carries curatorial authority on
artwork names and titles, a sans keeps body copy legible in a dark room. Both
are the **device's own faces**, not a download. Android resolves them to the
very Noto Serif and Noto Sans the Kotlin app asks for, and its font fallback
already covers Sinhala and Tamil — so a webfont would cost a few hundred KB on
museum wifi to arrive at the same glyphs, and a gallery in a basement would get
a flash of nothing first.

Icons are inline SVG symbols defined once at the bottom of `index.html`. The
Kotlin designs use Material Symbols, which is also a webfont; these are the
same glyphs as paths, so the gallery's wifi is never between a visitor and a
legible button.

Sinhala and Tamil run **20–40% longer than English** with taller glyphs. Two
rules follow and are load-bearing throughout: line heights stay generous so
vowel diacritics are not cropped, and every title clamps to a line count rather
than a pixel height, so a long translation truncates instead of breaking the
grid.

## The splash and the IBN signature

The first visit of a browser session opens on a splash: the Kotlin app's
lamplit composition (the sigil, **IBN AR Museum** in serif, the Sinhala and
Tamil line), signed off with the same animated "by IBN" mark and colour bar
My Smart Store opens with. It is in all three languages at once, because
nobody has picked one yet.

It lifts when `js/app.js` reports the gallery ready — never before its own
entrance has played (1.6 s), never later than 6 s even if boot hangs — and
then removes itself from the page, so it can never sit on top of a button.
It is skipped on a reload in the same session and on the portal's
`?preview=1`, and it respects **Reduce motion**.

Settings ends with **About**: the product card, the team, and the IBN card
linking to ibnxr.com. The IBN mark is one `#ibn-mark` symbol in the sprite at
the bottom of `index.html`, drawn from the same paths as My Smart Store's.

## The deployed gallery — ten framed paintings

`assets/content/` ships the ten paintings that hang framed on the museum wall:
panels 4, 5, 6, 7, 8, 9 and 13 (the apsaras of Sigiriya, 5th century), 41 (the
lion flag of Lankatilaka Vihara, Kandy, 14th century) and two new ones whose
title and story are still to come, in that order — which is also their order in
`targets.mind`. Panel 10 has no frame: it sits in `hiddenExhibits`, files and
all, and in the Studio it is **Hidden from visitors** with a Show button. Files are named `exNN-<title>-{target.jpg,video.mp4,en.mp3}`,
so the folder sorts in target order. The first eight also stand a figure on the
floor — a dancing apsara, or the lion — see *The figures* below.

**Where it came from.** The sources live in `Updates/` on the authoring
machine and are never committed (`.gitignore`): full-size PNG photographs
(366 MB), 2–4K renders of the animations (62 MB), and
`Sigiriya_Exhibit_Text_6_Languages_Corrected.docx`.

- **The label text and the museum heading** of every language are copied
  verbatim out of that document. The body of each label is that heading (as an
  `<h3>`) followed by the panel's text.
- **The titles are not in the document** — every panel of the same subject
  carries the same heading ("APSARAS"), which cannot tell a visitor one card
  from the next. Each title is drawn from that panel's own words, in each
  language. The Sinhala and Tamil ones should be read by a native speaker, like
  the rest of the interface strings.
- **Narration is English only**, generated locally with Supertonic's F5 voice
  and levelled to about −18 LUFS. The other five languages show no Listen
  button until a recording is added, by design.

**Only the painting is the target, never the wooden frame.** The frames all look
alike, and would make every exhibit look like the next one.
`tests/e2e/scan.test.mjs` shows each framed painting to the camera from seven
views and fails if one is missed or taken for another.

**The screen shows the picture the painting was found in.** MindAR needs a moment to find the painting in a camera picture, so a video drawn
over the live camera trails behind whenever the phone moves. While a painting is
tracked, the guide therefore shows the very picture it was found in (`#trackedFeed`,
a canvas over the `<video>`), and steadies the pose itself. A phone that manages
fewer than about six pictures a second gets the live camera instead. Settings:
`tracking` in `js/config.js`; `sync: false` switches it off.

`tests/e2e/sync.test.mjs` films a swinging painting whose pictures are numbered, and
measures how many pixels the projected one is off.

**The paintings move, like enchanted portraits.** Their videos were made in
Google Flow (January 2027) with the painting as both the first and the last
picture, so they loop without a jump. Flow refuses to animate the bare-breasted
apsaras whole, even as heritage art, so it was given the upper strip only —
faces, crowns, flowers — and `tools/living_painting.py` puts that strip back:
wherever nothing moves the video IS the painting, so it lies exactly on the
print. Ask Flow for eyes, a smile, a small turn of the head, and say that nothing
may be redrawn or added; "earrings swing" was enough to make it invent garlands.

**Weight on the wire, about 34 MB in all:**

| | Each | All |
|---|---|---|
| Target photo — 1024 px long edge, progressive JPEG q84 | 115–205 KB | 1.5 MB |
| Video — 1024 px long edge, 8 s, H.264 CRF 21, no audio track, faststart | 1.0–1.7 MB | 12.2 MB |
| English narration — MP3 | 110–285 KB | 1.7 MB |
| 3D figure — `.glb`, nine exhibits from seven files | 1.9–2.3 MB | 14.8 MB |
| `targets.mind` | | 7.0 MB |

A visitor downloads the grid's photos, then `targets.mind` when AR starts, and
only the video — and the figure — of the painting they actually point at. The tracker is compiled
at the portal's own 1024 px so a later recompile from `admin.html` gives the
same result; at 512 px it would be 4.7 MB with less detail to lock onto up
close. Every target reports 3,280–4,240 feature points, far above the ~400
where tracking gets unreliable.

To edit any of it, open `admin.html` → ⋯ → **Load what is currently
deployed**. The tracker comes along as already compiled, so adding a `.glb`
to an exhibit and exporting needs no recompile.

### The figures

Every apsara painting has a dancer standing in front of it, and the lion his
statue. The dancers come in two: the **light** one, in the tall crown, for the
golden-skinned queens of the frescoes, and the **dark** one for their
attendants — each in three dances, in the realistic style.

| Exhibit | Figure (`assets/content/`) | Height | Animation |
|---|---|---|---|
| 4 · Two Apsaras Among the Clouds | `apsara-dark-dance1.glb` | 1.55 m | 10 s, once |
| 5 · The Apsara with the Red Lily | `apsara-light-dance1.glb` | 1.65 m | 10 s, once |
| 6 · Flowers Falling from the Clouds | `apsara-dark-dance2.glb` | 1.55 m | 10 s, once |
| 7 · Two Ladies of Kasyapa's Court | `apsara-light-dance2.glb` | 1.65 m | 10 s, once |
| 8 · The Queen of Kasyapa | `apsara-light-dance3.glb` | 1.65 m | 6.5 s, once |
| 9 · The Apsara in the White Blouse | `apsara-dark-dance3.glb` | 1.55 m | 6.9 s, once |
| 10 · A Golden Apsara | `apsara-light-dance1.glb` | 1.65 m | 10 s, once |
| 13 · The Queen and Her Maid | `apsara-dark-dance2.glb` | 1.55 m | 10 s, once |
| 41 · The Lion Flag | `ex41-the-lion-flag-model.glb` | 1.3 m | none |

Neighbouring paintings never repeat a dance. The two files used twice are
fetched once by the offline download; the Studio stores a copy per exhibit.

**How they were made AR-friendly.** The dancers arrived at 5–11 MB each
(the statue versions up to 22 MB), with 2048–4096² PNG and JPEG textures and
up to 95k triangles. Each now has:

- its colour texture as a 2048² JPEG (q85) — the only map they use, opaque;
- the dark dancer simplified from 47.7k triangles to 22k (meshoptimizer,
  borders locked), the light one left at her 9.4k; one export carried a
  duplicate copy of the mesh, now gone;
- one dance (the exporter's `_backup` takes dropped), its keys resampled,
  and the unused vertex colours removed;
- normals, UVs and skin weights stored compactly (`KHR_mesh_quantization`,
  which three.js reads natively) — **but never `POSITION`**.

That leaves 1.9–2.3 MB each. Rendered side by side with the originals they are
indistinguishable, and their height, feet and lean are unchanged.

**Never quantize a skinned figure's positions.** It draws identically, but the
app sizes a figure from its geometry's bounds, and quantized bounds are the
−1…1 storage box: an earlier queen came out at 80% and floating 0.8 m up.

**Measure the lean before shipping a new dance.** An earlier pair of exports
rotated the pelvis 25° forward and the figures leaned like planks. These six
were measured on the posed mesh through the whole dance (head centroid over
feet centroid): 2–5° on average — a dancer's own sway — up to 11° for a
moment in dance 2, feet within 2 cm of the floor throughout. Nothing needed
correcting.

**Changed a painting, a video or a figure in the repo while the gallery runs
from Firebase?** The Studio's **Exhibits → Update from the repo** compares every
exhibit with the repo's by the hash of its files, lists what is new, changed,
hidden or gone,
and on **Update** brings the files in with the repo's height, anchor and
animation settings and its tracker (labels and map pins are left alone), then
publishes. That is how these dancers reach the live gallery.

## The Studio — making the gallery

Open **`/studio/`** on a desktop (a tablet works too). It is the cloud admin:
everything it does is stored in Firebase, nothing waits in one browser, and
several people can work in it at once. Setting it up is **SETUP-FIREBASE.md**.

### Who gets in

Staff sign in with **Google** and are listed under **People** by email, each
with a role. The first account into a fresh project is offered **Claim this
Studio** and becomes its **owner**; after that, only someone on the list gets
past the sign-in screen, and anyone else can **ask for access** from it.

| Role | Can |
|---|---|
| Owner | Everything, including other owners. Nobody else can remove an owner, and an owner cannot remove themselves — the Studio can never be locked |
| Admin | Content, **Go live**, rolling back, the photobooth, and adding or removing admins, editors and moderators |
| Editor | Exhibits, the floor editor, compiling, building releases |
| Moderator | The photobooth queue and the feedback inbox — the front desk |

The screens only offer what a role may do; **`firestore.rules` and
`storage.rules` are what actually enforce it**, and `tests/rules/` checks them
26 ways against the emulators.

### Exhibits

The gallery in **target order** — drag a card to reorder. A banner appears the
moment the compiled tracker stops matching the order or a photo, and Publish
recompiles it. **Import the N deployed exhibits** (on an empty Studio) brings
in `assets/content/` whole: files, labels in every language, figures, and the
compiled tracker, keeping the exhibit ids.

Each exhibit saves as you type — no Save button to forget — in four tabs:

| Tab | What happens to the file |
|---|---|
| **Target photo** | Resized to 1024 px (all the tracker uses) with a 480 px thumbnail for Explore; JPEGs already that small are kept byte for byte |
| **Projection** | A video or a still. Weighed and advised on — with the exact ffmpeg line that gets a video to 1–2 MB |
| **Label & narration** | Title and rich text per language, the narration MP3 per language. The first language is required |
| **3D figure** | A `.glb`, inspected before upload: size, triangles, texture sizes and the GPU memory they need, and the problems this gallery has met — 4096² textures, a quantized rig, Draco |

Every file is uploaded under a name made from a **hash of its own bytes**, so a
URL never changes what it points at: phones and the CDN can keep it forever,
and an older release keeps working after a file is replaced. Files under 8 MB
go up in one request; bigger ones resume, and an upload that stops moving for
30 s is cancelled and tried once more rather than hanging the screen.

### The floor editor — standing a figure up

**Exhibit → Floor editor** (or **Floor** on its card) opens the figure on a
gallery floor, built exactly as the guide builds it in AR — the same
`js/placement.js`, the same unlit "baked" materials, the same contact shadow.
The frame is the visitor's at the moment they place it:

- the **blue ring** is the spot they tap; **x** is to their right, **y** up,
  **z** towards them — the visitor is drawn standing at +z, at 1.4 m
- a **1.70 m person** can stand beside it for scale; the grid is 10 cm and 1 m

Move, rotate and scale with the **gizmo** or by **number** (Position X/Y/Z in
metres, Rotation X/Y/Z in degrees, Size ×, and the real Height). Keys follow
Blender: **G** move, **R** rotate, **S** scale, **X/Y/Z** to constrain to one
axis, **F** frame, **1 / 3 / 7** front, side, top, **0** the visitor's view,
**Ctrl** held flips snapping (1 cm, 5°, ×0.01), **Ctrl+Z / Ctrl+Shift+Z**,
**Ctrl+S** saves.

**The anchor** (the orange point) is what lands on the tapped spot and what
the figure turns and scales about — Blender's origin. Move it by number
(metres from the base centre), by preset (**Base centre**, **Centre**, **Top**,
**Front edge**, **Back edge**, **Feet (posed)**), by dragging it with the gizmo
(**A**), or by **Pick on the figure** and clicking a point on the model. In
every case **the figure does not move**: the position is re-solved around the
new anchor, so only what it turns about changes. **Lock** it (**L**) once it is
right, and position, scale and rotate from there.

It is stored as a fraction of the figure's height from its base centre, so it
stays on the same point of the model when the height changes or a re-export
comes back in other units. Zero — the base centre — is how every exhibit stood
before anchors existed, so nothing already deployed moves.

**Drop to floor** puts the lowest point of the pose on screen on the floor.
For an animated figure, scrub the clip and **Check the floor through the
clip**: it samples the whole performance and reports where the feet go — for
the queen, −2 to +4 cm while dancing and 0 on the pose she holds, the numbers
the lean fix below was checked with.

#### The shadow

The **Shadow** section builds the contact shadow out of as many shapes as it
needs — the same shapes the guide draws (`js/shadows.js`), so what you see is
what the phone shows:

- **+ Ellipse** and **+ Rectangle** — soft shapes with their own **Softness**
  (1 fades from the middle, 0 is a hard edge), **Opacity** and **Colour** (six
  swatches, or any colour);
- **+ Picture (PNG)** — a painted shadow. A transparent PNG gives its alpha; a
  black shadow on a white page works too (its darkness becomes the shadow).
  It is shrunk to 1024 px, uploaded beside the figure, laid down in its own
  proportions, and tinted by its colour like any other shape.

Select a shape — in the list, or by **clicking it on the floor** — and the
gizmo moves (**G**), turns (**R**) and sizes (**S**) it instead of the figure,
flat on the floor; or type its position, size and turn. **Delete** removes it,
**Esc** hands the gizmo back to the figure. Later shapes lie on top of earlier
ones. **Clear** goes back to the automatic circle.

The stage floor is dark, and so is a shadow, so a **white floor** goes down
the first time you select a shape: resize it (1–5 m, or any size) and change
its colour to the gallery's own floor. It is only the editor's — kept in this
browser, never published. **Top** (7) is the easiest view to draw in.

**Strength** is the whole shadow's peak opacity (0 for a model with a shadow
baked in), and **Follow the figure** makes the shapes grow and turn with it.

### Publish

1. **Check** — every exhibit complete, a tracker compiled for exactly these
   photos in this order (**Compile now** runs MindAR's compiler in the
   browser), and what a visitor downloads, exhibit by exhibit.
2. **Build a release** — the gallery frozen into a manifest in Storage. Nobody
   sees it yet: **Preview** shows a QR code that opens the guide on a phone
   with exactly that release (`?release=<id>`).
3. **Go live** — one write to `public/live`, and every visitor who opens the
   guide from then on gets it. Any earlier release goes back the same way
   (**Roll back to this**). Only admins can do this step.

**Publish on save** (Settings → Publishing, on by default) does all three by
itself, a few seconds after an admin saves an edit — a placement in the floor
editor, a label, a video, a map pin, or Adjust on a staff phone. Saves close
together make one release, labelled `Auto: …`, and it can be rolled back like
any other. It goes live only if Publish would allow it: changing a target
photo or the order still needs **Compile now** here first. An editor's saves
wait for an admin. A guide left open picks up the new release when the
visitor comes back to it (not in the middle of the camera).

### Map

Upload the gallery's floor plan (PNG for a line drawing, kept up to 2400 px),
then pick an exhibit and click where it hangs; the next unplaced one is picked
for you. Pins are stored on the exhibits as fractions of the plan, so a new
plan at another size keeps them. Editors can set it; it reaches visitors with
the next release.

### Photobooth, feedback

**Photobooth** is the moderation queue — Approve, Feature, Hide, Delete — and
the wall's settings: switched on or off, auto-approve, its title. **Feedback**
is the inbox. Both update live.

## The photo wall — `/photobooth/`

**Hidden since January 2027.** `photoWall: false` in `js/config.js` hides the
link on the landing page, the sharing button after a photo and the wall itself;
set it to `true` to bring all three back. `?wall=1` opens it for testing.

Approved photos, live: a new one goes straight to the big screen, featured
ones lead the slideshow, the latest eight sit beside it, and a QR code invites
the next visitor. Made for a TV on a gallery wall (big type, no cursor, a
full-screen button that hides itself) and readable on a phone.

How a photo gets there, from the guide's photo screen: **Share to the museum's
photo wall** → a box to tick saying it may be shown publicly → an optional
first name → **Share**. Nothing leaves the phone before the tick, and the rules
refuse a photo without that consent on record. The visitor sees whether it is
waiting or on the wall, and can **take it down** from the same phone at any
time — their phone's anonymous account owns it. Photos are private in Storage;
the wall shows them through the link recorded when a moderator approves.

## The offline portal — `admin.html`

Open **`admin.html`** on a desktop browser. It runs entirely in that browser:
nothing is uploaded, there is no server and no account. It is how exhibits
were made before the Studio, and it still works for a gallery with no
Firebase project; with one, use the Studio.

1. **+ Add exhibit**, then fill the four parts of the card:
   1. **Target image** — what visitors point the phone at.
   2. **Projection** — the video *or* the still picture mapped onto it. Which
      one it is follows from the file you drop; there is no mode to choose.
   3. **3D object** — optional `.glb`.
   4. **Details** — the label, one tab per language. English (or whichever
      language is first in the list) is required; the rest are optional and
      fall back to it. Each tab also takes a recording.
2. **⚙ Compile targets** — builds `targets.mind` from every target image, on your
   machine, using MindAR's own compiler. Each card then reports its feature
   point count, which is the honest answer to "will this track well".
3. **▶ Preview** — opens the AR page against the draft, in this browser.
4. **⬇ Export bundle** — downloads a zip. Unzip it at the root of the repo
   (it only writes into `assets/content/`) and push:

   ```bash
   git add assets/content
   git commit -m "Update AR exhibits"
   git push
   ```

Vercel and Pages both rebuild on push, so the exhibits are live a minute later.

### The one rule

**Exhibit order is target order.** Exhibit 1 is target 0 inside `targets.mind`,
and MindAR reports a find by that index. Adding, removing, reordering or
replacing an image therefore invalidates the compiled tracker — and a stale
tracker fails in the nastiest possible way: every exhibit still tracks, just
against the wrong video.

The portal watches for this. A banner at the top tells you when the tracker is
out of date, and **Export is blocked until you recompile**, so the broken
combination cannot reach the repo.

### The label — what "More details" opens

Each exhibit carries a **title** and a **body** per language, plus an optional
**recording** of it. The body is rich text: headings, **bold**, *italic*,
underline, and bulleted or numbered lists. That list is the whole of it, and
deliberately so — see *What the sanitiser allows* below.

- **The first language is the fallback.** An exhibit must be written in it, and
  a visitor who picked a language with no translation gets that text with a line
  saying which language they are reading. Silently showing English would read as
  a bug in the translation.
- **The language chips inside the sheet** only offer languages that exhibit is
  actually written in, so a chip can never open an empty sheet. Tapping one
  changes the whole app, not just that sheet — someone who reaches for Tamil
  once wants Tamil at the next artwork too.
- **Listen appears only when a recording was uploaded**, per language. There is
  no text-to-speech fallback: on the phones this gallery will actually meet,
  Sinhala and Tamil voices are missing or poor, so a Listen button backed by
  speech synthesis would work in English and fail in exactly the two languages
  it was added for. A silent exhibit is honest; a button that reads nothing
  aloud is not.
- MP3 or M4A for the recordings. They are deployed as files in the repo, same as
  the video, so keep an eye on the size.

### Languages — ⋯ → 🌐 Languages…

The list belongs to the gallery, not to an exhibit: it lives on the draft, ships
inside `content.json`, and the viewer's picker offers exactly what was authored.
Each entry is a **code** (`en`, `si`, `ta`, `pt-br`), a **name** in English, and
a **native** name — the picker shows the native one, because someone who reads
only Tamil cannot be expected to find themselves in a list written in English.

- **The first is the fallback.** Reorder to change which one that is.
- **Removing a language never deletes text.** It stops being offered; the words
  stay on every exhibit and come back if the language does.
- **Adding a language the interface has not been translated into is fine.** The
  museum's own words appear in it, wrapped in an English interface. The three
  shipped interface translations are in `js/i18n.js`, keyed by string, and
  falling back key by key — so a half-finished translation shows the half that
  is done.

The Sinhala and Tamil interface strings in `js/i18n.js` were written to get the
app running end to end and **should be read by a native speaker before the
gallery opens**. Nothing in the code compares against a displayed string, so
editing them is safe.

### What the sanitiser allows

The label is authored as HTML and rendered with `innerHTML`, so `js/content.js`
rebuilds it from a whitelist — `h2 h3 p strong em u ul ol li br`, and **no
attributes at all**. Everything else is unwrapped and its words kept; `script`,
`style`, `iframe` and friends are dropped contents and all.

It runs **twice**: once in the portal as you type, and again in the viewer
before the sheet is filled. The second pass is the one that matters —
`content.json` is a file in a repo, and a file in a repo can be edited by hand,
by a script, or by a merge nobody read.

### Things worth knowing

- **Preview is this browser only.** Browser storage never leaves the device it
  is on, so Preview cannot reach your phone. To test on a phone, export, push,
  and open the live URL there.
- **Your exported zips are the backup.** The portal keeps files in this
  browser's storage; clearing site data deletes them. **Import a bundle** reads
  a zip straight back in, so keep them.
- **Load what is currently deployed** (⋯ menu) pulls the live exhibits into the
  portal so you can edit them.
- **Good target images** are busy, high-contrast and non-repeating. A flat
  colour, a smooth gradient or a regular pattern gives the tracker nothing to
  lock onto. Under ~400 feature points and it will struggle.
- Target images are capped at 1024 px on the long edge when compiled. MindAR's
  anchor scale is the target's own width, so everything downstream is a ratio
  and nothing is distorted by this.
- Right-click a filled image, video or model slot to clear it.

## What's in the box

| Path | What it is |
|---|---|
| `index.html` | The AR page: scene + overlay UI |
| `studio/` | **The Studio** — the cloud admin. `js/main.js` signs in and routes; `js/views/` is one file per screen; `js/stage/stage.js` is the floor editor's 3D scene; `js/data.js` is every Firestore and Storage call |
| `photobooth/` | The photo wall |
| `js/cloud/config.js` | **The Firebase project** (or `null` for none), the emulator switch, and the REST reads visitors make |
| `js/cloud/sdk.js` | The Firebase SDK, loaded on demand, shared by every page |
| `js/placement.js` | **Where a figure stands** — the anchor, the fit, the frame. Shared by the guide and the floor editor so the two can never disagree |
| `js/offline.js` + `sw.js` | The offline gallery: the download screen, the download manager, and the service worker that answers from the phone |
| `js/community.js` | The guide's photobooth sharing, feedback, and staff sign-in |
| `firestore.rules`, `storage.rules`, `firestore.indexes.json` | Who may read and write what — `firebase deploy --only firestore,storage` |
| `firebase.json`, `.firebaserc`, `storage.cors.json` | Firebase CLI config, the project id, and the CORS rule Storage needs |
| `tests/rules/` | Security rules, tested against the emulators |
| `tests/e2e/` | The guide, the offline gallery and the whole cloud workflow, end to end in headless Chrome |
| `admin.html` | The offline portal, for a gallery with no Firebase project |
| `js/content.js` | Resolves which exhibits to show, the rich-text sanitiser, the language rules, and the shared IndexedDB store |
| `js/i18n.js` | The interface's own words, in each language, and the remembered choice |
| `js/app.js` | The scene machine, media mapping, the details sheet, both floor engines, debug tools. Publishes `window.ARViewer` |
| `js/shell.js` | The browse half: Explore, the label page, Settings, the bottom bar |
| `js/capture.js` | The photo: composing camera feed + figure + logo strip, and saving it |
| `js/app.js` → *adjust panel* | The gear sheet: one spec builds every slider, tab and toggle |
| `js/admin.js` | The portal: editing, compiling, export, import |
| `js/zip.js` | Dependency-free ZIP reader/writer for the bundles |
| `js/config.js` | Global settings, plus the defaults a new exhibit starts from |
| `js/logger.js` | On-screen log window (loads first so it captures everything) |
| `css/theme.css` | **The palette, motion and type tokens.** Ported from the Kotlin app; every other stylesheet points at it |
| `css/splash.css` | The opening splash: IBN AR Museum, then "by IBN". Markup and its timing script are the first thing in `index.html`'s body |
| `css/style.css`, `css/shell.css`, `css/admin.css` | AR overlay, browse screens, portal |
| `assets/content/content.json` | **What the AR page reads** — every exhibit, in target order |
| `assets/content/targets.mind` | Compiled tracking data, written by the portal |
| `assets/logos/` | Drop the logo strip's artwork in here |
| `tools/` | Offline compiler, the command-line equivalent of the portal's Compile |

### Where content comes from

`js/content.js` tries these in order, and says in the log which one won:

| Source | When |
|---|---|
| **preview** | `index.html?preview=1` — the offline portal's draft, from IndexedDB |
| **cloud** | A Firebase project is configured: the release at `public/live`, read over plain REST (no SDK on a visitor's phone). `?release=<id>` opens a release that is not live yet — the Studio's phone preview. Offline, the release this phone saw last |
| **bundle** | `assets/content/content.json` in the repo — with no project, or when the cloud has nothing live yet. `?source=bundle` forces it |
| **legacy** | `js/config.js` — only if it names a target image; the shipped one does not |
| **empty** | Nothing is deployed. Explore says so instead of inventing an exhibit. |

A release manifest has the same shape as `content.json` (plus every file's
size), so the guide runs one code path for both.

### The offline gallery

A museum's wifi is at its worst exactly where the visitor stands. So the first
visit shows **Getting the gallery ready** and downloads the gallery once into
the phone — the tracker and the photographs first (what Explore and AR cannot
do without), then the videos, the figures, and the narration in the
visitor's language and the fallback one. **Start exploring** opens as soon as
the essentials are in; the rest carries on behind a small progress pill. A
phone that asked to save data is offered the download, not given it.

After that the service worker (`sw.js`) answers from the phone: the guide
opens, recognises a painting and plays its video with **no network at all**
(`tests/e2e/offline.test.mjs` checks exactly that, with the server switched
off). A new release fetches only the files that changed — every URL is
immutable — and the ones no release mentions are deleted. If AR starts before
the tracker has arrived, the loading screen counts the megabytes rather than
spinning. Settings → **Offline gallery** shows what is kept and removes it.

The app's own code is network-first (a deploy shows up on the next load);
the libraries and exhibit files are cache-first. `?sw=0` removes the service
worker from a phone that seems stuck on an old copy.

## Running it

The camera API needs **https** (or `localhost`). Plain `http://192.168.x.x` will not work.

**On a phone:** open the live URL above. Pages is already configured to deploy
from `main`, so pushing to `main` redeploys it.

**On a desktop with a webcam:**

```bash
npx http-server -p 8123     # then open http://localhost:8123
```

**With the Firebase emulators instead of a real project** — see the end of
SETUP-FIREBASE.md; add `?emu=1` to any page.

## Tests

Three suites, all run on this machine with nothing deployed:

```bash
cd tests/rules && npm install && npm test        # 26 security-rule checks, emulators started for you
cd tests/e2e && npm install && npm test          # the guide: anchors, gestures, offline - headless Chrome
cd tests/e2e && npm run test:cloud               # the Studio-to-wall workflow, against the emulators
```

The end-to-end tests drive a real headless Chrome with software WebGL and a
fake camera showing a painting on a wall, so MindAR genuinely finds a target;
the gyroscope is faked with `deviceorientation` events. What they check:

- the queen stands on her base at 1.6 m by default; anchored at her middle,
  her middle is on the spot; lifted by half her height she stands again;
  turned 180° she swings about her anchor
- a visitor's drag moves her, a twist turns her, a pinch resizes her, and
  Real size undoes it
- a first visit downloads the whole gallery with progress, and with the
  server switched off the guide still opens, finds the lion and plays his video
- the Studio is claimed and the gallery imported; an admin adds an admin, who
  adds a moderator, and cannot touch the owner; the floor editor moves the
  anchor without moving the figure and locks it; a release goes live and the
  phone places the queen on that anchor; a photo is shared with consent,
  approved, and appears on the wall; a floor plan and its pins reach the
  guide's Map with the found painting marked; feedback reaches the
  moderator's inbox

`tests/e2e/lib.mjs` expects Chrome at its usual Windows path (or `CHROME=`),
`ffmpeg` on the PATH (or `FFMPEG=`), and, for the cloud suite and the rules,
Java 21 for the emulators.

## How the video gets mapped onto the image

MindAR scales its anchor so **1 unit = the width of the target image**. The video
plane is therefore `1 × (imageHeight / imageWidth)` = `1 × 1.0254`, sitting at the
anchor origin — which is exactly the painting, at whatever size and angle it appears
in the camera.

When the video's aspect ratio does not match the artwork's, the exhibit's
**Video fit** setting decides what happens to the difference:

- `stretch` *(default)* — fill the painting exactly, ignore the video's aspect ratio
- `cover` — fill the painting exactly, crop the video's overflowing edges
- `contain` — show the whole video, may leave a small gap

Fine alignment lives in each exhibit's *Video scale* and *Video nudge* (in target
units, so `0.02` is 2% of the artwork's width). To find the numbers on a phone,
use the debug panel's nudge buttons, press **Log current values**, then type them
into that exhibit's Settings in the portal.

## Adding the 3D figure

Drop a `.glb` onto an exhibit's third slot in the portal. **Each exhibit has its
own model**, and its own height and turn — the figure that appears on the floor
is the one belonging to the artwork you last scanned. An exhibit without a model
places a built-in placeholder, so the whole flow is testable before you have one.

Export `.glb`, not `.gltf`: a `.gltf` references its textures as separate files,
which a single-file bundle cannot carry.

The figure stands on its **anchor** — by default the centre of its base, so it
is auto-centred and stands on its own base, not its origin — whatever units it
was exported in and wherever its pivot sits, at the exhibit's *Figure height*.
*Size multiplier* scales that without restating the measurement. It turns to
face you when placed (`floor.faceViewer`); *Figure turn* corrects an export
that faces sideways. Everything about how it stands is set in the Studio's
**floor editor** (above), and `js/placement.js` is the one definition the
editor and the guide share.

The figure is **measured once, when it loads**, and that measurement is reused
on every later fit. A playing clip moves nodes inside the model, and measuring
again mid-dance used to make an Adjust change resize the figure.

### The visitor handles it

Once it is standing: **drag** with one finger to move it across the floor —
the finger's ray is cast onto the floor itself, so the figure stays under the
finger however far away it is — **twist** two fingers to turn it, and
**pinch** to make it bigger or smaller (0.4–2.5×), for the photo they want. A
**Real size** chip appears as soon as it is not, and puts it back. None of it
is saved: where the figure stands is the museum's decision; this is the
visitor arranging it. glTF animation clips play automatically,
**once**: the figure performs after it is placed and then holds its last pose.
Tick *Loop the animation* on the exhibit in the portal (`loopClip`) to repeat
it instead; Adjust → Effects → **Animation** switches between Once, Loop and
Hold on the device.

### Shading: leave it on "baked" for scans

A photogrammetry scan or a model with baked ambient occlusion already carries
its lighting **in the texture**. Light it again with a scene light and you get
two lightings stacked — and because that light is fixed in world space while you
walk around the figure, whole sides drop into darkness that is not in the asset
at all. It looks correct from one angle and wrong from the next.

So *Shading* defaults to **baked**: the materials are swapped for unlit ones and
the texture renders exactly as authored, from every angle. Switch to **lit** for
a model that genuinely has no lighting baked in and wants the scene to light it.
The originals are kept in memory, so the debug menu can flip between the two on
the device without reloading anything.

*Contact shadow* is the soft blob under the figure, 0 to 1. **Set it to 0 or
around 0.1 for a model that already has its own grounding shadow in the
texture**, or you get a second shadow stacked under the first.

## The photo

Once the figure is standing, a shutter button appears. It takes one picture of
the whole scene — the real room from the camera, the figure standing in it, and
a strip of logos along the bottom — and offers it to the phone's share sheet,
which is what puts it in the camera roll on both platforms. If the share sheet
is unavailable the picture downloads instead; on Android that lands in
Downloads, which the gallery picks up.

The shutter always answers: the camera picture gets 2.5 seconds, a logo 2, the
whole photo 8. A few Android phones keep the AR camera picture to themselves;
there the visitor is told, and offered **Take it with the room behind**, which
stands the figure up over the plain camera instead. If the phone closes the AR
session, a photo that is open stays open.

Nothing is uploaded unless the visitor asks: the picture is composed in the
page and handed straight to the operating system. With the photobooth switched
on, the same screen offers **Share to the museum's photo wall** — see *The
photo wall* above for the consent step and how a visitor takes it down again.

### Why it is composed rather than screenshotted

Neither half of the picture is in the canvas:

- **The camera feed** is a `<video>` painted *behind* the canvas on the gyro
  path, and on WebXR it is the system compositor's passthrough, which never
  enters our GL context at all. That one has to be asked for by name — the
  `camera-access` session feature, requested in `index.html` — and read back
  inside the very XR frame that handed the texture over.
- **The figure** is in the drawing buffer, which is wiped before the next line
  of JavaScript runs, and during a WebXR session is not the canvas's buffer at
  all but the session's.

So `js/capture.js` fetches both deliberately: it re-renders the scene into an
offscreen target through the live camera's own pose and projection, reads the
camera picture back, and draws feed → figure → logos onto a 2D canvas. The log
says which parts it got: `camera feed: yes, figure: yes`.

`camera-access` is requested as *optional*, so a device that will not grant it
still starts a normal AR session — only the photo's background is lost, and
both the log and the preview say so in as many words.

### The logo strip

Along the bottom of every photo, on a light rounded plate so that dark
artwork — the museum's black crest, the navy CC — reads over any picture:
**IBN · SLIIT Creative Computing · National Museum Colombo**. The same row
shows above the shutter while the figure is standing, so what you frame is
what you get.

**To change them, use the Studio: Settings → Photo logos.** Add (up to five),
replace, rename, reorder or remove; every change is published like any other
edit. *Use the built-in logos* goes back to the three in the app. A transparent
PNG about 400 px tall is right — every logo is drawn at the same height and
keeps its aspect ratio, so wordmarks and square crests mix.

The built-in three are in `assets/logos/` and listed in `branding.logos`
(`js/config.js`); they are what a gallery without Firebase prints, and the
fallback when the Studio has none.

The same `branding` block sets the strip's position, height and spacing, the plate (or a dark gradient)
behind it, and whether it also shows on screen during the floor scene — it does
by default, so what you frame is what you get. `photo` next to it sets the
picture's size, format and file name.

## Adjust — tuning an exhibit in front of the real thing

Numbers guessed at a desk are never right. The gear button (top right, under
🐞) opens a sheet with the exhibit's transform and look on live sliders, and a
**Save to exhibit** that puts them where Export will find them.

It is deliberately not part of the debug log. The log is a wall of text that
covers the very thing you are trying to look at; this takes up half the screen
at most and shows nothing but controls. The log carries on recording underneath
exactly as before — including a line for every save.

### The tabs

| Tab | What is on it |
|---|---|
| **Transform** | Size, Rotate X/Y/Z, Move X/Y/Z |
| **Effects** | Shading (baked/lit), spin, animation |
| **Shadow** | Strength, Follow, and the shadow's shapes — ellipses and rectangles here; pictures are added in the Studio |
| **Video** | Fit, size and nudge for the video on the painting |

**Size** multiplies the exhibit's real height, and the readout shows what that
comes to in metres. **Rotate Y** is the turn about the vertical — the one you
normally want; X and Z tilt the figure. **Move** is in metres from the spot you
put it down on, in the direction you were facing at the time: X to your right,
Y up, Z towards you. Relative to the placement rather than to the room, so the
same numbers mean the same thing wherever in the gallery it gets stood up.

Raising a figure leaves its contact shadow on the floor, which is what a raised
object does. Tilting it does not tilt the shadow either.

### Shaping the shadow

The Studio's floor editor is the better place for this (see **The shadow**
under the floor editor): it adds rectangles and pictures, and a white floor to
see them on. The phone's tab edits the same list — a picture drawn in the
Studio survives a save from the phone.

Out of the box the shadow is one circle, sized automatically from the figure —
exactly what it always was. The **Shadow** tab lets you replace that with as
many soft ellipses as the shape needs: one under the body, one per foot, a long
thin one under an outstretched arm.

Each ellipse has **X** and **Z** (where it sits, in metres from the figure's
feet), **Width** and **Depth** (unequal values stretch it), **Turn**, its own
**Opacity**, and a **Colour** picked from six swatches. The first one you add
copies the automatic circle, so nothing jumps the moment you take control.

**Strength** is the peak opacity of the whole shadow and each ellipse's own
*Opacity* scales it from there, so a secondary blob under a raised arm can be
faint while the body stays solid. Strength at 0 still turns the lot off.

Colour is per ellipse too, and a new one inherits the last one's colour and
opacity, so setting it once carries through. Black suits most rooms; the cool
swatch reads truer under daylight and the warm one under tungsten. They are
fixed swatches rather than a colour picker because a native picker is not
guaranteed to open over an immersive WebXR session.

**Follow** ties the shape to the figure. Off — the default, and how it behaved
before — the ellipses stay put on the floor in metres. On, they grow with the
**Size** slider and turn with the figure's own **Rotate Y**, so rescaling a
model rescales its shadow to match instead of leaving you to redraw it. Pitch,
roll and lift are deliberately left out: a shadow stays flat on the floor
whatever the thing above it is doing. Switching Follow on records the size the
ellipses are at right now, so nothing changes until you move the Size slider.

Removing every ellipse goes back to the automatic circle, which is also what
the portal's **Auto** button next to *Shadow shape* does. That circle is sized
from the figure's live footprint, so it follows the size on its own.

### Getting it into the gallery

**Signed in as staff on the phone** (Settings → Museum staff, as an editor or
above, with the gallery coming from the cloud), **Save to exhibit** writes
straight into the Studio's draft of that exhibit — only the fields Adjust
owns, so a label being edited in the Studio at the same moment is left alone.
It reaches visitors with the next release. The rest of this section is the
offline portal's route.

Otherwise, **Save to exhibit** writes into the offline portal's draft in this
browser — the same draft the portal edits. Then open `admin.html`, press **Export bundle**,
and commit the zip's contents as usual. The values ride along in
`assets/content/content.json` like everything else.

That works when the browser doing the adjusting is the browser holding the
draft — which is the case when you reach the viewer through the portal's
**Preview** button. Adjusting on a phone while the portal lives on a laptop is
the other case, and that is what **Copy** is for: it puts a small block on the
clipboard, and the portal's ⋯ menu has **Paste adjustments…** to take it back.
Matched by exhibit id, never by position, so reordering exhibits cannot
silently retune the wrong one.

**Reset** puts the exhibit back to its saved values.

Everything on the sheet is also editable by hand in the portal's **Settings**,
and the debug log's **Log current values** still prints them all as text.

## Finding the floor

Scene 2 picks one of two engines automatically and says which in the log.

### webxr — Chrome on Android

Real plane detection through WebXR hit-test. The floor is genuinely sensed, and
because the session tracks the camera in 6DoF the figure is anchored to the room:
walk around it and it stays put. Units are metres, measured, not assumed.

Candidate surfaces are filtered so a table does not get mistaken for the floor —
the hit must be near-horizontal (`up.y > 0.85`) and at least `minDropMeters`
below the camera.

Entering this session needs exclusive use of the camera, so MindAR is stopped
first and rebuilt when you go back to the painting.

**Clip planes matter here more than anywhere else.** MindAR sets `near = 10` and
`far = 1e5` on the camera, which is correct in its own units (552 per metre, so
near is 1.8cm). WebXR is in metres, and three.js pushes whatever it finds on the
camera straight into the session:

```js
session.updateRenderState({ depthNear: camera.near, depthFar: camera.far })
```

Entering a session without resetting those puts the near plane at **10 metres**.
Passthrough and the DOM overlay keep drawing, so the page looks completely
alive — and every bit of 3D is clipped away.

Swapping in 0.05/200m once is not enough, because **MindAR's window resize
listener outlives `stop()`** — the library calls `removeEventListener` nowhere,
and registers the handler as `this._resize.bind(this)`, an anonymous bound
function that cannot be removed afterwards. Entering the session resizes the
canvas, that listener fires, and `_resize()` puts `near = 10` right back.

So there are two defences: `_resize` is wrapped before MindAR binds it, and the
planes are re-asserted every frame while an XR engine is running, which heals
the reset whatever causes it. MindAR's values are restored before image tracking
resumes. The log records the swaps, counts any corrections, and reads back the
session's accepted `depthNear` twice.

### gyro — everything else, iOS above all

**iOS Safari has no WebXR at any version**, so on iPhone there is nothing to
sense a plane with. Instead the gyroscope gives the exact direction of gravity,
and the floor is taken to be the horizontal plane `cameraHeightMeters` below the
phone. "Stable" then means a real, checkable thing: the phone is pointed at that
plane and has held still.

**Up comes from gravity, always.** Only the *heading* is taken from the moment
the floor scene opens. It used to keep the phone's whole orientation at that
moment, which made the floor perpendicular to wherever the top of the phone
pointed: right while it was held upright at the painting, and tilted by
however far it was not — so opening the floor scene with the phone already
angled down tilted the floor too, the figure leaned, and it landed nearer or
further than the reticle. That was the iPhone half of "the positioning is
off".

The consequences are worth being clear about:

- The distance to the floor is **assumed**, so if the phone is held much higher
  or lower than `cameraHeightMeters` the figure lands nearer or further than the
  reticle suggested. Tools → **Phone height** fixes that on-device.
- It tracks rotation only. Turning and looking around is accurate; **walking**
  while the figure is placed will drift it, because nothing is measuring where
  you moved to.

This path keeps the camera picture by pausing MindAR's processing rather than
stopping it, so the feed never blinks. If WebXR is tried first and fails, the
camera is rebuilt automatically before the fallback starts.

### Both engines

The same stability gate guards the Place button: the target point must stay
inside a `stableToleranceMeters` ball for `stableSeconds`. Drift out of it and
the button locks again, so you cannot place onto a surface that was never really
there.

```js
floor: {
  useWebXR: true,            // false forces the gyro path everywhere
  cameraHeightMeters: 1.4,   // gyro only — how high the phone is held
  objectHeightMeters: 1.0,   // the figure's real height
  stableSeconds: 1.2,
  stableToleranceMeters: 0.12,
}
```

## The debug log

Tap 🐞 (top right) at any time. The button gets a red badge when errors occur.

- **Copy** — the whole log plus a device header (UA, WebGL renderer, camera
  resolution, secure-context status, codec support) → paste it into chat.
- **Save** — same thing as a `.txt` file, for when clipboard access is blocked.
- **Tools** — live controls: cycle the video fit mode, jump between the three
  scenes without waiting for the real triggers, nudge the video, and set the
  assumed phone height, figure size and figure turn. **Log current values** then
  prints the numbers ready to paste into `js/config.js` — this is how you dial
  things in on the actual device instead of guessing.

It captures `console.*`, uncaught errors, promise rejections, failed resource
loads, every `<video>` event, and the AR lifecycle with timings.

## Compiling targets from the command line

The portal is the normal route. This is the same job from a script, for CI or a
batch of targets:

```bash
cd tools
npm install          # one-off
node compile-target.mjs ../a.png ../b.png -o ../assets/content/targets.mind
```

**The image order on that command line is the exhibit order in `content.json`.**
Get them out of step and every exhibit tracks against the wrong video, which is
exactly the mistake the portal exists to prevent — so if you compile by hand,
edit `content.json` in the same commit.

The compiler prints a feature-point count per target; under ~400 means the image
is too flat or repetitive to track reliably.

(It swaps MindAR's `node-canvas` dependency for a pure-JS decoder, so there is no
native build to fight with. The official
[online compiler](https://hiukim.github.io/mind-ar-js-doc/tools/compile) works too.)

## Troubleshooting

| Symptom | Cause |
|---|---|
| Right artwork, **wrong video** | The tracker and the exhibit order are out of step. In the Studio, Publish recompiles it; with the offline portal, re-export. |
| Studio: "You are not on the team yet" | An admin has to add that Google address under People. The screen sends them a request. |
| Studio: the Google window will not open | The site is not in Authentication → Settings → Authorised domains. |
| Studio Settings: "Storage blocks the guide" | CORS is not set on the bucket — SETUP-FIREBASE.md step 6. Videos will not draw onto paintings until it is. |
| Published, but phones still show the old gallery | It was built but not put live (Publish → Go live), or the phone has not reopened the guide since. |
| Figure stands in the wrong place | Its anchor and position, in the Studio's floor editor. Remember the anchor never moves the figure — the position does. |
| iPhone: figure leaned or landed short | Fixed — the gyro floor now takes up from gravity. An older cached copy: `?sw=0` once, then reload. |
| "Share to the photo wall" never appears | The photobooth is switched off (Studio → Photobooth), or the guide has no Firebase project. |
| A shared photo is not on the wall | It is waiting for a moderator (Studio → Photobooth), unless Auto-approve is on. |
| The guide seems stuck on an old version | Open it once with `?sw=0` to remove the service worker, then reload. |
| Download screen says some files failed | They stream when needed instead; Settings → Offline gallery tries again. A Windows download manager (IDM and the like) can answer media requests with an empty response — it is refused, not kept. |
| "No exhibits yet" on Explore | Nothing is deployed. Add exhibits in the portal, compile, export, push. |
| **More details** opens an empty sheet | That exhibit has no text in the fallback language. The portal marks the card incomplete and blocks Export, so this means a hand-edited `content.json`. |
| Sheet says "Shown in English" | That exhibit has no translation in the chosen language yet. Fill its tab in the portal. |
| **Listen** never appears | No recording was uploaded for that language. There is no text-to-speech fallback, on purpose. |
| The language picker never appears | It is asked once and remembered. Tap the **EN / සි / த** chip in the top bar, or Settings → Language. |
| A language is missing from the picker | It is not in ⋯ → 🌐 Languages, or the deployed bundle predates it. Re-export. |
| Formatting vanished after pasting from Word | Only `h2 h3 p strong em u ul ol li br` survive the sanitiser, by design. |
| Export says an exhibit "still needs…" | The card says exactly what: a target image, a projection, or its details in the fallback language. |
| Portal is empty after it worked | Browser site data was cleared. Import your last exported zip. |
| **Map** or **Feedback** says "still needed" | Neither is built. The panel lists exactly what each one is waiting for. |
| The 🐞 button is not there | Settings → **Debug log** turns it off, and the choice is remembered per device. |
| The 🐞 button sits on the language chip | It should drop to the bottom-right while browsing. If it did not, `index.html` is older than `js/app.js` — hard-refresh. |
| Everything still animates with Reduce motion on | The switch sets `data-motion="off"` on `<html>`; a cached `css/theme.css` will not honour it. Clear the site data. |
| Explore is blank but the log says exhibits loaded | `js/shell.js` did not load. Check the network tab; it is the last script in `index.html`. |
| Leaving AR and going back in shows no buttons | The video is re-confirmed on the way back. If it stays blank for more than 6s the log says why. |
| An artwork will not track | Too few feature points. Compile and read the count on its card. |
| Figure goes dark down one side as you walk around | Its lighting is baked into the texture and the scene light is shading it again. Set *Shading* to **baked**. |
| Two shadows under the figure | The model carries its own. Set Adjust → Shadow → **Strength** to 0. |
| Shadow is a circle under a figure that is not | Adjust → **Shadow** → add ellipses and shape it. |
| Resizing the figure leaves the shadow behind | Adjust → Shadow → **Follow** → *Object*. |
| Shadow looks too hard, or the wrong colour for the room | Drop that ellipse's **Opacity**, or pick a warmer or cooler **Colour**. |
| Figure is the wrong size | *Figure height* is the real-world height; Adjust → **Size** is the quick nudge. |
| Adjust → Save says there is no draft | That browser has never opened `admin.html`. Use **Copy**, then **Paste adjustments…** in the portal. |
| Adjust → Save says the exhibit is not in the draft | The draft and the deployed bundle are different sets. Load what is deployed from the portal's ⋯ menu first. |
| Saved in Adjust but the site is unchanged | Save only reaches the portal draft. Export from `admin.html` and commit, same as any other change. |
| Photo has the figure but no room behind it | The device would not grant `camera-access`, so the WebXR passthrough is unreadable. The log says so. |
| Photo button never appears | It is scene 3 only — place the figure first. `photo.enabled: false` also hides it. |
| Logos show as dashed boxes | A slot with no `src`, and the debug log on (visitors never see the boxes). See **The logo strip**. |
| "Must be served over https" | Camera is blocked on plain http. Use the Pages URL. |
| Camera never starts on iOS | Opened inside Instagram/Facebook/etc. Those in-app browsers block `getUserMedia` — open in Safari. |
| Permission was denied once | iOS: Settings → Safari → Camera. Android: tap the padlock in the address bar → Permissions. |
| Target never locks | Poor light, glare on glass, or the painting is too small in frame. Fill about half the screen with it. |
| Video plays but is misaligned | Use Tools → nudge, then paste the printed values into `js/config.js`. |
| Video never starts | Send the log — it records `readyState`, `networkState` and the media error code. |
| "Place AR figure" never appears | The floor is not being found. On the gyro path the phone must actually point down at it; on WebXR, poor light or a plain glossy floor gives ARCore nothing to lock onto. |
| Figure lands nearer or further than the reticle | Gyro path only: `cameraHeightMeters` does not match how you hold the phone. Tools → Phone height. |
| Figure drifts when you walk | Expected on the gyro path — rotation only. Android gets 6DoF through WebXR. |
| Scene 2 shows a black screen | The camera did not come back after WebXR. The log says so; set `floor.useWebXR: false` to skip WebXR entirely. |
| Reticle and figure invisible, everything else fine | Clip planes. `XR render state @5s: depthNear=…` should read ~0.05m; if it says 10m, send the log. |
| Nothing happens on iOS when entering 3D | Motion access denied. Settings → Safari → Motion & Orientation Access. |

## Notes

- A-Frame and MindAR load from jsDelivr, so the first visit needs a network
  connection; the service worker keeps them, with the rest of the app, for
  every visit after.
- The video has no audio track, which is what lets it autoplay on both platforms.
- Tracking is all on-device; no camera frames leave the phone.
