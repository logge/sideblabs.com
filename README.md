# Side B Labs: the website

The hub for Side B Labs, Peter Logarn's independent software studio: one page that lists every project as a track on side B of a tape, and the websites of two of them, The Last Herald and ThreadMix Auto DJ, in folders of their own.

**https://sideblabs.com**

It's plain HTML, CSS and a little JavaScript, served as it is by GitHub Pages from the `main` branch: no build step. The hub's page loads nothing from other sites until you ask it to (the font, Pixelify Sans, is in `fonts/`, under the SIL Open Font License in `fonts/OFL.txt`), and has no cookies or analytics. Two things do reach another site, each when you press it: a film plays from YouTube (its no-cookie player) in a window on the page, and the contact form is sent through Web3Forms. (The two project sites each load one thing: The Last Herald loads itch.io's player when its play button is pressed, and ThreadMix asks GitHub for the number of its newest version.) The one thing it keeps in the browser is the tape type you chose (Normal or Chrome: the light or the dark colours), in `localStorage`.

- `index.html`: the page. Each project is an `<article class="track">`.
- `css/site.css`: the look. The colours of both tape types are at the top.
- `js/site.js`: the tape type switch, the deck at the bottom that says which track is playing, the tape that winds from one reel to the other as you scroll, the window films play in, sending the contact form, and Gremlin's moods. The page works without it: the films are then ordinary links to YouTube.
- `assets/tracks/`: the tracks' pictures.
- `404.html`: the page for an address that isn't there.
- `last-herald/`: The Last Herald's website, with its privacy policy (`last-herald/privacy/`) and the watch faces' (`last-herald/watchfaces/privacy/`). See [Two sites in folders](#two-sites-in-folders).
- `threadmix/`: ThreadMix Auto DJ's website.
- `robin-coco/`: Robin & Coco's website, with its privacy policy (`robin-coco/privacy/`). See [Robin & Coco](#robin--coco).
- `armada-zero/`: Armada Zero: Firestorm's website, with its privacy policy (`armada-zero/privacy/`). See [Armada Zero](#armada-zero).
- `cozy-chaos/`: Cozy Chaos: Pixel Fireplace's website, with its privacy policy (`cozy-chaos/privacy/`). See [Cozy Chaos](#cozy-chaos).
- `tools/make_images.py`: draws the icons and the link-preview picture (`assets/og.png`). Run it again if the look changes: `python tools/make_images.py` (it needs Pillow).

## To see it on your own computer

```
python -m http.server 4173
```

and open http://localhost:4173.

## The tracks

A track in `index.html` has:

- `id`: its address on the page (`sideblabs.com/#threadmix`).
- `data-n` and `data-title`: what the deck at the bottom shows while it's playing.
- a class from `a1` to `a5`: which of the five stripes is its colour.
- `<span class="status live">`, `wip` or `soon`: the colour of the square before its status (green, orange or blue). The words are whatever you write.
- an `.art` (a link, if the project has somewhere to go), the `.notes`, the `.tags`, and `.links` if there are any.

The first six are full width. The ones in `<div class="b-grid">` are the smaller ones, two to a row; add `small` to the track's classes there.

To add a project: copy a track, give it the next number, and change the "Ten projects" in the hero, the "10 tracks" under Tracklist and on the cassette's label (`independent software · 10 tracks`, in the `<svg>` in `index.html` and in `tools/make_images.py`).

**When something comes out:** Ensemble Reader says "Coming to Google Play", and has no links yet. When it's live, change the status to `<span class="status live">Released</span>` and add, after the tags:

```html
<p class="links">
  <a class="btn" href="https://play.google.com/store/apps/details?id=...">Google Play</a>
</p>
```

Where the pictures come from:

| Track | Picture | From |
|---|---|---|
| The Last Herald | `last-herald.webp` | the game's title screen, at half the size of the store's screenshot (`tools/release/site.mjs` in the game's repository makes it) |
| The Last Herald 2 | `last-herald-2.webp` | `last-herald-2/shots/title.png` |
| Armada Zero: Firestorm | `armada-zero.png` | drawn from the game's own art (`tools/store/make_site_art.py scene` in the game's repository, `spaceshooter`) |
| Robin & Coco | `robin-coco.png` | the Play feature graphic (`watchfaces/store/roomie`) |
| ThreadMix Auto DJ | `threadmix.webp` | the turntable visualizer (`threadmix/assets/shots`) |
| Cozy Chaos: Pixel Fireplace | `cozy-chaos.png` | the Play feature graphic (`holidayfireplace/store`) |
| ESP32 projects | `gremlin-moods.png` | Gremlin's 15 moods in a row, 32 x 24 each, from `esp32/tools/sprite_preview.py`. `js/site.js` has the list of moods it shows, and which frame each is |
| The Last Herald on the Amiga | `amiga.png` | the Amiga's own display (`last-herald/assets/amiga/square.png`) |
| D&D character sheet | none | drawn in the page (the `<svg class="arcane">`). Replace it with a screenshot when there's one to show |
| Ensemble Reader | `ensemble-*.webp` | the Play screenshots (`bookreader/store/graphics`) |

## Films

Any link on the hub to a film on YouTube (`https://www.youtube.com/watch?v=...`) plays in a window on the page instead of leaving it: nothing else is needed than the link. A picture that is such a link (the Amiga's) gets a play button drawn over it. With Ctrl or a middle click the link opens on YouTube as usual.

The sites in folders do the same for a film link that has a `data-film` attribute (its title, shown under the film): Robin & Coco's two films, and the Amiga film on The Last Herald's page. ThreadMix's video is the picture at the top of its page, with a play button on it.

## The contact form

There's no email address on the page, or anywhere in these files, so that address collectors don't find one. "Write in" is a form, sent by [Web3Forms](https://web3forms.com), which passes each message on by email to the address its access key belongs to.

The key is in `index.html`, in the form: `<input type="hidden" name="access_key" value="...">`. It's meant to be public: all it can do is send a message to that address. For the messages to go somewhere else, enter the new address on web3forms.com and put the key they mail you there instead.

The form has a hidden box named `botcheck` that people don't see and robots tick, which Web3Forms uses to drop their messages. Should spam get through all the same, Web3Forms can add a captcha to the form (their documentation says how).

The Last Herald's footer and the two privacy policies link to the form too, instead of giving an address.

## Two sites in folders

`last-herald/` and `threadmix/` are the websites of those two projects, copied from their own repositories (`logge/last-herald` and `logge/threadmix`) so that everything is under one domain: `sideblabs.com/last-herald/` and `sideblabs.com/threadmix/`. Each has a README of its own with how it works. What was changed in the copies: the addresses for link previews (`og:image`, `og:url`) and a `canonical` link, which name sideblabs.com, and the way back to Side B Labs: a link at the top of every page (over the corner of The Last Herald's title picture and in its privacy pages' bar; first in ThreadMix's bar) and one in each footer.

The two old repositories are still there and still published, because things point at them:

- Google Play had the watch faces' privacy policy as `https://logge.github.io/last-herald/watchfaces/privacy/`. The same page is at `https://sideblabs.com/last-herald/watchfaces/privacy/`: give the Play Console that instead, if it hasn't got it. (The Last Herald's listing has its page here already.)
- ThreadMix's installers are the `threadmix` repository's releases. The download buttons point there, and that doesn't need to change. (The Amiga version of The Last Herald is a release of this repository.)

The Last Herald's old site is retired: change it only here. ThreadMix's has to be changed in both for as long as both are up. Now that the domain is up, the old ones could be replaced by a page that sends visitors on to the new address.

## Robin & Coco

`robin-coco/` is Robin & Coco's own small site, **https://sideblabs.com/robin-coco/**, made here (it has no repository of its own). It looks like the app: its sunset bands, its sand, the cream and ink of Robin's speech bubbles, and its own pixel font (`robin-coco/fonts/roomie_pixel.ttf`, from the watch face's `roomie/src/main/res/font`). The page runs through a day on the island: blue sky at the top, the sand, dusk in bands, and night at the foot.

- `index.html`: the page. The bar at the top, on every page, has the way back to Side B Labs; the foot has it again.
- `privacy/`: its privacy policy, **https://sideblabs.com/robin-coco/privacy/**. It's the watch faces' policy (`watchfaces/store/privacy-policy.md`) told for Robin & Coco alone: the same facts, with nothing of Sunward or Walkies. It gives no email address: its Contact links to the hub's form. If the app's policy changes, change both.
- `css/site.css`: the look. The island at the top is laid out in pixels of the art (`--u`, three screen pixels to one on a wide screen, two on a narrow one), so every sprite is drawn sharp.
- `js/site.js`: the sky of the visitor's own hour over the island (day, dusk from 17, night from 21 to 6; the pictures are in `css/site.css`), what Robin says, poking her (her six snaps, from the watch face's `tools/roomie/robin.py`), and the window the films play in (a link with `data-film`).
- `assets/sprites/`: the app's own art, from the watch face's `tools/roomie/pixellab`, each cut to its edges: the island's things, and Robin standing, shaking her fist and dancing, each a strip of frames with her feet on its bottom edge (`robin-idle.png` 4 frames of 96, `robin-huff.png` and `robin-dance.png` 9 of 132). The hut, the skies (`sky-*.png`) and the sea (`sea-*.png`, its top 32 rows) are the phone app's (`roomie-phone/src/main/assets/roomie/`: `island/scene` and `scene`), the skies and the sea with their mirror image on both sides, so that they repeat without a seam on a wide screen.
- `assets/watch/` and `assets/phone/`: the Play screenshots (`watchfaces/store/roomie`), the watch's at half their size. `assets/film.png` is the promo film's thumbnail, `assets/og.png` the Play feature graphic.

It's on Google Play: https://play.google.com/store/apps/details?id=dev.logge.roomie

Google Play has the watch faces' privacy policy as `https://logge.github.io/last-herald/watchfaces/privacy/` (the copy here is at `/last-herald/watchfaces/privacy/`). Robin & Coco's listing can be given `https://sideblabs.com/robin-coco/privacy/` instead.

## Cozy Chaos

`cozy-chaos/` is Cozy Chaos: Pixel Fireplace's own small site, **https://sideblabs.com/cozy-chaos/**, made here (the app's repository is `holidayfireplace`). It looks like the app: the cabin's log wall, the stream's red LIVE, and the room itself at the top, on a TV.

- `index.html`: the page. The bar at the top, on every page, has the way back to Side B Labs; the foot has it again.
- `privacy/`: its privacy policy, **https://sideblabs.com/cozy-chaos/privacy/**, the address to give Google Play. It's the app's own (`holidayfireplace/store/privacy-policy.md`) with the headings the other policies here have. It gives no email address: its Contact links to the hub's form. If the app starts saving or sending anything, change it here first.
- `css/site.css`: the look. Its type is the hub's Pixelify Sans (`fonts/`).
- `js/room.js`: the fireplace at the top, alive. It's the app's own engine in JavaScript (its `engine/`: `Fire.kt`, `RoomLight.kt`, `Halo.kt`, `Window.kt`, `Hearth.kt`, `Billows.kt`, `Figures.kt`, `Scene.kt`, `Stage.kt`, `Badge.kt`, `Broadcast.kt`, and five of `engine/gags/`: the police lights, the house moving, the fire walking out, the avalanche and the signal lost), drawing the room at its own size, 320 x 180. The gags with characters (the man in the trench coat) aren't in it: they're in the pictures. It uses the app's random numbers too, so the same seed gives the same frame, and the two can be compared (`tools/render/` in the app's repository draws the app's). If the app's fire or a gag changes, change it here too.
- `js/site.js`: puts it on the page, over the still picture, twenty times a second while it's on the screen: the room on one canvas (tilted and shaken as the camera is), the badge on another (it never tilts). A press on it, or on the button under it, starts the next gag; left alone, the first comes after 20 seconds, as on the app's wallpaper. Without scripts, or with reduced motion asked for, the still picture stays.
- `assets/room.png`: the room as the app has it (`fireplace/src/main/res/drawable-nodpi/room_cabin_1_wide.png`): no flames painted in, and the logs in front of the fire marked by an alpha of 254, which `js/room.js` reads, so keep the file as it is (don't optimise it). `light.png` is how the light falls on it (`room_cabin_1_wide_light.png`): its colours are numbers, so keep them exact. `journey.png` is the four views from the window side by side (`view_*.png`, and the forest again), `sky.png` what's above them (`view_sky.png`), `snowman.png` the avalanche's, `plate.png` and `nutcracker.png` what stands about (`prop_plate_full.png`, `glance_nutcracker.png`).
- `assets/still.png`, `assets/tv/`, `assets/phone/` and `assets/gags/`: pictures from the app (`tools/render/` in its repository, with `badge=1`), at the room's own size (320 x 180 for a TV, 216 x 384 for a phone) and shown with their pixels sharp. `assets/title.png` is the name as the store's pictures have it (`tools/store_art.py`'s `title`), `assets/og.png` the Play feature graphic.

It's on Google Play: https://play.google.com/store/apps/details?id=com.sideblabs.fireplace

`cozychaos/privacy/` only sends visitors on to `cozy-chaos/privacy/`: it's the address the app's own menu opens, so keep it.

## Armada Zero

`armada-zero/` is Armada Zero: Firestorm's own site, **https://sideblabs.com/armada-zero/**, made here (the game's repository is `spaceshooter`). It has been out since December 2026: on Google Play for Android, and on itch.io for Windows and Linux.

- `index.html`: the page. The links to the two stores are in it twice, at the top and under "Get the game"; the hub's track has them too.
- `privacy/`: its privacy policy, **https://sideblabs.com/armada-zero/privacy/**. It says the same as the game's Data safety form in the Play Console (`docs/DATA_SAFETY.md` in the game's repository): if one changes, change the other.
- `css/site.css`: the look. Plain HTML and CSS, no scripts. Its type, `fonts/armada-pixel.ttf`, is the game's own pixel font, built by `tools/make_font.py`.
- `assets/`: all the pictures but Vega's, Brick's and Wren's portraits are made by `python tools/store/make_site_art.py`, run in the game's repository with this one beside it: the burning title (filmed from the game's own code), the scene at the top and its smaller one for phones, the link preview, the screenshots, the pilots, the ship and the icons. Run it again when the game's look changes. The scenes are kept at the game's own pixel size, and the page draws them larger with sharp edges.

## Publishing

On GitHub: **Settings > Pages > Build and deployment > Deploy from a branch**, `main`, `/ (root)`. Every push to `main` is live a minute later.

## The domain

The site is at **https://sideblabs.com**. The `CNAME` file in this repository is what tells GitHub Pages so (GitHub wrote it, from **Settings > Pages > Custom domain**); the old address, `logge.github.io/sideblabs.com`, sends visitors on to the domain. Everything on the pages uses relative addresses; only the link-preview pictures' addresses and the 404 page's link home name the domain.

The DNS records at the domain's registrar, should they ever need to be set again:

| Type | Name | Value |
|---|---|---|
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |
| CNAME | `www` | `logge.github.io` |

**Enforce HTTPS**, under the custom domain in Settings > Pages, sends anyone who arrives by `http://` on to `https://`.
