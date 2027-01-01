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
| Landing | Plain URL shows the landing with Begin the tour and Staff sign-in (no Visitor gallery while `photoWall` is off). Begin enters the guide; reload in the same tab skips it. A link with `?` or `#` skips it. | | | | | |
| Language | Language screen lists languages; choosing one changes the text; the choice is remembered next visit. | | | | | |
| Scanning | Camera starts, permission prompt works, pointing at each of the ten framed prints finds the right one within a few seconds, from the front, from the side and in dim light. | | | | | |
| Not found | Point at a bare wall for ten seconds: small pictures of the paintings appear. Tap one: AR opens with its figure. Point at a painting instead: the pictures go away. | | | | | |
| Video | The painting's video plays over it, with sound, and stops when the target is lost. | | | | | |
| Floor AR / Google AR | View in AR opens the floor scene. On Android phones where the browser has no AR (the floor hint drifts with the gyro), "View in your space with Google AR" appears under the hint; it opens Google's AR viewer with the figure and Back returns to the guide. It never appears on iPhone or where browser AR works. | | | | n/a | |
| Placing | Tap Place puts the figure on the floor at life size; drag, twist and pinch work; Real size resets. Compare a figure with a person: life size, never a giant. Android: aim at a table first, the figure must not stand on it. iPhone: + and − make her bigger and smaller with her feet in place. | | | | | |
| Shadow | A soft shadow sits under the figure on the floor and follows it. | | | | | |
| Light and contact shadow | Browser-AR phones: walk the figure from a bright window to a dim corner; it brightens and dims with the room, its shadow leans away from the light, and a darker soft patch shows right where the feet meet the floor. Close and reopen AR: lighting looks as before. | | | | n/a | |
| Photo and share | Take photo: figure, logo strip along the bottom, no black frame. The room is in it. **Save or share** opens the phone's share menu; the image saves and can be sent. | | | | | |
| Approval on the wall (only while `photoWall` is on) | A photo submitted for the gallery shows as pending, and appears in the Visitor gallery only after staff approve it in the Studio. | | | | | |
| Close button | In floor AR: X closes the camera. While "Starting camera": X is visible, tappable and works. With the details sheet open: first tap closes the sheet, second closes the camera. | | | | | |
| Double tap | Double tap X quickly: camera closes once, you stay on the site (do not leave to the previous page). | | | | | |
| Back | Back from a painting goes to Explore; from the floor goes to the scan; from the scan closes the camera onto the painting; never off the site until the first screen. | | | | | |

## Release steps

1. Tests: `cd tests/e2e && npm install && npm test` and `npm run test:cloud`
   (Firebase emulators, needs Java 21) must both pass fully.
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
