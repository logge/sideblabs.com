// The picture at the top of the page, alive as it is on the game's title screen: the game's own
// code for it (its art/title.ts, put on the page by its ui/stage.ts, the kids standing on it by
// its engine/actor.ts), laid over the still picture.
//
// This is the source of ../js/title.js. It needs the game's repository (the-last-herald) checked
// out beside this one, as `adventure`; from this repository's folder:
//   ../adventure/node_modules/.bin/rolldown last-herald/tools/title.ts --file last-herald/js/title.js --format iife --minify
import { titlePicture, edgesLit } from '../../../adventure/src/art/title';
import { peopleOn } from '../../../adventure/src/render';
import { Stage } from '../../../adventure/src/ui/stage';
import { c } from '../../../adventure/src/engine/palette';
import { Surface } from '../../../adventure/src/engine/surface';
import { Actor } from '../../../adventure/src/engine/actor';
import { SOFIA, DANNY, BENJAMIN } from '../../../adventure/src/art/cast';
import type { RigDef } from '../../../adventure/src/art/rig';

const W = 320, H = 180;
/** Frames a second, at most: everything moves by the clock, so fewer frames is only fewer steps. On a slow phone it's half as many, and if that's too much for it too, the still picture is left as it is. */
const FPS = 30, SLOW = 15, TOO_LONG = [0.6 / FPS, 0.7 / SLOW];
/** How far into the title screen it begins: everything has come into its place by then, as in the still picture. */
const FROM = 9;

function start(art: HTMLElement) {
  const live = document.createElement('div'), date = document.createElement('p');
  live.className = 'title-live';
  live.setAttribute('aria-hidden', 'true'); // the still picture under it has the words for it
  date.textContent = 'Granvik, 21 October 1987'; // on the title screen it's text over the picture, too
  art.append(live);

  const picture = titlePicture(), stage = new Stage(live), frame = new Surface(W, H), depth = { z: new Uint16Array(W * H), w: W };
  live.append(date);
  frame.fill(0, 0, W, H, () => c('ink', 0)); // (all of it is under the picture's planes)
  const rigs: Record<string, RigDef> = { sofia: SOFIA, danny: DANNY, benjamin: BENJAMIN };
  const kids = picture.kids.map(([id, x, y]) => {
    const k = new Actor({ id, name: id, color: '#fff', x, y, rig: rigs[id] });
    k.setPose('stand', 0, 1e9); // just standing and looking, as on the title screen
    k.view = 'back'; // looking out over the valley, away from us
    return k;
  }).sort((a, b) => a.y - b.y);

  // The stage draws it a whole, even number of the screen's pixels to each of the game's (the
  // picture's own are half as big), at least as large as it's shown, and then it's brought down
  // to fit exactly over the still one
  const fit = () => {
    const wide = live.clientWidth, dpr = devicePixelRatio || 1;
    if (!wide) return;
    const k = Math.max(2, Math.min(8, 2 * Math.ceil((wide * dpr) / W / 2 - 0.02)));
    if (stage.fixed !== k || stage.scale !== k / dpr) { stage.fixed = k; stage.fit(); }
    stage.root.style.transform = `scale(${wide / (W * stage.scale)})`;
  };

  const paint = (t: number) => {
    fit();
    const { shots, lighting, move: [dx, dy] } = picture.at(t), people = peopleOn(frame, kids, t).map((p) => ({ ...p, ox: p.ox + dx, oy: p.oy + dy })), edges = edgesLit(people);
    stage.present(frame, lighting, depth, people.flatMap((p, i) => [p, edges[i]]), shots, [], { feet: [], t, covered: true });
  };

  // Only while the picture is on the screen (and the tab's showing: the browser sees to that)
  let seen = true, last = -Infinity, fps = FPS, took: number[] = [];
  if ('IntersectionObserver' in window) new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; }).observe(art);
  const t0 = performance.now();
  const loop = (now: number) => {
    if (seen && now - last >= 1000 / fps - 3) {
      last = now;
      paint(FROM + (now - t0) / 1000);
      took.push((performance.now() - now) / 1000);
      if (took.length === 24) {
        const usual = took.sort((a, b) => a - b)[12];
        took = [];
        if (fps === FPS && usual > TOO_LONG[0]) fps = SLOW;
        else if (fps === SLOW && usual > TOO_LONG[1]) return live.remove();
      }
    }
    requestAnimationFrame(loop);
  };
  paint(FROM);
  requestAnimationFrame(() => { live.classList.add('on'); requestAnimationFrame(loop); });
}

const art = document.querySelector<HTMLElement>('.hero-art');
// Not for someone who has asked for less movement: the still picture stays
if (art && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  // Painting it takes a moment, so it waits till the page is there and has nothing else to do
  const begin = () => { try { start(art); } catch { art.querySelector('.title-live')?.remove(); } };
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 2000 }) : setTimeout(begin, 200));
  if (document.readyState === 'complete') idle();
  else addEventListener('load', idle);
}
