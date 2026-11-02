# Release checklist

Automated tests cannot prove the camera, gyroscope or Scene Viewer work on real
phones. Run this matrix by hand before every release. Mark each cell
Pass / Fail / n/a and note the build (service worker version) tested.

## Devices

| # | Device | Browser |
|---|--------|---------|
| 1 | Samsung Galaxy S23 FE | Chrome |
| 2 | Samsung Galaxy S26 | Chrome |
| 3 | Mid-range Android (Pixel or Redmi) | Chrome |
| 4 | iPhone | Safari |
| 5 | Any Samsung | Samsung Internet |

## Matrix

Use a fresh tab (or clear site data) so the landing shows. Rows marked
"Android only" are n/a on the iPhone.

| Area | What to check | S23 FE | S26 | Mid-range | iPhone | Samsung Internet |
|------|---------------|:--:|:--:|:--:|:--:|:--:|
| Landing | Plain URL shows the landing with Begin the tour, Visitor gallery and Staff sign-in. Begin enters the guide; reload in the same tab skips it. A link with `?` or `#` skips it. | | | | | |
| Language | Language screen lists languages; choosing one changes the text; the choice is remembered next visit. | | | | | |
| Scanning | Camera starts, permission prompt works, pointing at each painting finds it within a few seconds. | | | | | |
| Video | The painting's video plays over it, with sound, and stops when the target is lost. | | | | | |
| Floor AR / Scene Viewer | Gyro devices: View in AR opens the floor scene, and "Open in Google AR" (`#nativeArBtn`) appears on Android only. Without a gyro or WebXR, the Scene Viewer link opens and returns to the guide. | | | | n/a | |
| Placing | Tap Place puts the figure on the floor at life size; drag, twist and pinch work; Real size resets. | | | | | |
| Shadow | A soft shadow sits under the figure on the floor and follows it. | | | | | |
| Photo and share | Take photo: figure, logo strip along the bottom, no black frame. Share sheet opens; the image saves. | | | | | |
| Approval on the wall | A photo submitted for the gallery shows as pending, and appears in the Visitor gallery only after staff approve it in the Studio. | | | | | |
| Close button | In floor AR: X closes the camera. While "Starting camera": X is visible, tappable and works. With the details sheet open: first tap closes the sheet, second closes the camera. | | | | | |
| Double tap | Double tap X quickly: camera closes once, you stay on the site (do not leave to the previous page). | | | | | |
| Back | Back from a painting goes to Explore; from the floor goes to the scan; from the scan closes the camera onto the painting; never off the site until the first screen. | | | | | |

## Release steps

1. Tests: `cd tests/e2e && npm install && npm test` must pass fully.
2. Bump the service worker cache version (`SHELL_VERSION` in
   `sw.js`) so installed phones fetch the new files. Check `git diff` shows it.
3. Commit, push and deploy the site (and the Studio, if it changed).
4. Smoke test the live URL on one phone with a fresh tab, then on a phone that
   already has the old version installed: it must pick up the new version
   after a reload or two.
   - Landing shows, Begin tour works.
   - One painting scans and its video plays.
   - Floor AR (or Scene Viewer) opens, the figure places, a photo is taken.
   - Close and Back behave as above.
   - Studio sign-in page loads from "Staff sign-in".
5. If the smoke test fails, roll back to the previous commit, bump the service
   worker version again and redeploy.
