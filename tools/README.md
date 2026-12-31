# Target compiler

Rebuilds `assets/content/targets.mind` from the source images.

The portal's **⚙ Compile targets** does the same job in the browser and is the
normal route; this is for a build server, or for a set too large to compile in
a tab.

```bash
npm install                                                   # one-off
node compile-target.mjs ../assets/content/*-target.png -o ../assets/content/targets.mind
```

**The order of the images is the order of the exhibits in `content.json`.**
`targetIndex` is a position, not a name, so compiling them in a different order
leaves every exhibit tracking against the wrong one.

Accepts `.png` and `.jpg`.

MindAR's own offline compiler depends on `node-canvas`, a native module needing a
C++ toolchain. It only uses canvas to turn the image into RGBA pixels, so this
script decodes with `pngjs` / `jpeg-js` and hands the compiler a small canvas
stand-in instead — same output, no native build. Install with `--ignore-scripts`
if npm still tries to build the transitive `canvas` dependency.

The run prints a feature-point count per target. Under ~400 points means the
image is too flat or repetitive to track reliably.

# Shadow baker

Bakes a realistic floor shadow for every exhibit figure and ships it with the
figure:

```bash
npm install                     # one-off
node bake-shadows.mjs           # every exhibit with a figure
node bake-shadows.mjs sigiriya-ex04 sigiriya-ex08   # just these
```

For each figure in `assets/content/content.json` it renders the figure from
straight above in thin slices of height, across the whole animation, and sums
them: the feet and hem give a dark, crisp contact shadow, the body above a wide
soft one - the shadow of a broad gallery light. It writes
`<figure>-shadow.png` beside the `.glb` and points the exhibit's model at it
(one picture shadow that turns and scales with the figure).

Re-run it whenever a figure changes, commit the pictures, then in the Studio
use Exhibits > **Update from the repo**: it uploads the new shadows into
Storage with their figures (a re-baked shadow alone counts as a change).

## Living paintings

`living_painting.py` puts a video made in Google Flow (or a tool like it) back
into its painting, so that it lies exactly on the print:

```bash
python living_painting.py painting.png flow.mp4 out.mp4 --box 0 .2185 1 .563 --strip .5
```

Give Flow the painting as both first and last picture. `--box` is where the
painting sits in Flow's 16:9 frame, `--strip` how much of its height that shows,
`--still` an area that must not move. Needs opencv-python, numpy and ffmpeg.
