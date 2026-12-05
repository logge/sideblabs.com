/*
 * The fireplace, as the app runs it: its fire, the room lit by it, snow past the window, the tree's lights, the
 * stream's badge, and five of the things that happen. It's the app's own engine (Fire, Scene, Stage, Badge,
 * Broadcast and the gags Police, MovingHouse, WalkingFire, Avalanche and SignalLost) in JavaScript, drawing the room
 * at its own size, 320 x 180, a pixel to a pixel. js/site.js puts it on the page.
 *
 * Pictures are { w, h, data }: data is RGBA, four bytes a pixel.
 */
(function (root) {
  'use strict';

  var W = 320, H = 180;
  var STEP = 0.05;

  // Where things are in the room's picture (the app's Room.kt)
  var FIRE = { l: 136, t: 80, r: 184, b: 122 };
  var WINDOW = { l: 255, t: 19, r: 308, b: 95 };
  var GLASS = 70;
  var LIGHTS = [[0, 0, 78, 150], [78, 28, 244, 52]];
  var REACH = 170, GRATE = 137, HEARTH = 144, FLOOR = 177;
  var FIRE_CX = (FIRE.l + FIRE.r) / 2, FIRE_CY = (FIRE.t + FIRE.b) / 2;
  var WIN_CX = (WINDOW.l + WINDOW.r) / 2, WIN_CY = (WINDOW.t + WINDOW.b) / 2;
  var VIEW_W = 128;

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /** 0 before a, 1 after b, eased in between. */
  function smooth(a, b, t) {
    var k = clamp((t - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  }

  /** Ordered (Bayer) dithering: a threshold per pixel, -0.5..0.5. */
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return v / 16 - 0.5 + 1 / 32; });
  function dither(x, y) { return BAYER[(y & 3) * 4 + (x & 3)]; }

  /** Smooth value noise, a few octaves of it: 0..1. */
  function Noise(seed) {
    var r = rng(seed * 31 + 1);
    var a = [];
    var i;
    for (i = 0; i < 256; i++) a.push(i);
    for (i = 255; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var s = a[i]; a[i] = a[j]; a[j] = s; }
    this.perm = new Uint8Array(512);
    for (i = 0; i < 512; i++) this.perm[i] = a[i & 255];
    this.vals = new Float32Array(256);
    for (i = 0; i < 256; i++) this.vals[i] = r();
  }
  Noise.prototype.at = function (x, y) { return this.vals[this.perm[(this.perm[x & 255] + y) & 511]]; };
  Noise.prototype.value = function (x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = this.at(xi, yi) + (this.at(xi + 1, yi) - this.at(xi, yi)) * u;
    var b = this.at(xi, yi + 1) + (this.at(xi + 1, yi + 1) - this.at(xi, yi + 1)) * u;
    return a + (b - a) * v;
  };
  Noise.prototype.fbm = function (x, y) {
    return this.value(x, y) * 0.55 + this.value(x * 2.1, y * 2.1) * 0.3 + this.value(x * 4.3, y * 4.3) * 0.15;
  };

  function put(out, x, y, c) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    var i = (y * W + x) * 4;
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
  }

  function hex(c) { return [c >> 16 & 255, c >> 8 & 255, c & 255]; }

  // ---------------------------------------------------------------------------------------------------- the fire

  var WARM = [0x6A160D, 0xA3260F, 0xD44315, 0xEE6E1E, 0xF69A2D, 0xFBC04C, 0xFDE18C, 0xFFF6DA].map(hex);
  var SPARK_HOT = hex(0xFFE9A0), SPARK_WARM = hex(0xF7A23A), SPARK_COOL = hex(0xA8361A);
  var RISE = 30, EDGE = 0.1, TOP = 1.1;

  /**
   * A body of flame over the logs, narrowing as it rises, torn into tongues by noise that drifts upward and sways,
   * drawn in a handful of colour bands. It never loops; `target` turns it up, down or out.
   */
  function Fire(w, h, seed) {
    seed = seed || 7;
    this.w = w; this.h = h;
    this.rnd = rng(seed);
    this.heat = new Float32Array(w * h);
    this.sparks = [];
    this.noise = new Noise(seed);
    this.t = 0;
    this.meanHeat = 0.3;
    this.level = 1;
    this.target = 1;
    this.palette = WARM;
    this.flicker = 0;
    // Where it may be drawn: all of its lower half, an arch above that, as a firebox is shaped
    this.inside = new Uint8Array(w * h);
    for (var i = 0; i < w * h; i++) {
      var u = (i % w) / (w - 1) * 2 - 1;
      var v = (h - 1 - Math.floor(i / w)) / (h - 1);
      var a = Math.max(0, v - 0.5) / 0.5;
      this.inside[i] = u * u + a * a <= 1 ? 1 : 0;
    }
  }

  Fire.prototype.jump = function (to) { this.level = to; this.target = to; };

  Fire.prototype.step = function (dt) {
    var w = this.w, h = this.h, rnd = this.rnd;
    this.t += dt;
    var t = this.t;
    this.level += (this.target - this.level) * Math.min(1, dt * 0.8);
    var level = this.level;
    var breath = 1 + 0.08 * Math.sin(t * 0.9) * Math.sin(t * 2.3 + 1);
    var reach = (0.45 + 0.55 * level) * breath;
    var sway1 = t * 1.1, sway2 = t * 2.7, rise = t * RISE;
    var sum = 0;
    for (var y = 0; y < h; y++) {
      var v = (h - 1 - y) / (h - 1) / Math.max(0.15, reach);
      var sway = (Math.sin(sway1 + v * 2.5) * 1.4 + Math.sin(sway2 + v * 4) * 0.6) * v;
      for (var x = 0; x < w; x++) {
        var xs = x + sway;
        var u = xs / (w - 1) * 2 - 1;
        var width = Math.max(0.08, 1 - 0.72 * v);
        var body = Math.max(0, 1 - (u / width) * (u / width));
        var n = this.noise.fbm(xs * 0.19, (y + rise) * 0.075);
        var e = Math.min(1, level) * (body * (1.15 - 1.05 * v) - (n - 0.38) * (0.55 + 0.75 * v));
        var hv = Math.max(0, e);
        this.heat[y * w + x] = hv;
        sum += hv;
      }
    }
    var m = sum / this.heat.length;
    this.meanHeat += (m - this.meanHeat) * Math.min(1, dt * 0.5);
    this.flicker = clamp((m - this.meanHeat) / Math.max(this.meanHeat, 0.05) * 3, -1, 1);

    // Sparks: now and then, off the hottest part, up into the chimney
    if (rnd() < dt * 2 * level) {
      var span = 0.6 + rnd();
      this.sparks.push({
        x: w * (0.3 + 0.4 * rnd()), y: h * (0.45 + 0.3 * rnd()),
        vx: (rnd() - 0.5) * 8, vy: -(16 + rnd() * 18), life: span, span: span
      });
    }
    for (var i = this.sparks.length - 1; i >= 0; i--) {
      var s = this.sparks[i];
      s.life -= dt;
      s.x += (s.vx + Math.sin(t * 7 + s.span * 20) * 7) * dt;
      s.y += s.vy * dt;
      if (s.life <= 0 || s.y < 0) this.sparks.splice(i, 1);
    }
  };

  /** Draws it with its top left at ox, oy: anywhere, even partly off the picture (a fire that's gone for a walk). */
  Fire.prototype.draw = function (out, ox, oy) {
    var w = this.w, h = this.h, pal = this.palette, bands = pal.length;
    for (var y = 0; y < h; y++) {
      var yy = oy + y;
      if (yy < 0 || yy >= H) continue;
      for (var x = 0; x < w; x++) {
        var xx = ox + x;
        if (xx < 0 || xx >= W) continue;
        var i = y * w + x;
        var v = this.heat[i];
        if (v < EDGE || !this.inside[i]) continue;
        var b = Math.trunc((v - EDGE) / (TOP - EDGE) * bands + dither(xx, yy) * 0.18);
        put(out, xx, yy, pal[clamp(b, 0, bands - 1)]);
      }
    }
    for (var k = 0; k < this.sparks.length; k++) {
      var s = this.sparks[k];
      var sx = Math.trunc(s.x), sy = Math.trunc(s.y);
      if (sx < 0 || sx >= w || sy < 0 || sy >= h || !this.inside[sy * w + sx]) continue;
      var q = s.life / s.span;
      put(out, ox + sx, oy + sy, q > 0.6 ? SPARK_HOT : q > 0.25 ? SPARK_WARM : SPARK_COOL);
    }
  };

  // ---------------------------------------------------------------------------------------------------- the room

  var LIT_STEPS = 24;
  var STEAM = hex(0xCDD2D8);
  var FLAKE = hex(0xEAF2FF), FLAKE_FAR = hex(0xA9BCE0);

  /**
   * One picture of the room, alive: lit by the fire (brighter and dimmer as it flickers, in dithered steps so it stays
   * pixel art; cold and blue when it's out), snow on the window's panes, the lights twinkling, the fire, then the logs
   * again in front of it, and whatever a gag brings.
   */
  function Scene(room) {
    var n = W * H, x, y, i;
    this.pixels = new Uint8ClampedArray(room.data);
    this.frame = new Uint8ClampedArray(n * 4);
    for (i = 3; i < n * 4; i += 4) this.frame[i] = 255;

    // The pixels in front of the fire (the logs: their alpha is 254 in the picture), so its flames rise behind them
    var front = [];
    for (i = 0; i < n; i++) if (this.pixels[i * 4 + 3] === 254) front.push(i);
    this.front = front;
    this.frontLit = new Uint8ClampedArray(front.length * 3);

    this.fire = new Fire(FIRE.r - FIRE.l, FIRE.b - FIRE.t);
    this.noise = new Noise(23);
    this.t = 0;
    this.swing = 0; this.tr = 1; this.tg = 1; this.tb = 1;

    // How much of the fire's light reaches each pixel: all of it in the firebox, less the further away
    this.light = new Float32Array(n);
    var cx = FIRE_CX, cy = FIRE.b - (FIRE.b - FIRE.t) * 0.3;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var dx = (x - cx) / REACH, dy = (y - cy) / (REACH * 0.8);
      this.light[y * W + x] = Math.pow(Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy)), 1.5);
    }

    this.findGlass();
    this.findLights();

    // The snow past the window
    var ww = WINDOW.r - WINDOW.l, wh = WINDOW.b - WINDOW.t;
    var rnd = rng(3);
    this.flakes = [];
    for (i = 0; i < Math.floor(ww * wh / 60); i++) {
      this.flakes.push({ x: rnd() * ww, y: rnd() * wh, speed: 6 + rnd() * 10, phase: rnd() * 6.28 });
    }
    this.snowRnd = rnd;
  }

  /** Which of the window's pixels are glass: blue enough, and the painted snowflakes on it. */
  Scene.prototype.findGlass = function () {
    var p = this.pixels;
    var ww = WINDOW.r - WINDOW.l, wh = WINDOW.b - WINDOW.t;
    var glass = new Uint8Array(ww * wh), gx, gy, i;
    for (gy = 0; gy < wh; gy++) for (gx = 0; gx < ww; gx++) {
      i = ((WINDOW.t + gy) * W + WINDOW.l + gx) * 4;
      if (p[i + 2] > p[i] + GLASS && p[i + 2] >= p[i + 1] - 6) glass[gy * ww + gx] = 1;
    }
    var was = glass.slice();
    function near(x, y, sx, sy) {
      for (var k = 1; k <= 2; k++) {
        var xx = x + sx * k, yy = y + sy * k;
        if (xx >= 0 && xx < ww && yy >= 0 && yy < wh && was[yy * ww + xx]) return true;
      }
      return false;
    }
    for (gy = 0; gy < wh; gy++) for (gx = 0; gx < ww; gx++) {
      if (was[gy * ww + gx]) continue;
      i = ((WINDOW.t + gy) * W + WINDOW.l + gx) * 4;
      if (Math.min(p[i], p[i + 1], p[i + 2]) < 120) continue;
      if ((near(gx, gy, -1, 0) && near(gx, gy, 1, 0)) || (near(gx, gy, 0, -1) && near(gx, gy, 0, 1))) glass[gy * ww + gx] = 1;
    }
    this.glass = glass;
    this.ww = ww; this.wh = wh;
  };

  Scene.prototype.isGlass = function (x, y) {
    var gx = x - WINDOW.l, gy = y - WINDOW.t;
    return gx >= 0 && gx < this.ww && gy >= 0 && gy < this.wh && this.glass[gy * this.ww + gx] === 1;
  };

  /** The little lights on the tree and the garland: bright, coloured points, brighter than what's around them. */
  Scene.prototype.findLights = function () {
    var p = this.pixels, rnd = rng(11), out = [];
    function luma(i) { return Math.trunc((p[i * 4] * 3 + p[i * 4 + 1] * 6 + p[i * 4 + 2]) / 10); }
    LIGHTS.forEach(function (r) {
      for (var y = r[1]; y < r[3]; y++) for (var x = r[0]; x < r[2]; x++) {
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        var i = y * W + x;
        var cr = p[i * 4], cg = p[i * 4 + 1], cb = p[i * 4 + 2];
        var hi = Math.max(cr, cg, cb), lo = Math.min(cr, cg, cb);
        var around = Math.trunc((luma(i - 1) + luma(i + 1) + luma(i - W) + luma(i + W)) / 4);
        if (hi > 185 && hi - lo > 70 && luma(i) > around + 30) {
          out.push({ at: i, c: [cr, cg, cb], speed: 0.8 + rnd() * 2.2, phase: rnd() * 6.28 });
        }
      }
    });
    this.twinkles = out;
  };

  Scene.prototype.step = function (dt) {
    this.t += dt;
    this.fire.step(dt);
    var ww = this.ww, wh = this.wh;
    for (var i = 0; i < this.flakes.length; i++) {
      var f = this.flakes[i];
      f.y += f.speed * dt;
      f.x += Math.sin(this.t * 1.3 + f.phase) * 3 * dt - 1.5 * dt;
      if (f.y >= wh) { f.y -= wh; f.x = this.snowRnd() * ww; }
      if (f.x < 0) f.x += ww;
    }
  };

  /** The fire's light at pixel i, to a 24th, dithered: it comes in bands, as a pixel artist would draw it. */
  Scene.prototype.lit = function (i, x, y) {
    var g = this.light[i] * this.swing;
    return 1 + Math.trunc(g * LIT_STEPS + dither(x, y) + 0.5) / LIT_STEPS;
  };

  /** A colour as it looks at x, y in the room's light this frame: for what a gag draws there. */
  Scene.prototype.shade = function (out, x, y, c) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    var i = y * W + x, q = this.lit(i, x, y);
    out[i * 4] = Math.trunc(c[0] * q * this.tr);
    out[i * 4 + 1] = Math.trunc(c[1] * q * this.tg);
    out[i * 4 + 2] = Math.trunc(c[2] * q * this.tb);
  };

  /** The frame as it is now, with what the stage says and the gag draws. */
  Scene.prototype.compose = function (stage, gag) {
    var p = this.pixels, out = this.frame, fire = this.fire, x, y, i, k;
    // The fire's light swinging with it; the room cold and blue the more it's out
    this.swing = 0.10 * fire.flicker + 0.45 * (fire.level - 1);
    var cold = clamp(1 - fire.level / 0.7, 0, 1);
    var tr = this.tr = 1 - 0.45 * cold;
    var tg = this.tg = 1 - 0.36 * cold;
    var tb = this.tb = 1 - 0.10 * cold;
    var swing = this.swing, light = this.light;
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        i = y * W + x;
        var q = 1 + Math.trunc(light[i] * swing * LIT_STEPS + BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / LIT_STEPS;
        k = i * 4;
        out[k] = Math.trunc(p[k] * q * tr);
        out[k + 1] = Math.trunc(p[k + 1] * q * tg);
        out[k + 2] = Math.trunc(p[k + 2] * q * tb);
      }
    }
    for (i = 0; i < stage.glows.length; i++) this.glow(stage.glows[i]);

    for (i = 0; i < this.twinkles.length; i++) {
      var tw = this.twinkles[i];
      var s = Math.sin(this.t * tw.speed + tw.phase);
      var m = s < -0.3 ? 0.55 : s > 0.75 ? 1.25 : 0;
      if (m) { k = tw.at * 4; out[k] = tw.c[0] * m; out[k + 1] = tw.c[1] * m; out[k + 2] = tw.c[2] * m; }
    }

    if (stage.view && stage.viewAlpha > 0) this.view(stage.view, stage.viewX, stage.viewY, stage.viewAlpha);
    if (stage.snow) {
      for (i = 0; i < this.flakes.length; i++) {
        var f = this.flakes[i];
        var fx = Math.trunc(f.x), fy = Math.trunc(f.y);
        if (fx < 0 || fx >= this.ww || fy < 0 || fy >= this.wh || !this.glass[fy * this.ww + fx]) continue;
        put(out, WINDOW.l + fx, WINDOW.t + fy, f.speed > 11 ? FLAKE : FLAKE_FAR);
      }
    }
    if (gag && gag.drawWindow) gag.drawWindow(this, out);

    var front = this.front, fl = this.frontLit;
    for (i = 0; i < front.length; i++) {
      k = front[i] * 4;
      fl[i * 3] = out[k]; fl[i * 3 + 1] = out[k + 1]; fl[i * 3 + 2] = out[k + 2];
    }
    fire.draw(out, FIRE.l, FIRE.t);
    for (i = 0; i < front.length; i++) {
      k = front[i] * 4;
      out[k] = fl[i * 3]; out[k + 1] = fl[i * 3 + 1]; out[k + 2] = fl[i * 3 + 2];
    }
    if (gag && gag.draw) gag.draw(this, out);
    if (stage.fog > 0) this.fog(stage);
  };

  /** A light on the room: brighter, and coloured, in dithered tenths. */
  Scene.prototype.glow = function (gl) {
    if (gl.strength <= 0) return;
    var out = this.frame;
    var x0 = Math.max(0, Math.trunc(gl.x - gl.rx)), x1 = Math.min(W - 1, Math.trunc(gl.x + gl.rx));
    var y0 = Math.max(0, Math.trunc(gl.y - gl.ry)), y1 = Math.min(H - 1, Math.trunc(gl.y + gl.ry));
    var mr = 1.6 * gl.red, mg = 1.6 * gl.green, mb = 1.6 * gl.blue;
    var ar = 46 * gl.red, ag = 46 * gl.green, ab = 46 * gl.blue;
    for (var y = y0; y <= y1; y++) {
      var dy = (y - gl.y) / gl.ry;
      for (var x = x0; x <= x1; x++) {
        var dx = (x - gl.x) / gl.rx;
        var d2 = dx * dx + dy * dy;
        if (d2 >= 1) continue;
        var f0 = Math.min(1, (1 - Math.sqrt(d2)) / gl.soft) * gl.strength;
        var f = Math.trunc(f0 * 10 + dither(x, y) + 0.5) / 10;
        if (f <= 0) continue;
        var k = (y * W + x) * 4;
        out[k] = Math.trunc(out[k] * (1 + f * mr) + f * ar);
        out[k + 1] = Math.trunc(out[k + 1] * (1 + f * mg) + f * ag);
        out[k + 2] = Math.trunc(out[k + 2] * (1 + f * mb) + f * ab);
      }
    }
  };

  /** Another view through the window's glass, alpha of the way over the picture's own. */
  Scene.prototype.view = function (view, vx, vy, alpha) {
    var out = this.frame, ww = this.ww, wh = this.wh;
    var ox = Math.round(vx) + Math.trunc((VIEW_W - ww) / 2);
    var oy = Math.round(vy) + Math.trunc((view.h - wh) / 2);
    var j = 1 - alpha;
    for (var gy = 0; gy < wh; gy++) {
      var sy = oy + gy;
      if (sy < 0 || sy >= view.h) continue;
      for (var gx = 0; gx < ww; gx++) {
        var sx = ox + gx;
        if (!this.glass[gy * ww + gx] || sx < 0 || sx >= view.w) continue;
        var k = ((WINDOW.t + gy) * W + WINDOW.l + gx) * 4, s = (sy * view.w + sx) * 4;
        out[k] = Math.trunc(out[k] * j + view.data[s] * alpha);
        out[k + 1] = Math.trunc(out[k + 1] * j + view.data[s + 1] * alpha);
        out[k + 2] = Math.trunc(out[k + 2] * j + view.data[s + 2] * alpha);
      }
    }
  };

  /** Steam, as much as the stage says, where it says: drifting, in dithered sixths. */
  Scene.prototype.fog = function (stage) {
    var out = this.frame, t = this.t;
    for (var by = 0; by < H; by += 2) for (var bx = 0; bx < W; bx += 2) {
      var amount = stage.fog;
      if (stage.fogR > 0) {
        var dx = (bx - stage.fogX) / stage.fogR, dy = (by - stage.fogY) / stage.fogR;
        amount *= 1 - dx * dx - dy * dy;
        if (amount <= 0) continue;
      }
      var n = this.noise.fbm(bx * 0.035 + t * 0.15, by * 0.05 + t * 0.4);
      var a0 = clamp(amount * 1.3 - 0.15 + (n - 0.5) * 0.9, 0, 0.97);
      for (var y = by; y < Math.min(H, by + 2); y++) for (var x = bx; x < Math.min(W, bx + 2); x++) {
        var a = clamp(Math.trunc(a0 * 6 + dither(x, y) + 0.5) / 6, 0, 0.97);
        if (a <= 0) continue;
        var k = (y * W + x) * 4, j = 1 - a;
        out[k] = Math.trunc(out[k] * j + STEAM[0] * a);
        out[k + 1] = Math.trunc(out[k + 1] * j + STEAM[1] * a);
        out[k + 2] = Math.trunc(out[k + 2] * j + STEAM[2] * a);
      }
    }
  };

  // --------------------------------------------------------------------------------------------------- the stage

  /**
   * What a gag does to the picture, besides what it draws: lights shining in, what's outside the window, steam, and
   * the camera (shaken, knocked crooked, the signal lost). A gag sets it every step, from calm.
   */
  function Stage() {
    this.rnd = rng(17);
    this.spikes = 0;
    this.glows = [];
    this.calm();
  }
  Stage.prototype.calm = function () {
    this.glows.length = 0;
    this.view = null; this.viewX = 0; this.viewY = 0; this.viewAlpha = 0;
    this.snow = true;
    this.fog = 0; this.fogX = 0; this.fogY = 0; this.fogR = 0;
    this.shake = 0; this.shakeX = 0; this.shakeY = 0;
    this.tilt = 0;
    this.screen = 'room';
  };
  Stage.prototype.rumble = function (amount) {
    if (amount <= this.shake) return;
    this.shake = amount;
    this.shakeX = (this.rnd() * 2 - 1) * amount;
    this.shakeY = (this.rnd() * 2 - 1) * amount * 0.6;
  };
  Stage.prototype.spike = function (n) { this.spikes += n; };
  Stage.prototype.takeSpikes = function () { var s = this.spikes; this.spikes = 0; return s; };

  function Glow(o) {
    this.x = 0; this.y = 0; this.rx = o.rx; this.ry = o.ry;
    this.red = o.red; this.green = o.green; this.blue = o.blue;
    this.strength = 1; this.soft = o.soft;
  }
  Glow.prototype.at = function (x, y, strength) { this.x = x; this.y = y; this.strength = strength; return this; };

  // ------------------------------------------------------------------------------------------------- the stream

  var GLYPHS = {
    'A': ['.#.', '#.#', '###', '#.#', '#.#'], 'E': ['###', '#..', '##.', '#..', '###'],
    'G': ['.##', '#..', '#.#', '#.#', '.##'], 'I': ['###', '.#.', '.#.', '.#.', '###'],
    'L': ['#..', '#..', '#..', '#..', '###'], 'N': ['##.', '#.#', '#.#', '#.#', '#.#'],
    'O': ['.#.', '#.#', '#.#', '#.#', '.#.'], 'S': ['.##', '#..', '.#.', '..#', '##.'],
    'V': ['#.#', '#.#', '#.#', '#.#', '.#.'],
    '0': ['###', '#.#', '#.#', '#.#', '###'], '1': ['.#.', '##.', '.#.', '.#.', '###'],
    '2': ['###', '..#', '###', '#..', '###'], '3': ['###', '..#', '.##', '..#', '###'],
    '4': ['#.#', '#.#', '###', '..#', '..#'], '5': ['###', '#..', '###', '..#', '###'],
    '6': ['###', '#..', '###', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'],
    '8': ['###', '#.#', '###', '#.#', '###'], '9': ['###', '#.#', '###', '..#', '###'],
    ':': ['...', '.#.', '...', '.#.', '...'], ',': ['...', '...', '...', '.#.', '#..']
  };

  function textWidth(s, size) { return (s.length * 4 - 1) * (size || 1); }

  /** The badge's 3 x 5 font, into any RGBA picture w wide. */
  function print(out, w, h, x, y, s, c, size) {
    size = size || 1;
    for (var n = 0; n < s.length; n++) {
      var g = GLYPHS[s[n]];
      if (g) for (var row = 0; row < 5; row++) for (var col = 0; col < 3; col++) {
        if (g[row][col] !== '#') continue;
        for (var dy = 0; dy < size; dy++) for (var dx = 0; dx < size; dx++) {
          var px = x + n * 4 * size + col * size + dx, py = y + row * size + dy;
          if (px < 0 || px >= w || py < 0 || py >= h) continue;
          var i = (py * w + px) * 4;
          out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
        }
      }
    }
  }

  var RED = hex(0xD8262E), WHITE = hex(0xF4F1EA), BLACK = hex(0x0A0A0E);
  var BADGE_W = 128, BADGE_H = 9;

  /**
   * The stream's badge: a red LIVE, how long it's been live, and how many are watching, which jumps when something
   * happens and drifts back down over the next minutes. It's the stream's, not the camera's, so it has a picture of
   * its own: a crooked or shaken camera doesn't move it.
   */
  function Badge(seed) {
    this.rnd = rng(seed || 5);
    this.data = new Uint8ClampedArray(BADGE_W * BADGE_H * 4);
    this.w = BADGE_W; this.h = BADGE_H;
    this.live = 3 * 3600 + this.rnd() * 3600;      // three hours in already: it's been on since the afternoon
    this.usual = 1180 + this.rnd() * 200;
    this.extra = 0;
    this.shown = this.usual;
    this.drift = 0;
  }
  Badge.prototype.step = function (dt) {
    this.live += dt;
    this.drift = clamp(this.drift + (this.rnd() - 0.5) * dt * 2, -1, 1);
    this.usual = Math.max(900, this.usual + this.drift * dt * 3);
    this.extra *= Math.exp(-dt / 90);
    var target = this.usual + this.extra;
    this.shown += (target - this.shown) * (target > this.shown ? 1 - Math.exp(-dt / 1.5) : 1 - Math.exp(-dt / 4));
  };
  Badge.prototype.spike = function (n) { this.extra += n; };
  Badge.prototype.box = function (x, y, bw, bh, c, alpha) {
    var out = this.data;
    for (var yy = y; yy < y + bh; yy++) for (var xx = x; xx < x + bw; xx++) {
      if (xx < 0 || xx >= BADGE_W || yy < 0 || yy >= BADGE_H) continue;
      if ((xx === x || xx === x + bw - 1) && (yy === y || yy === y + bh - 1)) continue;
      var i = (yy * BADGE_W + xx) * 4;
      out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = alpha;
    }
  };
  Badge.prototype.render = function () {
    var out = this.data, x, y;
    out.fill(0);
    var s = Math.trunc(this.live);
    function two(n) { return (n < 10 ? '0' : '') + n; }
    var time = Math.trunc(s / 3600) + ':' + two(Math.trunc(s / 60) % 60) + ':' + two(s % 60);
    var count = String(Math.trunc(this.shown)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var liveW = 2 + 4 + 2 + textWidth('LIVE') + 2;
    this.box(0, 0, liveW, 9, RED, 255);
    for (y = 0; y < 4; y++) for (x = 0; x < 4; x++) {
      if ((x === 0 || x === 3) && (y === 0 || y === 3)) continue;
      var i = ((2 + y) * BADGE_W + 2 + x) * 4;
      out[i] = WHITE[0]; out[i + 1] = WHITE[1]; out[i + 2] = WHITE[2]; out[i + 3] = 255;
    }
    print(out, BADGE_W, BADGE_H, 8, 2, 'LIVE', WHITE);
    var restW = 3 + textWidth(time) + 5 + 5 + 2 + textWidth(count) + 3;
    this.box(liveW, 0, restW, 9, BLACK, 150);
    var cx = liveW + 3;
    print(out, BADGE_W, BADGE_H, cx, 2, time, WHITE);
    cx += textWidth(time) + 5;
    var eye = ['.###.', '##.##', '.###.'];
    for (y = 0; y < 3; y++) for (x = 0; x < 5; x++) {
      if (eye[y][x] !== '#') continue;
      var k = ((3 + y) * BADGE_W + cx + x) * 4;
      out[k] = WHITE[0]; out[k + 1] = WHITE[1]; out[k + 2] = WHITE[2]; out[k + 3] = 255;
    }
    print(out, BADGE_W, BADGE_H, cx + 7, 2, count, WHITE);
  };

  // What the stream shows when the camera's gone: static, and the NO SIGNAL card
  var BARS = [0xC0C0C0, 0xC0C000, 0x00C0C0, 0x00C000, 0xC000C0, 0xC00000, 0x0000C0].map(hex);
  var CARD_BLACK = hex(0x0B0B0D), CARD_WHITE = hex(0xEDEDED), DARK_BLUE = hex(0x0B1E4A);
  var UNDER = [BARS[6], CARD_BLACK, BARS[4], CARD_BLACK, BARS[2], CARD_BLACK, BARS[0]];
  var staticRnd = rng(29);

  function drawStatic(out) {
    for (var y = 0; y < H; y++) {
      var band = staticRnd() < 0.04 ? 60 : 0;
      for (var x = 0; x < W; x++) {
        var v = Math.min(255, Math.floor(staticRnd() * 200) + band);
        var i = (y * W + x) * 4;
        out[i] = v; out[i + 1] = v; out[i + 2] = v;
      }
    }
  }

  function drawNoSignal(out) {
    var top = Math.trunc(H * 2 / 3), mid = top + Math.trunc(H / 12);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var bar = clamp(Math.trunc(x * BARS.length / W), 0, BARS.length - 1);
      put(out, x, y, y < top ? BARS[bar] : y < mid ? UNDER[bar] : x < W / 4 ? DARK_BLUE : x * 2 < W ? CARD_WHITE : CARD_BLACK);
    }
    var text = 'NO SIGNAL';
    var bw = textWidth(text, 2) + 12, bh = 22;
    var bx = Math.trunc((W - bw) / 2), by = Math.trunc(top / 2 - bh / 2);
    for (var yy = by; yy < by + bh; yy++) for (var xx = bx; xx < bx + bw; xx++) put(out, xx, yy, CARD_BLACK);
    print(out, W, H, bx + 6, by + 6, text, CARD_WHITE, 2);
  }

  // ---------------------------------------------------------------------------------------------------- the gags

  /** Something that happens, `length` seconds of it. */
  function Gag(name, length) { this.name = name; this.length = length; this.t = 0; this.before = 0; }
  Gag.prototype.advance = function (dt, scene, stage) { this.before = this.t; this.t += dt; this.step(dt, scene, stage); };
  Gag.prototype.at = function (s) { return this.before < s && this.t >= s; };
  Gag.prototype.end = function (scene) { scene.fire.target = 1; scene.fire.palette = WARM; };

  function extend(make, proto) {
    make.prototype = Object.create(Gag.prototype);
    for (var k in proto) make.prototype[k] = proto[k];
    return make;
  }

  /**
   * The police outside: blue and red washing over the room from the window, then a searchlight sweeping it. The
   * lights change slowly, under once a second: nothing here flashes as a strobe does.
   */
  var Police = extend(function () {
    Gag.call(this, 'police', 72);
    this.blue = new Glow({ rx: 210, ry: 150, red: 0.25, green: 0.45, blue: 1, soft: 1 });
    this.red = new Glow({ rx: 210, ry: 150, red: 1, green: 0.12, blue: 0.16, soft: 1 });
    this.blueOut = new Glow({ rx: 40, ry: 52, red: 0.25, green: 0.45, blue: 1, soft: 0.7 });
    this.redOut = new Glow({ rx: 40, ry: 52, red: 1, green: 0.12, blue: 0.16, soft: 0.7 });
    this.search = new Glow({ rx: 21, ry: 15, red: 1, green: 0.96, blue: 0.82, soft: 0.2 });
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, PI = Math.PI;
      var wx = WIN_CX - 10, wy = WIN_CY + 15;
      var on = smooth(1, 4, t) * (1 - smooth(62, 70, t));
      var p = Math.sin(t * 2 * PI * 0.85);
      stage.glows.push(this.blue.at(wx, wy, on * 1.6 * Math.max(0, p)));
      stage.glows.push(this.red.at(wx, wy, on * 0.8 * Math.max(0, -p)));
      stage.glows.push(this.blueOut.at(WIN_CX, WIN_CY, on * 1.5 * Math.max(0, p)));
      stage.glows.push(this.redOut.at(WIN_CX, WIN_CY, on * 0.9 * Math.max(0, -p)));
      if (this.at(2)) stage.spike(2500);

      // The searchlight: in through the window, round the room, and away
      if (t > 10 && t < 68) {
        var s = t - 10;
        var x = FIRE_CX + W * 0.36 * Math.sin(s * 0.33 + PI / 2) + smooth(58, 67, t) * 220;
        var y = FIRE.t + 32 + 34 * Math.sin(s * 0.51 + 1);
        var k = 0.95 * smooth(10, 12, t);
        var heli = smooth(21, 23, t) * (1 - smooth(48, 52, t));
        k *= 1 - 0.18 * heli * Math.max(0, Math.sin(t * 2 * PI * 2.4));
        stage.rumble(0.3 * heli);
        stage.glows.push(this.search.at(x, y, k));
      }
      if (this.at(11)) stage.spike(5000);
      if (this.at(23)) stage.spike(9000);
    }
  });

  /**
   * The house is moving: the snowy forest slides away from the window, a motorway goes by, a harbour, the open sea
   * (the room rocking, a whale), and the forest again. Inside, nobody notices.
   */
  var Moving = extend(function (journey) {
    Gag.call(this, 'moving', 64);
    this.journey = journey;
    var v = VIEW_W;
    this.legs = [
      [0, 3, 0, 6, false],
      [3, 7, 6, v - 12, true],
      [7, 18, v - 12, v + 12, false],
      [18, 22, v + 12, 2 * v - 12, true],
      [22, 30, 2 * v - 12, 2 * v + 12, false],
      [30, 34, 2 * v + 12, 3 * v - 8, true],
      [34, 50, 3 * v - 8, 3 * v + 8, false],
      [50, 55, 3 * v + 8, 4 * v, true],
      [55, 64, 4 * v, 4 * v, false]
    ];
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, leg = this.legs[this.legs.length - 1];
      for (var i = 0; i < this.legs.length; i++) if (t < this.legs[i][1]) { leg = this.legs[i]; break; }
      var k = clamp((t - leg[0]) / (leg[1] - leg[0]), 0, 1);
      stage.view = this.journey;
      stage.viewX = leg[2] + (leg[3] - leg[2]) * (leg[4] ? smooth(0, 1, k) : k);
      stage.viewAlpha = 0.88 * smooth(0, 2, t) * (1 - smooth(58, 63, t));
      stage.snow = t < 4 || t > 55;

      // The house's rumble as it goes, harder while it's going faster
      var going = smooth(0, 2, t) * (1 - smooth(54, 57, t));
      stage.rumble(going * (leg[4] ? 0.7 : 0.3));

      // At sea: the room rocking, the view bobbing the other way
      var sea = smooth(33, 37, t) * (1 - smooth(48, 52, t));
      stage.tilt = Math.sin((t - 33) * 0.8) * 1.4 * sea;
      stage.viewY = Math.sin((t - 33) * 0.8 + 0.6) * 3 * sea;

      if (this.at(6)) stage.spike(3000);
      if (this.at(21)) stage.spike(2500);
      if (this.at(36)) stage.spike(9000);
    }
  });

  var CHARCOAL = hex(0x231612), EYE = hex(0xFFFBEF), PUPIL = hex(0x1A0E0A);
  var STICK = hex(0xA87A48), MALLOW = hex(0xF6F0E2), TOASTED = hex(0xC9894A);
  var WALK_SPEED = 11, WALK_LEGS = 3, WALK_OFF = -30;

  /**
   * The fire walks out: a little of it gathers on the logs, opens its eyes, looks both ways, hops out onto the hearth
   * and wanders off, its light going with it; the room goes cold and dark. Later it comes back with a marshmallow on
   * a stick, climbs back in, and the fire's lit again.
   */
  var Walkout = extend(function () {
    Gag.call(this, 'walkout', 64);
    this.body = new Fire(14, 20, 21);
    this.light = new Glow({ rx: 58, ry: 44, red: 1, green: 0.55, blue: 0.2, soft: 1 });
    this.x = 0; this.feet = 0; this.face = -1; this.walked = 0;
    this.walking = false; this.legs = false; this.eyes = false; this.marshmallow = false;
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, fx = FIRE_CX;
      var start = fx - 24;
      var back = 38 + (start - WALK_OFF) / WALK_SPEED;
      this.body.step(dt);

      this.walking = false;
      if (t < 3) { this.x = fx; this.feet = GRATE; }
      else if (t < 6) this.face = (t < 4.2 || t > 5.4) ? -1 : 1;
      else if (t < 7) this.hop(6, 7, fx, GRATE, fx - 10, HEARTH, 12);
      else if (t < 7.5) { /* a breath on the hearth */ }
      else if (t < 8.5) this.hop(7.5, 8.5, fx - 10, HEARTH, start, FLOOR, 8);
      else if (t < 38) this.walk(dt, -1, WALK_OFF);
      else if (t < back) { this.marshmallow = true; this.walk(dt, 1, start); }
      else if (t < back + 1) this.hop(back, back + 1, start, FLOOR, fx - 10, HEARTH, 10);
      else if (t < back + 1.5) { /* and another */ }
      else if (t < back + 2.5) this.hop(back + 1.5, back + 2.5, fx - 10, HEARTH, fx, GRATE, 12);

      this.legs = t > 5.6 && t < back + 2.5;
      this.eyes = t > 3 && t < back + 3.2 && (t % 3.3) > 0.15;
      if (t > back + 2.5) this.marshmallow = false;

      // It gathers out of the fire, and goes back into it
      this.body.target = 0.95 * smooth(0, 3, t) * (1 - smooth(back + 3, back + 5, t));
      scene.fire.target = t < 3 ? 0.6 : t < back + 2.5 ? 0.05 : 1;
      if (this.x > WALK_OFF + 4) stage.glows.push(this.light.at(this.x, this.feet - 12, 0.6 * this.body.level));
      if (this.at(9)) stage.spike(4000);
      if (this.at(40)) stage.spike(3000);
    },
    hop: function (t0, t1, x0, y0, x1, y1, high) {
      var k = clamp((this.t - t0) / (t1 - t0), 0, 1);
      this.x = x0 + (x1 - x0) * k;
      this.feet = y0 + (y1 - y0) * k - high * 4 * k * (1 - k);
      this.face = x1 < x0 ? -1 : 1;
    },
    walk: function (dt, dir, to) {
      if (dir > 0 && this.x < WALK_OFF) this.x = WALK_OFF;
      this.face = dir;
      if ((to - this.x) * dir <= 0) return;
      this.x += dir * WALK_SPEED * dt;
      this.walked += WALK_SPEED * dt;
      this.walking = true;
    },
    draw: function (scene, out) {
      var body = this.body, face = this.face;
      if (body.level < 0.02) return;
      var cx = Math.round(this.x), feet = Math.round(this.feet);
      var step = Math.trunc(this.walked / 3) & 1;
      var bob = this.walking && step === 1 ? -1 : 0;
      var bottom = feet - WALK_LEGS + bob;
      var side, dx, dy, y;
      body.draw(out, cx - body.w / 2, bottom - body.h + 1);

      if (this.legs) for (side = 0; side <= 1; side++) {
        var lx = cx - 3 + side * 4;
        var lifted = this.walking && side === step;
        for (y = bottom + 1; y <= feet - (lifted ? 1 : 0); y++) {
          for (dx = 0; dx <= 1; dx++) put(out, lx + dx + (lifted ? face : 0), y, CHARCOAL);
        }
      }

      var ey = bottom - 8;
      for (side = 0; side <= 1; side++) {
        var ex = cx - 4 + side * 4;
        if (this.eyes) {
          for (dy = 0; dy <= 1; dy++) for (dx = 0; dx <= 1; dx++) put(out, ex + dx, ey + dy, EYE);
          put(out, ex + (face > 0 ? 1 : 0), ey + 1, PUPIL);
        } else if (this.t > 3 && this.legs) {
          for (dx = 0; dx <= 1; dx++) put(out, ex + dx, ey + 1, PUPIL);
        }
      }

      if (this.marshmallow) {
        // A stick held up in front of it, a toasted marshmallow on the end
        var hx = cx + face * 5, hy = bottom - 4;
        for (var i = 0; i <= 6; i++) put(out, hx + face * Math.trunc(i * 2 / 3), hy - i, STICK);
        var mx = hx + face * 4 - 1, my = hy - 9;
        for (dy = 0; dy <= 2; dy++) for (dx = 0; dx <= 2; dx++) {
          if (Math.abs(dx - 1) + Math.abs(dy - 1) === 2 && dy === 0) continue;
          put(out, mx + dx, my + dy, dy === 2 ? TOASTED : MALLOW);
        }
      }
    }
  });

  var SNOW_LIT = hex(0xF6F9FF), SNOW = hex(0xDCE6F6), SNOW_DEEP = hex(0xB4C3E0), SNOW_SHADOW = hex(0x7D8BB0);
  var HEAP_HALF = 44;

  /**
   * Avalanche: snow slides off the roof past the window, the house rumbles, and a ton of it comes down the chimney:
   * the fire out in a burst of steam that fills the picture. As it clears there's a heap of snow in the fireplace and
   * a snowman standing in it, the room cold. In time it melts away, and the fire's lit again.
   */
  var Avalanche = extend(function (snowman) {
    Gag.call(this, 'avalanche', 90);
    this.snowman = snowman;
    this.rnd = rng(9);
    this.chunks = [];
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, rnd = this.rnd, i;
      // Snow off the roof, past the window: a lot, then the last of it
      if (t < 4.5 && rnd() < dt * (t < 3 ? 14 : 5)) {
        this.chunks.push({
          x: WINDOW.l + rnd() * (WINDOW.r - WINDOW.l), y: WINDOW.t - 4, vy: 55 + rnd() * 45, size: 2 + Math.floor(rnd() * 4)
        });
      }
      for (i = this.chunks.length - 1; i >= 0; i--) {
        this.chunks[i].y += this.chunks[i].vy * dt;
        if (this.chunks[i].y > WINDOW.b + 6) this.chunks.splice(i, 1);
      }

      // The rumble growing, then the thump
      stage.rumble(t < 3 ? 0.2 + 0.35 * t / 3 : 3.5 * Math.exp(-(t - 3) * 1.6));
      if (this.at(0.5)) stage.spike(1500);
      if (this.at(3)) { scene.fire.jump(0); stage.spike(12000); }
      scene.fire.target = (t < 3 || t > 80) ? 1 : 0;

      // The steam: all at once, clearing slowly. Then a little more, round the fireplace, as the snow melts on the
      // stones still hot and the fire catches again
      if (t < 30) {
        stage.fog = t < 5 ? smooth(3, 3.3, t) : 1 - smooth(5, 14, t);
      } else {
        stage.fog = 0.6 * smooth(73, 76, t) * (1 - smooth(80, 86, t));
        stage.fogX = FIRE_CX; stage.fogY = FIRE_CY; stage.fogR = 60;
      }
    },
    drawWindow: function (scene, out) {
      for (var n = 0; n < this.chunks.length; n++) {
        var c = this.chunks[n];
        var x0 = Math.round(c.x), y0 = Math.round(c.y);
        for (var dy = 0; dy < c.size; dy++) for (var dx = 0; dx < c.size; dx++) {
          var corner = (dx === 0 || dx === c.size - 1) && (dy === 0 || dy === c.size - 1);
          if (corner && c.size > 2) continue;
          if (!scene.isGlass(x0 + dx, y0 + dy)) continue;
          put(out, x0 + dx, y0 + dy, dx + dy < c.size - 1 ? SNOW_LIT : SNOW);
        }
      }
    },
    draw: function (scene, out) {
      var t = this.t, man = this.snowman, x, y;
      if (t < 3) return;
      var cx = Math.round(FIRE_CX);

      // The snowman, standing in it; sinking into it as it melts
      var sink = Math.round(smooth(70, 79, t) * man.h);
      if (sink < man.h) {
        var mx = cx - Math.trunc(man.w / 2), my = GRATE - man.h + sink;
        for (y = 0; y < man.h; y++) {
          if (my + y >= GRATE) break;
          for (x = 0; x < man.w; x++) {
            var s = (y * man.w + x) * 4;
            if (man.data[s + 3] < 128) continue;
            scene.shade(out, mx + x, my + y, [man.data[s], man.data[s + 1], man.data[s + 2]]);
          }
        }
      }

      // The heap: on the firebox's floor and over the hearth, lower and lower as it melts
      var left = 1 - smooth(72, 81, t);
      if (left <= 0) return;
      var bottom = HEARTH + 4;
      for (x = cx - HEAP_HALF; x <= cx + HEAP_HALF; x++) {
        var u = (x - cx) / HEAP_HALF;
        var bumps = 1.5 * Math.sin(x * 0.42) + 0.9 * Math.sin(x * 1.05 + 1);
        var high = Math.round((18 * Math.pow(1 - u * u, 0.7) + bumps * (1 - u * u)) * left);
        if (high <= 0) continue;
        var top = bottom - high;
        for (y = top; y <= bottom; y++) {
          var d = y - top;
          var c = y === bottom ? SNOW_SHADOW : d === 0 ? SNOW_LIT : d < 4 ? SNOW
            : d < 9 ? (dither(x, y) + (d - 4) / 5 > 0.5 ? SNOW_DEEP : SNOW) : SNOW_DEEP;
          scene.shade(out, x, y, c);
        }
      }
    }
  });

  /**
   * Signal lost: the camera knocked, static, NO SIGNAL for ten seconds. Back on, and the camera's crooked, the fire
   * roaring. A while later it's "fixed": crooked the other way. Later still, put right. (The app leaves it crooked for
   * a minute at a time; a web page hasn't that long.)
   */
  var SignalLost = extend(function () { Gag.call(this, 'nosignal', 52); }, {
    step: function (dt, scene, stage) {
      var t = this.t;
      stage.screen = t < 0.7 ? 'static' : t < 11 ? 'nosignal' : t < 11.5 ? 'static' : 'room';
      if (t < 0.7) stage.rumble(2);
      if (this.at(1)) stage.spike(5000);
      if (t < 11.5) return;
      stage.tilt = t < 30 ? 3.2 : t < 50 ? 3.2 + (-2.1 - 3.2) * this.back(30, 30.7) : -2.1 + 2.1 * this.back(50, 50.7);
      if ((t >= 29.8 && t <= 30.3) || (t >= 49.8 && t <= 50.3)) stage.rumble(1.2);
      scene.fire.target = t < 50 ? 1.4 : 1;
    },
    /** 0 to 1 between a and b, a little past 1 and back: a hand putting the camera somewhere. */
    back: function (a, b) {
      var k = clamp((this.t - a) / (b - a), 0, 1) - 1;
      return 1 + 2.2 * k * k * k + 1.2 * k * k;
    }
  });

  var NAMES = ['police', 'moving', 'walkout', 'avalanche', 'nosignal'];

  // ----------------------------------------------------------------------------------------------- the fireplace

  /**
   * The fireplace: `art` is { room, journey, snowman }. advance(seconds) moves it on in steps of a twentieth of a
   * second and says how many it took; render() draws `frame` (320 x 180) and `badge.data` (128 x 9); play() starts
   * the next thing that happens, or the one named. Quiet lasts `pace.first` seconds, then between `min` and `max`.
   */
  function Fireplace(art, pace, seed) {
    this.w = W; this.h = H;
    this.art = art;
    this.scene = new Scene(art.room);
    this.stage = new Stage();
    this.badge = new Badge();
    this.frame = this.scene.frame;
    this.pace = pace || { first: 20, min: 45, max: 120 };
    this.rnd = rng(seed === undefined ? (Date.now() & 0x7fffffff) : seed);
    this.wait = this.pace.first;
    this.bag = [];
    this.last = null;
    this.gag = null;
    this.ending = null;
    this.pending = 0;
    for (var i = 0; i < 60; i++) this.scene.step(STEP);   // lit a few seconds ago, not just now
  }

  Fireplace.prototype.make = function (name) {
    switch (name) {
      case 'police': return new Police();
      case 'moving': return new Moving(this.art.journey);
      case 'walkout': return new Walkout();
      case 'avalanche': return new Avalanche(this.art.snowman);
      default: return new SignalLost();
    }
  };

  /** The next out of the bag; a new shuffle of them all when it's empty, not starting with the last one played. */
  Fireplace.prototype.next = function () {
    if (!this.bag.length) {
      var a = NAMES.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(this.rnd() * (i + 1)); var s = a[i]; a[i] = a[j]; a[j] = s; }
      if (a.length > 1 && a[0] === this.last) a.push(a.shift());
      this.bag = a;
    }
    return this.bag.shift();
  };

  Fireplace.prototype.play = function (name) {
    if (name && NAMES.indexOf(name) < 0) return null;
    var n = name || this.next();
    this.ending = this.gag;
    this.gag = this.make(n);
    this.last = n;
    return n;
  };

  Fireplace.prototype.step = function () {
    var scene = this.scene, stage = this.stage;
    scene.step(STEP);
    if (this.ending) { this.ending.end(scene); this.ending = null; }
    stage.calm();
    var g = this.gag;
    if (g) {
      g.advance(STEP, scene, stage);
      if (g.t >= g.length) {
        g.end(scene);
        this.gag = null;
        this.wait = this.pace.min + this.rnd() * (this.pace.max - this.pace.min);
      }
    } else {
      this.wait -= STEP;
      if (this.wait <= 0) this.play();
    }
    this.badge.step(STEP);
    this.badge.spike(stage.takeSpikes());
  };

  Fireplace.prototype.advance = function (seconds) {
    this.pending += Math.min(0.25, seconds);
    var steps = 0;
    while (this.pending >= STEP) { this.step(); this.pending -= STEP; steps++; }
    return steps;
  };

  Fireplace.prototype.render = function () {
    var stage = this.stage;
    if (stage.screen === 'static') drawStatic(this.frame);
    else if (stage.screen === 'nosignal') drawNoSignal(this.frame);
    else this.scene.compose(stage, this.gag);
    this.badge.render();
  };

  /** How much closer a picture that just covers a w x h screen must be, turned so many degrees, to still cover it. */
  Fireplace.cover = function (degrees, w, h) {
    if (!degrees) return 1;
    var a = Math.abs(degrees) * Math.PI / 180;
    return Math.cos(a) + Math.sin(a) * Math.max(w / h, h / w);
  };

  Fireplace.NAMES = NAMES;
  Fireplace.STEP = STEP;

  if (typeof module !== 'undefined' && module.exports) module.exports = Fireplace;
  else root.CozyChaos = Fireplace;
})(typeof self !== 'undefined' ? self : this);
