# The Last Herald: the website

The promotional website for **The Last Herald**, a free point-and-click adventure: three kids from a Swedish sawmill town find a starship under a hill in October 1987.

**https://sideblabs.com/last-herald/**

It's a folder of the [sideblabs.com](https://github.com/logge/sideblabs.com) repository. (The first one, https://logge.github.io/last-herald/, from the `last-herald` repository, is retired: change the site only here.)

- `index.html`: the game: the story, the kids, pictures, what's in it, and where to get it.
- `walkthrough.txt`: the text walkthrough, a copy of `docs/walkthrough.txt` in the game's repository. The last section of `index.html` links to it, and shows the top of the file. Copy it again when it changes there.
- `privacy/`: the privacy policy, **https://sideblabs.com/last-herald/privacy/**, the address Google Play has (and later the App Store).
- `watchfaces/privacy/`: the privacy policy of the watch faces Sunward, Walkies and Roomie (from the [watchfaces](https://github.com/logge/watchfaces) repository's `store/privacy-policy.md`), **https://sideblabs.com/last-herald/watchfaces/privacy/**, for their Google Play listings. Nothing on the site links to it.

It's plain HTML and CSS, served as it is by GitHub Pages from the `main` branch: no build step. It loads nothing from other sites (the font, Pixelify Sans, is in `fonts/`, under the SIL Open Font License in `fonts/OFL.txt`), and has no cookies or analytics. The one exception is the game itself: the "Play it here" section is a picture and a button, and only when the button is pressed does it load itch.io's player (`https://itch.io/embed-upload/20450633`, the browser build's upload on itch.io; a new upload gets a new number, so change it in `index.html` when the build is replaced). The privacy policy says so.

## The stores

The buttons at the top are plain links in `index.html`, so that they work in a browser that runs no scripts (an Amiga's own, for one: they used to be filled in by `js/site.js`, and said "Coming soon" there). Google Play, itch.io and the Amiga are live; the App Store is still to come, and a comment over its button says what to change when it's there.

## On the Amiga

The Amiga 1200 version (from the game's port, its `release.sh`) is a release of the `sideblabs.com` repository on GitHub, `last-herald-amiga-1.13`, with two zips: with voices and without. The two download buttons in the "On the Amiga" section link to them, and the "Amiga 1200" button at the top goes to that section; a new version is a new release, its addresses and sizes in `index.html`. The section's picture, `assets/amiga/square.png`, is the Amiga's own display (320 x 256, from its demo film), shown large, its pixels sharp; it and the film button link to the demo film (https://www.youtube.com/watch?v=VHJVSludNbY). A plain click plays the film in a window on the page (the links' `data-film`, and the end of `js/site.js`), from YouTube's youtube-nocookie.com player. Both are links: nothing loads from GitHub or YouTube until they're pressed.

## The trailer

The trailer (https://www.youtube.com/watch?v=2ISAlMZBvYg) is on the page twice: "Watch the trailer" under the stores' buttons at the top, and the picture of the square beside the story, with a play button on it. Both are links to it on YouTube with `data-film`, so a plain click plays it in a window on the page (the end of `js/site.js`).

## The film about the new graphics

The section before the Amiga's has the film where the kids notice the new graphics (https://www.youtube.com/watch?v=avCPCyTSnN8), a link with `data-film` like the trailer's. Its picture, `assets/new-look.webp`, is from the film, 15 seconds in, with the play button off to the side (`aside`), so it doesn't cover Danny.

## Playing it here

Under the story, the game can be played on the page, in itch.io's player for the browser build: `data-src` on the `.player` in `index.html`, `https://itch.io/embed-upload/20450633`. That number is the upload's on itch.io, so it changes if the zip there is deleted and a new one uploaded: then put the new one in (it's in the address of the game's frame on the itch.io page, `html-classic.itch.zone/html/<number>/`). Pushing new builds with itch.io's `butler` keeps the same upload, and the same number.

## The picture at the top, alive

The picture at the top moves as the game's title screen does: clouds drifting, smoke from the chimneys, the glow in the hill breathing with motes of light rising from it, the lake shimmering, a glint across the name every eight seconds, and the kids breathing. It isn't a film: `js/title.js` is the game's own code for its title screen (`art/title.ts`, put on the page by `ui/stage.ts`, the kids by `engine/actor.ts`), laid exactly over the still picture, with the date under the name as text over it, as in the game. It begins once the page has loaded. On a slow phone it draws half as often, and if that's still too much it's taken away again. The still picture, `assets/screens/1-title.webp`, is what's there before the script has loaded, without scripts, and for anyone who has asked their device for less movement. It draws at most 30 times a second, and only while the picture is on the screen.

`js/title.js` is built from `tools/title.ts`, which says how at its top: it needs the game's repository checked out beside this one. Build it again if the game's title screen changes.

## The pictures

They're all made by the game's repository, checked out beside this one as `adventure`: `node tools/release/site.mjs` there puts them here. The screenshots (as WebP), the icon and the feature graphic are the store pictures (its `store/`); the square beside the story is the site's own; `assets/icon.png` is the icon by itself, round, for the browser's tab and the bars; and `assets/tracks/last-herald.webp`, for the hub's page, is the title picture at half the size.

The kids in `assets/kids/` are drawn by the game's own code (its `art/fine.ts`), from the side, moving as they do in the game when they stand about: a blink, a breath every three seconds, and something of their own. Sofia checks her compass, Danny holds his boombox over his head, its speakers pumping, Benjamin puts his headphones on and nods along. Each is `<kid>-frames.png`: six seconds as 48 frames of an eighth of a second, side by side, every frame cut to the same box with the feet in the same place. The page shows a frame at a time, three times its size (the `.sprite` in `css/site.css`, which takes a frame's size from `--wide` and `--tall` on the element; the tool says what they are). With reduced motion asked for, they stand still, in the frame `--still`.
