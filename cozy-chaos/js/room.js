/*
 * The fireplace, as the app runs it: its fire, the room lit by it, the embers, the candles, the mug's steam, snow
 * past the window, the tree's lights, the glow round all of them, the stream's badge, and five of the things that
 * happen. It's the app's own engine (Fire, RoomLight, Halo, Window, Hearth, Billows, Figures, Scene, Stage, Badge,
 * Broadcast and the gags Police, MovingHouse, WalkingFire, Avalanche and SignalLost) in JavaScript, drawing the room
 * at its own size, 320 x 180, a pixel to a pixel. js/site.js puts it on the page.
 *
 * Pictures are { w, h, data }: data is RGBA, four bytes a pixel. In here a colour is one number, 0xFFRRGGBB.
 */
(function (root) {
  'use strict';

  var W = 320, H = 180, N = W * H;
  var fround = Math.fround, imul = Math.imul, PI = Math.PI;
  var min = Math.min, max = Math.max, abs = Math.abs, sin = Math.sin, cos = Math.cos, sqrt = Math.sqrt, pow = Math.pow, exp = Math.exp, round = Math.round;
  var STEP = fround(0.05);

  // Where things are in the room's picture (the app's Room.kt)
  var FIRE = { l: 136, t: 80, r: 184, b: 122 };
  var WINDOW = { l: 255, t: 19, r: 308, b: 95 };
  var GLASS = 70;
  var LIGHTS = [[0, 20, 78, 150], [78, 28, 244, 52]];
  var CANDLES = [[105, 26], [116, 24], [123, 28], [196, 30]];
  var STAR_X = 37, STAR_Y = 10;
  var REACH = 170, GRATE = 137, HEARTH = 144, FLOOR = 177;
  var FIRE_W = FIRE.r - FIRE.l, FIRE_H = FIRE.b - FIRE.t;
  var FIRE_CX = (FIRE.l + FIRE.r) / 2, FIRE_CY = (FIRE.t + FIRE.b) / 2;
  var WIN_W = WINDOW.r - WINDOW.l, WIN_H = WINDOW.b - WINDOW.t;
  var WIN_CX = (WINDOW.l + WINDOW.r) / 2, WIN_CY = (WINDOW.t + WINDOW.b) / 2;

  /** How wide one view from the window is, and how far along the forest the window looks out. */
  var VIEW_W = 128, HOME = 30;

  // ---------------------------------------------------------------------------------------------------- helpers

  /** The app's random numbers (Kotlin's, from a seed). */
  function Random(seed) {
    this.x = seed | 0; this.y = seed >> 31; this.z = 0; this.w = 0; this.v = ~seed;
    this.add = (seed << 10) ^ (this.y >>> 4);
    for (var i = 0; i < 64; i++) this.bits();
  }
  Random.prototype.bits = function () {
    var t = this.x, v = this.v;
    t ^= t >>> 2;
    this.x = this.y; this.y = this.z; this.z = this.w; this.w = v;
    t = (t ^ (t << 1)) ^ v ^ (v << 4);
    this.v = t;
    this.add = (this.add + 362437) | 0;
    return (t + this.add) | 0;
  };
  /** 0 until 1. */
  Random.prototype.next = function () { return (this.bits() >>> 8) / 16777216; };
  /** A whole number, 0 until n. */
  Random.prototype.under = function (n) {
    if ((n & -n) === n) { var k = 31 - Math.clz32(n); return k ? this.bits() >>> (32 - k) : (this.bits(), 0); }
    for (;;) {
      var b = this.bits() >>> 1, v = b % n;
      if (b - v + (n - 1) <= 0x7FFFFFFF) return v;
    }
  };
  Random.prototype.shuffle = function (a) {
    for (var i = a.length - 1; i > 0; i--) { var j = this.under(i + 1), s = a[i]; a[i] = a[j]; a[j] = s; }
    return a;
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /** 0 before a, 1 after b, eased in between. */
  function smooth(a, b, t) {
    var k = clamp((t - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  }

  function red(c) { return c >> 16 & 255; }
  function green(c) { return c >> 8 & 255; }
  function blue(c) { return c & 255; }
  function luma(c) { return ((c >> 16 & 255) * 3 + (c >> 8 & 255) * 6 + (c & 255)) / 10 | 0; }

  /** A colour of whole numbers, each kept to 0..255. */
  function rgb(r, g, b) {
    if ((r | g | b) & ~255) { r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b; }
    return -16777216 | r << 16 | g << 8 | b;
  }
  /** c with each of its channels scaled on its own. */
  function mul(c, kr, kg, kb) { return rgb(red(c) * kr | 0, green(c) * kg | 0, blue(c) * kb | 0); }
  /** a, k of the way to b. */
  function mix(a, b, k) {
    var q = k * 65536 | 0, r = a >> 16 & 255, g = a >> 8 & 255, u = a & 255;
    return rgb(r + (((b >> 16 & 255) - r) * q >> 16), g + (((b >> 8 & 255) - g) * q >> 16), u + (((b & 255) - u) * q >> 16));
  }

  function put(out, x, y, c) { if (x >= 0 && y >= 0 && x < W && y < H) out[y * W + x] = c; }

  /** Ordered (Bayer) dithering: a threshold per pixel, -0.5..0.5. */
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return v / 16 - 0.5 + 1 / 32; });

  /** Smooth value noise: 0..1. */
  function Noise(seed) {
    var rnd = new Random(seed * 31 + 1), a = [], i;
    for (i = 0; i < 256; i++) a.push(i);
    rnd.shuffle(a);
    this.perm = new Uint8Array(512);
    for (i = 0; i < 512; i++) this.perm[i] = a[i & 255];
    this.vals = new Float32Array(256);
    for (i = 0; i < 256; i++) this.vals[i] = rnd.next();
  }
  Noise.prototype.value = function (x, y) {
    var p = this.perm, vals = this.vals;
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var p0 = p[xi & 255], p1 = p[xi + 1 & 255];
    var a0 = vals[p[p0 + yi & 511]], b0 = vals[p[p0 + yi + 1 & 511]];
    var a = a0 + (vals[p[p1 + yi & 511]] - a0) * u;
    var b = b0 + (vals[p[p1 + yi + 1 & 511]] - b0) * u;
    return a + (b - a) * v;
  };

  /** A picture with its pixels as colours; its alpha in the top byte, as it was. */
  function Picture(p) {
    this.w = p.w; this.h = p.h;
    var px = this.px = new Int32Array(p.w * p.h), d = p.data;
    for (var i = 0; i < px.length; i++) px[i] = d[i * 4 + 3] << 24 | d[i * 4] << 16 | d[i * 4 + 1] << 8 | d[i * 4 + 2];
  }

  function extend(make, methods) {
    make.prototype = Object.create(Gag.prototype);
    for (var k in methods) make.prototype[k] = methods[k];
    return make;
  }

  // ---------------------------------------------------------------------------------------------------- the fire

  /** How many cells of gas there are to a pixel each way, and how many cells apart the air's worked out. */
  var FINE = 2, NODE = 6;
  /** As fast as gas goes up, in a fire 42 pixels high: pixels a second. */
  var RISE = 69;
  /** The heat each colour starts at. */
  var EDGES = [0.10, 0.18, 0.30, 0.43, 0.57, 0.73, 0.92, 1.10];
  /** Transparent first, then coolest to hottest: a thin red edge, orange, gold, pale at its heart. */
  var WARM = [0, 0xFF8E2A1C | 0, 0xFFC23E1E | 0, 0xFFE2601F | 0, 0xFFF0822E | 0, 0xFFF7A83E | 0, 0xFFFBC95A | 0, 0xFFFDE884 | 0, 0xFFFFF6CC | 0];
  var BANDS = WARM.length - 1;

  /**
   * The fire. Hot gas comes off the logs, rises through air that swirls, draws together as it goes up, and burns
   * away, fastest at its edges: so it tears into tongues that lick, break off and go out by themselves. It's worked
   * out on a grid twice as fine as the picture and drawn in a handful of colours with clean edges.
   */
  function Fire(w, h, seed) {
    this.w = w; this.h = h;
    this.rnd = new Random(seed);
    this.noise = new Noise(seed);
    this.sparks = [];
    this.t = 0;
    var gw = this.gw = w * FINE, gh = this.gh = h * FINE;
    this.gas = new Float32Array(gw * gh);
    this.other = new Float32Array(gw * gh);
    var nw = this.nw = (gw / NODE | 0) + 2, nh = this.nh = (gh / NODE | 0) + 2;
    this.across = new Float32Array(nw * nh);
    this.up = new Float32Array(nw * nh);
    this.burn = new Float32Array(nw * nh);
    this.rowAcross = new Float32Array(nw);
    this.rowUp = new Float32Array(nw);
    this.rowBurn = new Float32Array(nw);
    // The highest row there's any gas in, in each of the two
    this.top = gh; this.topOther = gh;
    this.heat = new Float32Array(w * h);
    this.meanHeat = 0.2; this.meanX = 0; this.meanY = 0;
    // How hard it burns: 0 out, 1 a good fire, 1.5 roaring; it eases toward target
    this.level = 1; this.target = 1;
    // How bright it is against its usual, and where its light comes from: about -1..1
    this.flicker = 0; this.swayX = 0; this.swayY = 0;
    this.popIn = 4; this.popX = 0; this.pop = 0;
    // Where it may be drawn: all of its lower half, an arch above that, as a firebox is shaped
    this.inside = new Uint8Array(w * h);
    for (var i = 0; i < w * h; i++) {
      var u = (i % w) / (w - 1) * 2 - 1, v = (h - 1 - (i / w | 0)) / (h - 1), a = max(0, v - 0.5) / 0.5;
      this.inside[i] = u * u + a * a <= 1 ? 1 : 0;
    }
  }

  /** Straight to a level, no easing: doused, say. */
  Fire.prototype.jump = function (to) {
    this.level = this.target = to;
    if (to <= 0) { this.gas.fill(0); this.top = this.gh; }
  };

  Fire.prototype.step = function (dt) {
    this.t = fround(this.t + dt);
    this.level += (this.target - this.level) * min(1, dt * 0.8);
    this.air();
    this.feed();
    this.flow(dt / 2);
    this.flow(dt / 2);
    this.measure(dt);
    this.crackle(dt);
  };

  /** The air: drawn in toward the middle as it rises, swirling in slow eddies and quick ones that ride up with it. */
  Fire.prototype.air = function () {
    var t = this.t, w = this.w, h = this.h, nw = this.nw, noise = this.noise;
    var s = h / 42, wild = s * (1 + 0.7 * max(0, this.level - 1));
    for (var j = 0; j < this.nh; j++) {
      var y = j * NODE / FINE, v = 1 - y / h, end = 44 * pow(max(0, v - 0.67), 1.6);
      for (var i = 0; i < nw; i++) {
        var x = i * NODE / FINE;
        var big = noise.value(x / (12 * s) + 7, y / (15 * s) + t * 1.3) - 0.5;
        var small = noise.value(x / (5 * s) + 31, y / (7 * s) + t * 4.4) - 0.5;
        var k = j * nw + i;
        this.across[k] = (big * 44 + small * 64) * (0.25 + 0.9 * v) * wild - (x - w / 2) * 2 * v * s;
        this.up[k] = (37 + 16 * v + small * 14) * s;
        this.burn[k] = 0.15 + 2.4 * noise.value(x / (2.5 * s) + 60, y / (5.5 * s) + t * 5.2) + end;
      }
    }
  };

  /** The gas coming off the logs: here more, there less, moving about along them; most in the middle. */
  Fire.prototype.feed = function () {
    var t = this.t, gw = this.gw, gh = this.gh, gas = this.gas, noise = this.noise, level = this.level;
    var s = this.h / 42, low = pow(min(1, level), 0.45) * min(1, level * 8);
    for (var x = 0; x < gw; x++) {
      var u = (x + 0.5) / gw * 2 - 1, env = max(0, 1 - pow(abs(u / 1.03), 2.4));
      if (env <= 0) continue;
      var n = noise.value(x / (FINE * 7.5 * s) + t * 0.16, t * 1.15) * 0.66 +
        noise.value(x / (FINE * 3.4 * s) - t * 0.3, t * 2.6 + 50) * 0.34;
      var hot = low * pow(env, 0.55) * (0.32 + 1.5 * n) * (1 - 0.22 * max(0, level - 1));
      if (this.pop > 0) { var d = (x - this.popX) / (FINE * 3); hot += this.pop * 0.6 * max(0, 1 - d * d); }
      hot = min(1.35, hot);
      var bed = max(0, gh - (FINE * (2.5 + 6.5 * (1 - u * u)) * s * (0.4 + 0.6 * low) | 0));
      if (bed < this.top) this.top = bed;
      for (var i = bed * gw + x; i < gas.length; i += gw) if (gas[i] < hot) gas[i] += (hot - gas[i]) * 0.55;
    }
  };

  /** The gas carried along by the air, cooling as it burns: faster where there's less of it. */
  Fire.prototype.flow = function (dt) {
    var gw = this.gw, gh = this.gh, nw = this.nw, gas = this.gas, next = this.other;
    var across = this.across, up = this.up, burn = this.burn, ra = this.rowAcross, ru = this.rowUp, rb = this.rowBurn;
    var rate = dt * 0.66 / pow(0.42 + 0.58 * this.level, 1.1), k = dt * FINE;
    var from = max(0, this.top - (RISE * this.h / 42 * k | 0) - 2);
    if (this.topOther < from) next.fill(0, this.topOther * gw, from * gw);
    var highest = gh;
    for (var y = from; y < gh; y++) {
      var j = y / NODE | 0, fy = (y - j * NODE) / NODE, i;
      for (i = 0; i < nw; i++) {
        var n = j * nw + i;
        ra[i] = across[n] + (across[n + nw] - across[n]) * fy;
        ru[i] = up[n] + (up[n + nw] - up[n]) * fy;
        rb[i] = burn[n] + (burn[n + nw] - burn[n]) * fy;
      }
      var any = false, row = y * gw;
      for (i = 0; i < nw - 1; i++) {
        var ax = ra[i], ay = ru[i], out = rb[i];
        var dax = (ra[i + 1] - ax) / NODE, day = (ru[i + 1] - ay) / NODE, dout = (rb[i + 1] - out) / NODE;
        for (var x = i * NODE, end = min(gw, (i + 1) * NODE); x < end; x++) {
          // What's here now was there a moment ago
          var here = gas[row + x];
          var sx = x - ax * k, sy = y + ay * (0.8 + 0.35 * (here < 1 ? here : 1)) * k;
          var x0 = sx | 0, y0 = sy | 0, v = 0;
          if (sx >= 0 && x0 < gw - 1 && y0 < gh - 1) {
            var u = sx - x0, m = y0 * gw + x0;
            var a = gas[m] + (gas[m + 1] - gas[m]) * u, b = gas[m + gw] + (gas[m + gw + 1] - gas[m + gw]) * u;
            v = a + (b - a) * (sy - y0);
          } else if (y0 >= gh - 1 && x0 >= 0 && x0 < gw) v = gas[(gh - 1) * gw + x0];
          if (v > 0) v -= rate * out * (v < 0.8 ? 1 + 1.5 * (0.8 - v) : 1);
          if (v > 0) any = true; else v = 0;
          next[row + x] = v;
          ax += dax; ay += day; out += dout;
        }
      }
      if (any && highest === gh) highest = y;
    }
    this.gas = next; this.other = gas;
    this.topOther = this.top; this.top = highest;
  };

  /** Each pixel's heat, and from them how bright the whole of it is, and where its light's coming from. */
  Fire.prototype.measure = function (dt) {
    var w = this.w, h = this.h, gw = this.gw, gas = this.gas, heat = this.heat, sum = 0, sx = 0, sy = 0;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var g = y * FINE * gw + x * FINE;
      var v = (gas[g] + gas[g + 1] + gas[g + gw] + gas[g + gw + 1]) / 4;
      heat[y * w + x] = v;
      sum += v; sx += v * x; sy += v * (h - y);
    }
    var m = sum / heat.length;
    this.meanHeat += (m - this.meanHeat) * min(1, dt * 0.4);
    var f = clamp((m - this.meanHeat) / max(this.meanHeat, 0.04) * 3.2, -1, 1);
    this.flicker += (f - this.flicker) * min(1, dt * 9);
    if (sum > 1) {
      var cx = sx / sum, cy = sy / sum;
      if (this.meanX === 0) { this.meanX = cx; this.meanY = cy; }
      this.meanX += (cx - this.meanX) * min(1, dt * 0.3);
      this.meanY += (cy - this.meanY) * min(1, dt * 0.3);
      this.swayX += (clamp((cx - this.meanX) / w * 14, -1, 1) - this.swayX) * min(1, dt * 8);
      this.swayY += (clamp((cy - this.meanY) / h * 14, -1, 1) - this.swayY) * min(1, dt * 8);
    }
  };

  Fire.prototype.spark = function (x, y, vx, vy, span) { this.sparks.push({ x: x, y: y, vx: vx, vy: vy, life: span, span: span }); };

  /** Sparks: one now and then off the hottest part, up into the chimney; and a handful, when a log pops. */
  Fire.prototype.crackle = function (dt) {
    var rnd = this.rnd, w = this.w, h = this.h, level = this.level, span, vx, x, y;
    this.pop = max(0, this.pop - dt * 3.5);
    this.popIn -= dt * level;
    if (this.popIn <= 0) {
      this.popIn = 5 + rnd.next() * 11;
      this.pop = 1;
      this.popX = this.gw * (0.28 + 0.44 * rnd.next());
      for (var n = 4 + rnd.under(5); n > 0; n--) {
        span = 0.45 + rnd.next() * 0.8;
        vx = (rnd.next() - 0.5) * 44;
        this.spark(this.popX / FINE, h - 9 * h / 42, vx, -(22 + rnd.next() * 34), span);
      }
    }
    if (rnd.next() < dt * 5 * level * level) {
      span = 0.7 + rnd.next() * 1.1;
      x = w * (0.28 + 0.44 * rnd.next());
      y = h * (0.4 + 0.3 * rnd.next());
      vx = (rnd.next() - 0.5) * 10;
      this.spark(x, y, vx, -(15 + rnd.next() * 20), span);
    }
    var t = this.t;
    this.sparks = this.sparks.filter(function (s) {
      s.life -= dt;
      s.vx *= 1 - 1.5 * dt;
      s.x += (s.vx + sin(t * 6 + s.span * 20) * 8) * dt;
      s.y += s.vy * dt;
      return s.life > 0 && s.y >= 0;
    });
  };

  function band(v) { var b = BANDS; while (b > 1 && v < EDGES[b - 1]) b--; return b; }

  /** Draws the fire with its top left at ox, oy: anywhere, even partly off the picture (a fire gone for a walk). */
  Fire.prototype.draw = function (out, ox, oy) {
    var w = this.w, h = this.h, x, y;
    for (y = 0; y < h; y++) {
      if (oy + y < 0 || oy + y >= H) continue;
      for (x = 0; x < w; x++) {
        if (ox + x < 0 || ox + x >= W) continue;
        var i = y * w + x, v = this.heat[i];
        if (v < EDGES[0] || !this.inside[i]) continue;
        out[(oy + y) * W + ox + x] = WARM[band(v)];
      }
    }
    for (i = 0; i < this.sparks.length; i++) {
      var s = this.sparks[i], k = s.life / s.span;
      x = s.x | 0; y = s.y | 0;
      if (x < 0 || y < 0 || x >= w || y >= h || !this.inside[y * w + x]) continue;
      put(out, ox + x, oy + y, k > 0.55 ? WARM[BANDS - 1] : k > 0.25 ? WARM[BANDS - 3] : WARM[2]);
    }
  };

  /** The glow of what's still seen of it, where it was drawn, each pixel k times as bright as it is. */
  Fire.prototype.shine = function (out, ox, oy, halo, k) {
    var w = this.w, h = this.h;
    for (var y = 0; y < h; y++) {
      if (oy + y < 0 || oy + y >= H) continue;
      for (var x = 0; x < w; x++) {
        if (ox + x < 0 || ox + x >= W) continue;
        var v = this.heat[y * w + x];
        if (v < EDGES[1]) continue;
        var c = out[(oy + y) * W + ox + x];
        if (c === WARM[band(v)]) halo.add(ox + x, oy + y, c, k);
      }
    }
    for (var i = 0; i < this.sparks.length; i++) {
      var s = this.sparks[i];
      halo.add(ox + (s.x | 0), oy + (s.y | 0), WARM[BANDS - 2], 2.5 * s.life / s.span);
    }
  };

  // --------------------------------------------------------------------------------------------------- the light

  /** The fire's light's colour, to its brightest channel. */
  var LR = 1, LG = 0.79, LB = 0.46;
  /** A pixel without the fire on it: of its brightness, so much red, green and blue. */
  var NIGHT_R = 0.26, NIGHT_G = 0.34, NIGHT_B = 0.56;
  /** How much more of the fire's light what's turned to it gets as it leans over; and of a lamp's. */
  var LEAN = 0.42, SHAPE = 1.1;

  /** A light on the room: an ellipse rx x ry round x, y, falling off over the outer `soft` of it. */
  function Glow(rx, ry, r, g, b, soft) {
    this.x = 0; this.y = 0; this.rx = rx; this.ry = ry; this.r = r; this.g = g; this.b = b; this.soft = soft;
    this.strength = 1;
    this.cast = null;
  }
  Glow.prototype.at = function (x, y, strength) { this.x = x; this.y = y; this.strength = strength; return this; };

  /**
   * The light on the room. Its picture was painted by firelight; a map made with it says how much of each pixel's
   * light is the fire's, and which way what's painted there faces. So each pixel is two colours: what it is without
   * the fire, dim and blue, and what the fire adds. The room gets brighter and dimmer with the fire, goes cold when
   * it's out, and as the flames lean, the sides of the stones that face them catch more of it.
   */
  function RoomLight(pixels, map) {
    this.unlit = new Int32Array(N);
    this.lit = new Int32Array(N);
    this.near = new Int16Array(N);
    this.fire = 1; this.leanX = 0; this.leanY = 0;
    this.row = new Int16Array(W);
    var cy = FIRE.b - FIRE_H * 0.3;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var i = y * W + x, c = pixels[i], m = map[i], r = red(c), g = green(c), b = blue(c);
      var f = blue(m) / 255, l = 0.3 * r + 0.59 * g + 0.11 * b;
      var dim = rgb(r + (l * NIGHT_R + 3 - r) * f | 0, g + (l * NIGHT_G + 5 - g) * f | 0, b + (l * NIGHT_B + 11 - b) * f | 0);
      this.unlit[i] = dim & 0xFFFFFF | red(m) - 128 << 24;
      this.lit[i] = c & 0xFFFFFF | green(m) - 128 << 24;
      var dx = (x - FIRE_CX) / REACH, dy = (y - cy) / (REACH * 0.8);
      this.near[i] = pow(max(0, 1 - sqrt(dx * dx + dy * dy)), 1.5) * 4096;
    }
  }

  RoomLight.prototype.set = function (strength, x, y) {
    this.fire = strength; this.leanX = x; this.leanY = y;
    var near = 65536 * strength;
    this.r0 = 0.37 * 65536 + 0.22 * near * LR | 0; this.r1 = 0.62 * near * LR | 0;
    this.g0 = 0.385 * 65536 + 0.22 * near * LG | 0; this.g1 = 0.62 * near * LG | 0;
    this.b0 = 0.46 * 65536 + 0.22 * near * LB | 0; this.b1 = 0.62 * near * LB | 0;
  };

  RoomLight.prototype.draw = function (out) {
    var unlit = this.unlit, lit = this.lit, e0 = this.fire * 256 | 0;
    var sx = this.fire * this.leanX * LEAN * 256 / 127 | 0, sy = this.fire * this.leanY * LEAN * 256 / 127 | 0;
    for (var i = 0; i < N; i++) {
      var u = unlit[i], l = lit[i], e = e0 + (u >> 24) * sx + (l >> 24) * sy;
      if (e < 0) e = 0;
      var r = u >> 16 & 255, g = u >> 8 & 255, b = u & 255;
      out[i] = rgb(r + (((l >> 16 & 255) - r) * e >> 8), g + (((l >> 8 & 255) - g) * e >> 8), b + (((l & 255) - b) * e >> 8));
    }
  };

  /** c, a thing's own colour, at x, y in this frame's light: a little of the room's, cool, and the fire's, warm. */
  RoomLight.prototype.light = function (x, y, c) {
    var n = this.near[y * W + x];
    return rgb(red(c) * (this.r0 + (this.r1 * n >> 12)) >> 16, green(c) * (this.g0 + (this.g1 * n >> 12)) >> 16,
      blue(c) * (this.b0 + (this.b1 * n >> 12)) >> 16);
  };

  /** How much of the fire's light gets to x, y this frame. */
  RoomLight.prototype.at = function (x, y) { return this.near[y * W + x] * this.fire / 4096; };

  /** A light on the room: what faces it brighter, and coloured. (One that stands still has its shape worked out once.) */
  RoomLight.prototype.glow = function (out, gl) {
    if (gl.strength <= 0) return;
    var x0 = max(0, gl.x - gl.rx | 0), x1 = min(W - 1, gl.x + gl.rx | 0);
    var y0 = max(0, gl.y - gl.ry | 0), y1 = min(H - 1, gl.y + gl.ry | 0), wide = x1 - x0 + 1, y;
    if (wide <= 0 || y1 < y0) return;
    var cast = gl.cast;
    if (!cast || cast.x !== gl.x || cast.y !== gl.y) cast = gl.cast = { x: gl.x, y: gl.y, much: null };
    else if (!cast.much) {
      cast.much = new Int16Array(wide * (y1 - y0 + 1));
      for (y = y0; y <= y1; y++) this.spread(gl, y, x0, x1, cast.much, (y - y0) * wide);
    }
    var kept = cast.much, much = kept || this.row;
    var kr = gl.strength * gl.r * 1.6 * 4096 | 0, kg = gl.strength * gl.g * 1.6 * 4096 | 0, kb = gl.strength * gl.b * 1.6 * 4096 | 0;
    for (y = y0; y <= y1; y++) {
      if (!kept) this.spread(gl, y, x0, x1, much, 0);
      var n = kept ? (y - y0) * wide : 0;
      for (var i = y * W + x0, end = y * W + x1; i <= end; i++) {
        var f = much[n++];
        if (f === 0) continue;
        var c = out[i], r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255;
        out[i] = rgb(r + ((4 * r + 115) * (f * kr >> 12) >> 14), g + ((4 * g + 115) * (f * kg >> 12) >> 14), b + ((4 * b + 115) * (f * kb >> 12) >> 14));
      }
    }
  };

  /** How much of a light each pixel of row y gets, from column x0 to x1. */
  RoomLight.prototype.spread = function (gl, y, x0, x1, to, at) {
    // A hard edged one's a beam: straight on, all of it as bright whichever way it faces
    var shaped = gl.soft > 0.5 ? SHAPE / 127 : 0, dy = (y - gl.y) / gl.ry;
    for (var x = x0; x <= x1; x++) {
      var dx = (x - gl.x) / gl.rx, d2 = dx * dx + dy * dy, f = 0;
      if (d2 < 1) {
        var d = sqrt(d2), i = y * W + x;
        f = min(1, (1 - d) / gl.soft);
        if (shaped > 0) f *= max(0.15, 1 - shaped * ((this.unlit[i] >> 24) * dx + (this.lit[i] >> 24) * dy) * (1 + d));
      }
      to[at + x - x0] = f * 4096;
    }
  };

  /**
   * The glow round whatever shines: the fire, the candles, every light on the tree. Each puts its colour in (add) as
   * the frame's drawn; then all of it, blurred, goes over the picture (draw), as light spreads in a lens. It's worked
   * out on squares of CELL pixels and smoothed between them; the picture's pixels stay square.
   */
  var CELL = 4, FAR = 4, LEAST = 258;
  var HW = W / CELL + 2, HH = H / CELL + 2;
  var WHITE_ALL = 65536 / 255 / (CELL * CELL * 256);
  var TIGHT = 0.8 * WHITE_ALL / (81 / 64), WIDE = 0.9 * WHITE_ALL / (9 / 8 * 81 / 64 * 81 / 64);

  function Halo() {
    this.lit = [0, 1, 2].map(function () { return new Int32Array(HW * HH); });
    this.wide = [0, 1, 2].map(function () { return new Int32Array(HW * HH); });
    this.row = [0, 1, 2].map(function () { return new Int32Array(HW); });
    this.tmp = new Int32Array(HW * HH);
    this.line = new Int32Array(HW + 2 * FAR + 1);
    this.sum = new Int32Array(HW);
  }
  Halo.prototype.clear = function () { for (var c = 0; c < 3; c++) this.lit[c].fill(0); };

  /** A light at x, y, coloured c, k times as bright as a pixel of it. */
  Halo.prototype.add = function (x, y, c, k) {
    var cx = (x + 2) / CELL | 0, cy = (y + 2) / CELL | 0;
    if (x < 0 || y < 0 || cx >= HW || cy >= HH) return;
    var i = cy * HW + cx, q = k * 256 | 0;
    this.lit[0][i] += red(c) * q; this.lit[1][i] += green(c) * q; this.lit[2][i] += blue(c) * q;
  };

  Halo.prototype.draw = function (out) {
    var c, x, y, i;
    for (c = 0; c < 3; c++) {
      var a = this.lit[c], b = this.wide[c];
      this.blur(a, a, 1);
      this.blur(a, b, FAR);
      this.blur(b, b, FAR);
      this.blur(a, a, 1);
      for (i = 0; i < a.length; i++) a[i] = min(65535, a[i] * TIGHT + b[i] * WIDE);
    }
    var rr = this.row[0], rg = this.row[1], rb = this.row[2], to = HW - 2;
    for (y = 0; y < H; y++) {
      var gy = y / CELL | 0, part = y - gy * CELL, most = 0, o = gy * HW;
      for (c = 0; c < 3; c++) {
        var lit = this.lit[c], row = this.row[c];
        for (x = 0; x <= to; x++) {
          var v = lit[o + x] * (CELL - part) + lit[o + HW + x] * part >> 2;
          row[x] = v;
          if (v > most) most = v;
        }
      }
      if (most < LEAST) continue;
      for (var gx = 0; gx < to; gx++) {
        var r = rr[gx], g = rg[gx], u = rb[gx], r1 = rr[gx + 1], g1 = rg[gx + 1], u1 = rb[gx + 1];
        if (r < LEAST && g < LEAST && u < LEAST && r1 < LEAST && g1 < LEAST && u1 < LEAST) continue;
        var dr = (r1 - r) / CELL | 0, dg = (g1 - g) / CELL | 0, du = (u1 - u) / CELL | 0;
        for (i = y * W + gx * CELL, x = 0; x < CELL; x++, i++) {
          // (As much of what's left to white: so that it never burns out flat)
          var p = out[i], pr = p >> 16 & 255, pg = p >> 8 & 255, pb = p & 255;
          out[i] = -16777216 | pr + ((255 - pr) * r >> 16) << 16 | pg + ((255 - pg) * g >> 16) << 8 | pb + ((255 - pb) * u >> 16);
          r += dr; g += dg; u += du;
        }
      }
    }
  };

  /** Each square as the sum of those up to r from it, across, then down. */
  Halo.prototype.blur = function (from, to, r) {
    var shift = r > 1 ? 3 : 0, line = this.line, sum = this.sum, tmp = this.tmp, x, y, o, s;
    for (y = 0; y < HH; y++) {
      o = y * HW;
      line.fill(0);
      for (x = 0; x < HW; x++) line[r + x] = from[o + x];
      s = 0;
      for (x = 0; x < 2 * r; x++) s += line[x];
      for (x = 0; x < HW; x++) { s += line[x + 2 * r]; tmp[o + x] = s >> shift; s -= line[x]; }
    }
    sum.fill(0);
    for (y = 0; y < r; y++) for (x = 0; x < HW; x++) sum[x] += tmp[y * HW + x];
    for (y = 0; y < HH; y++) {
      o = y * HW;
      if (y + r < HH) for (x = 0; x < HW; x++) sum[x] += tmp[o + r * HW + x];
      for (x = 0; x < HW; x++) to[o + x] = sum[x] >> 3;
      if (y - r >= 0) for (x = 0; x < HW; x++) sum[x] -= tmp[o - r * HW + x];
    }
  };

  // -------------------------------------------------------------------------------------------------- the window

  /** What's usually seen of the forest: its column and row at the window's top left. */
  var HOME_X = HOME + (VIEW_W - 53 >> 1), HOME_Y = 2;
  var FROST_LOW = 0xFF7FB2DC | 0, FROST = 0xFFA6D2F0 | 0, FROST_HI = 0xFFDCF2FE | 0, FLAKE = 0xFFEAF2FF | 0;

  /** c through the cold air and the glass: bluer, and a little lighter in its darks. */
  function cold(c) { return rgb(red(c) * 0.9 + 12 | 0, green(c) + 32, blue(c) * 1.06 + 62 | 0); }

  /**
   * The window: which of its pixels are glass, and what's seen through it: the forest at night, its stars twinkling,
   * snow coming down in front of it, thicker and thinner; or what a gag has out there. Frost keeps to the edges of
   * the panes, over all of it, and the fire's reflected in the glass.
   */
  function Window(pixels, forest) {
    var ww = WIN_W, wh = WIN_H, glass = this.glass = new Uint8Array(ww * wh), x, y, n;
    function px(gx, gy) { return pixels[(WINDOW.t + gy) * W + WINDOW.l + gx]; }
    for (y = 0; y < wh; y++) for (x = 0; x < ww; x++) {
      var c = px(x, y);
      if (blue(c) > red(c) + GLASS && blue(c) >= green(c) - 6) glass[y * ww + x] = 1;
    }
    // The painted flakes on the panes are glass too: bright, with glass close by on both sides
    var was = glass.slice();
    function close(gx, gy, sx, sy) {
      for (var k = 1; k <= 2; k++) {
        var a = gx + sx * k, b = gy + sy * k;
        if (a >= 0 && a < ww && b >= 0 && b < wh && was[b * ww + a]) return true;
      }
      return false;
    }
    for (y = 0; y < wh; y++) for (x = 0; x < ww; x++) {
      if (was[y * ww + x]) continue;
      var p = px(x, y);
      if (min(red(p), green(p), blue(p)) < 120) continue;
      if ((close(x, y, -1, 0) && close(x, y, 1, 0)) || (close(x, y, 0, -1) && close(x, y, 0, 1))) glass[y * ww + x] = 1;
    }
    var panes = [];
    for (n = 0; n < glass.length; n++) if (glass[n]) panes.push(n);
    this.panes = Int32Array.from(panes);

    // Frost: from each pane's edges in, further in its corners, most of all the lower ones, its front ragged
    var noise = new Noise(5);
    function reach(gx, gy, dx, dy) {
      var k = 0;
      while (k < 14 && gx + dx * k >= 0 && gx + dx * k < ww && gy + dy * k >= 0 && gy + dy * k < wh && glass[(gy + dy * k) * ww + gx + dx * k]) k++;
      return k;
    }
    this.frost = new Float32Array(panes.length);
    this.frostColour = new Int32Array(panes.length);
    this.mirror = new Float32Array(panes.length);
    this.outside = new Int32Array(panes.length);
    this.places = new Int32Array(panes.length);
    var stars = [];
    function sky(a, b) { return forest.px[b * forest.w + a]; }
    for (n = 0; n < panes.length; n++) {
      var gx = panes[n] % ww, gy = panes[n] / ww | 0;
      var side = min(reach(gx, gy, -1, 0), reach(gx, gy, 1, 0));
      var end = min(reach(gx, gy, 0, -1), reach(gx, gy, 0, 1) * 0.72);
      var corner = max(0, 1 - Math.hypot(side - 1, end - 1) / 7.5);
      var edge = max(0, 1 - (min(side, end) - 1) / 1.8);
      var rag = noise.value(gx * 0.8, gy * 0.8) * 0.6 + noise.value(gx * 0.3 + 9, gy * 0.3) * 0.4;
      var k = max(edge * 0.72, corner * 1.1) + (rag - 0.5) * 0.6;
      this.frost[n] = round(clamp((k - 0.3) * 1.5, 0, 1) * 4) / 4 * 0.8;
      this.frostColour[n] = k > 0.98 ? FROST_HI : k > 0.66 ? FROST : FROST_LOW;
      this.mirror[n] = max(0, 1 - Math.hypot((gx - 10) / 17, (gy - 58) / 15));
      this.places[n] = (WINDOW.t + gy) * W + WINDOW.l + gx;
      var fx = gx + HOME_X, fy = gy + HOME_Y;
      this.outside[n] = cold(sky(fx, fy));
      if (fy >= 1 && fy < 34 && fx >= 1 && fx < VIEW_W - 1 && luma(sky(fx, fy)) > 95 &&
        max(luma(sky(fx - 1, fy)), luma(sky(fx + 1, fy)), luma(sky(fx, fy - 1)), luma(sky(fx, fy + 1))) < 62) stars.push(this.places[n]);
    }
    this.stars = stars;
    this.t = 0;

    // Snow: far flakes small, dim and slow, near ones big and quick
    var rnd = this.rnd = new Random(3), count = this.flakes = ww * wh / 30 | 0;
    this.wind = new Noise(12);
    this.xs = new Float32Array(count); this.ys = new Float32Array(count);
    this.near = new Float32Array(count); this.phase = new Float32Array(count);
    for (n = 0; n < count; n++) this.xs[n] = rnd.next() * ww;
    for (n = 0; n < count; n++) this.ys[n] = rnd.next() * wh;
    for (n = 0; n < count; n++) { var q = rnd.next(); this.near[n] = q * q; }
    for (n = 0; n < count; n++) this.phase[n] = rnd.next() * 6.28;
  }

  Window.prototype.isGlass = function (x, y) {
    var gx = x - WINDOW.l, gy = y - WINDOW.t;
    return gx >= 0 && gx < WIN_W && gy >= 0 && gy < WIN_H && this.glass[gy * WIN_W + gx] === 1;
  };

  Window.prototype.step = function (dt) {
    var t = this.t = fround(this.t + dt), xs = this.xs, ys = this.ys;
    var wind = (this.wind.value(t * 0.06, 3) - 0.42) * 26;
    for (var i = 0; i < this.flakes; i++) {
      var near = this.near[i];
      ys[i] += (5 + 15 * near) * dt;
      xs[i] += (sin(t * 1.3 + this.phase[i]) * 3 - wind * (0.35 + 0.65 * near)) * dt;
      if (ys[i] >= WIN_H) { ys[i] -= WIN_H; xs[i] = this.rnd.next() * WIN_W; }
      if (xs[i] < 0) xs[i] += WIN_W;
      if (xs[i] >= WIN_W) xs[i] -= WIN_W;
    }
  };

  /** The night outside, as it always is: the forest under the moon. */
  Window.prototype.night = function (out) {
    var n, t = this.t;
    for (n = 0; n < this.places.length; n++) out[this.places[n]] = this.outside[n];
    for (n = 0; n < this.stars.length; n++) {
      var k = 0.95 + 0.55 * sin(t * (0.9 + n * 0.37 % 1.6) + n * 2.1), at = this.stars[n];
      out[at] = mul(out[at], k, k, k);
    }
  };

  /** What a gag has outside instead: its view, and over it the sky. */
  Window.prototype.view = function (out, stage) {
    var view = stage.view, sky = stage.sky;
    if (!view) return;
    var ox = round(stage.viewX) + (VIEW_W - WIN_W >> 1), oy = round(stage.viewY) + (view.h - WIN_H >> 1);
    var kox = round(stage.skyX) + (sky.w - WIN_W >> 1), koy = round(stage.skyY);
    for (var n = 0; n < this.panes.length; n++) {
      var gx = this.panes[n] % WIN_W, gy = this.panes[n] / WIN_W | 0, pic, x, y;
      if (oy + gy >= 0 && oy + gy < view.h) { pic = view; x = ox + gx; y = oy + gy; }
      else if (koy + gy >= 0 && koy + gy < sky.h) { pic = sky; x = kox + gx; y = koy + gy; }
      else continue;
      if (x >= 0 && x < pic.w) out[this.places[n]] = cold(pic.px[y * pic.w + x]);
    }
  };

  Window.prototype.snow = function (out) {
    var falling = this.flakes * (0.35 + 0.65 * this.wind.value(this.t * 0.03, 40)) | 0;
    for (var i = 0; i < falling; i++) {
      var x = this.xs[i] | 0, y = this.ys[i] | 0, k = this.near[i];
      this.flake(out, x, y, 0.42 + 0.55 * k);
      if (k > 0.72) this.flake(out, x, y + 1, 0.55);
      if (k > 0.9) this.flake(out, x + 1, y, 0.6);
    }
  };
  Window.prototype.flake = function (out, x, y, a) {
    if (x < 0 || y < 0 || x >= WIN_W || y >= WIN_H || !this.glass[y * WIN_W + x]) return;
    var i = (WINDOW.t + y) * W + WINDOW.l + x;
    out[i] = mix(out[i], FLAKE, a);
  };

  /** What's on the glass itself, over all that's outside: the fire in it, and the frost. */
  Window.prototype.over = function (out, fire) {
    for (var n = 0; n < this.places.length; n++) {
      var i = this.places[n], m = this.mirror[n] * fire, f = this.frost[n];
      if (m > 0.02) { var c = out[i]; out[i] = rgb(red(c) + 54 * m * LR | 0, green(c) + 34 * m * LG | 0, blue(c) + 20 * m * LB | 0); }
      if (f > 0) out[i] = mix(out[i], this.frostColour[n], f);
    }
  };

  // -------------------------------------------------------------------------------------------------- the hearth

  var ASH = 0xFF2A1210 | 0;
  var CANDLE_LOW = 0xFF8A5A3A | 0, CANDLE_HEART = 0xFFFFE9A8 | 0, CANDLE = 0xFFFFF6D0 | 0, CANDLE_TIP = 0xFFFFC65A | 0, CANDLE_EDGE = 0xFFF2963A | 0;
  /** The steam's foot, at the mug's mouth, and how high it goes. */
  var MUG_X = 251, MUG_Y = 105, STEAM = 17, STEAM_COLOUR = 0xFFD6DCEA | 0;

  /**
   * What else glows and drifts about the fireplace: the ember bed under the grate, breathing, and the logs' edges,
   * red for a long while after the flames are gone; the candles on the mantel; the steam off the mug; dust in the
   * firelight.
   */
  function Hearth(pixels, front) {
    this.noise = new Noise(31);
    this.t = 0;
    this.edges = front.filter(function (i) { var c = pixels[i]; return luma(c) > 88 && red(c) > 2 * blue(c); });
    this.bed = []; this.bedHeat = [];
    for (var y = GRATE - 1; y <= GRATE + 2; y++) for (var x = FIRE.l + 2; x <= FIRE.r - 2; x++) {
      var c = pixels[y * W + x];
      if (red(c) > 96 && red(c) > 2 * blue(c)) { this.bed.push(y * W + x); this.bedHeat.push(clamp(luma(c) / 170, 0.35, 1)); }
    }
    this.motes = [];
    for (var n = 0; n < 16; n++) {
      var r = new Random(n + 5);
      this.motes.push({ x: r.next() * 170 - 85, y: r.next() * 110 - 86, span: 7 + r.next() * 8, phase: r.next() * 20, drift: r.next() - 0.5 });
    }
  }

  /** An ember's colour, k hot (0..1): in the fire's colours, black at its coldest. */
  function glowing(k) {
    var f = clamp(k, 0, 1) * 6, n = min(5, f | 0);
    return mix(n === 0 ? ASH : WARM[n], WARM[n + 1], f - n);
  }

  Hearth.prototype.embers = function (out, fire, halo) {
    var t = this.t, noise = this.noise, fed = 0.5 + 0.5 * min(1, fire.level), n, i, x, y, k, c;
    for (n = 0; n < this.bed.length; n++) {
      i = this.bed[n]; x = i % W; y = i / W | 0;
      k = this.bedHeat[n] * fed * (0.35 + 0.8 * noise.value(x * 0.16, y * 0.5 + t * 0.22) + 0.35 * noise.value(x * 0.5 + 50, y * 0.9 - t * 0.8));
      c = out[i] = glowing(k);
      if (k > 0.5) halo.add(x, y, c, 0.28);
    }
    // The logs' edges: they were painted lit by the flames; without them, they glow by themselves
    var alone = clamp(1 - fire.level / 0.8, 0, 1);
    if (alone > 0) for (n = 0; n < this.edges.length; n++) {
      i = this.edges[n]; x = i % W; y = i / W | 0;
      k = noise.value(x * 0.22, y * 0.4 + t * 0.3) * 1.3 - 0.25;
      if (k <= 0) continue;
      c = glowing(0.35 + 0.5 * k);
      out[i] = mix(out[i], c, min(1, alone * (0.35 + k)));
      if (k > 0.5) halo.add(x, y, c, 0.3 * alone);
    }
  };

  /** The candles' flames, standing on their wicks, wavering. */
  Hearth.prototype.candles = function (out, halo) {
    var t = this.t, noise = this.noise;
    for (var n = 0; n < CANDLES.length; n++) {
      var x = CANDLES[n][0], y = CANDLES[n][1];
      var sway = noise.value(t * 1.1 + n * 17, 2) * 2 - 1, tall = 4 + 1.6 * noise.value(t * 2.1 + n * 9, 8) | 0, dip = noise.value(t * 0.5 + n * 5, 20);
      put(out, x, y, CANDLE_LOW);
      for (var up = 1; up <= tall; up++) {
        var cx = x + (up > 2 ? round(sway * (up - 1) * 0.42) : 0);
        put(out, cx, y - up, up === 1 ? CANDLE_HEART : up < tall ? CANDLE : CANDLE_TIP);
        if (up <= 2) {
          put(out, cx - 1, y - up, CANDLE_EDGE);
          if (up === 2 || dip > 0.4) put(out, cx + 1, y - up, CANDLE_EDGE);
        }
      }
      halo.add(x, y - 2, CANDLE_TIP, 6 + 3 * dip);
    }
  };

  /** The candles' light on the stones behind them, coming and going a little. */
  Hearth.prototype.candlelight = function (n) { return 0.14 * this.noise.value(this.t * 1.3 + n * 9, 14); };

  /** Steam off the mug, two wisps winding round each other, thinning as they go up. */
  Hearth.prototype.steam = function (out) {
    var t = this.t, noise = this.noise;
    for (var up = 0; up < STEAM; up++) {
      var y = MUG_Y - up, k = up / STEAM;
      for (var wisp = 0; wisp <= 1; wisp++) {
        var cx = MUG_X + sin(up * 0.42 - t * 1.7 + wisp * 2.6) * (0.8 + 2.2 * k) + (noise.value(t * 0.4 + wisp * 7, up * 0.12) - 0.5) * 5 * k;
        var a = 0.34 * (1 - k) * min(1, up / 2 + 0.3) * (0.35 + noise.value(up * 0.22 - t * 1.9, wisp * 11 + t * 0.2)), half = 0.9 + 1.3 * k;
        for (var x = round(cx - half), end = round(cx + half); x <= end; x++) if (x < W) out[y * W + x] = mix(out[y * W + x], STEAM_COLOUR, a);
      }
    }
  };

  /** Dust drifting in the firelight in front of the fireplace. */
  Hearth.prototype.dust = function (out, light) {
    for (var n = 0; n < this.motes.length; n++) {
      var m = this.motes[n], t = this.t, k = (t + m.phase) % m.span / m.span;
      var x = round(FIRE_CX + m.x + sin(t * 0.5 + m.phase) * 6 + m.drift * k * 22), y = round(FIRE_CY + m.y - k * 16);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      var a = sin(k * 3.1416) * (0.55 + 0.45 * sin(t * 1.9 + m.phase * 3)) * light.at(x, y) * 0.5;
      if (a <= 0.03) continue;
      var c = out[y * W + x];
      out[y * W + x] = rgb(red(c) + 190 * a * LR | 0, green(c) + 170 * a * LG | 0, blue(c) + 150 * a * LB | 0);
    }
  };

  var NEAR = 3, STAR = 0xFFFFD27A | 0, STAR_HI = 0xFFFFFBE8 | 0;

  /**
   * The little lights on the tree and the garland, and the star: each brightens and dims in its own time, with a glow
   * round it; the star glints.
   */
  function Lights(pixels) {
    var at = this.at = [], n, x, y;
    // Bright, coloured points, brighter than what's around them
    LIGHTS.forEach(function (q) {
      for (y = q[1]; y < q[3]; y++) for (x = q[0]; x < q[2]; x++) {
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        var i = y * W + x, c = pixels[i], hi = max(red(c), green(c), blue(c)), lo = min(red(c), green(c), blue(c));
        var around = (luma(pixels[i - 1]) + luma(pixels[i + 1]) + luma(pixels[i - W]) + luma(pixels[i + W])) / 4 | 0;
        if (hi > 185 && hi - lo > 70 && luma(c) > around + 30) at.push(i);
      }
    });
    this.colour = at.map(function (i) { return pixels[i] | -16777216; });
    var rnd = new Random(11);
    this.speed = at.map(function () { return 0.7 + rnd.next() * 1.7; });
    this.phase = at.map(function () { return rnd.next() * 6.28; });
    this.shown = new Int32Array(at.length);
    // What each lights round it: how far off, how much of its light gets there
    this.offX = []; this.offY = []; this.gets = [];
    for (y = -NEAR; y <= NEAR; y++) for (x = -NEAR; x <= NEAR; x++) {
      n = pow(max(0, 1 - Math.hypot(x, y) / (NEAR + 0.7)), 2) * 0.36;
      if ((x === 0 && y === 0) || n < 0.003) continue;
      this.offX.push(x); this.offY.push(y); this.gets.push(n * 65536 | 0);
    }
  }

  Lights.prototype.draw = function (out, t) {
    for (var n = 0; n < this.at.length; n++) {
      var k = 0.86 + 0.46 * sin(t * this.speed[n] + this.phase[n]), c = mul(this.colour[n], k, k, k), here = this.at[n];
      out[here] = c;
      this.shown[n] = c;
      var q = k * 256 | 0, r = red(c), g = green(c), b = blue(c), hx = here % W, hy = here / W | 0;
      for (var m = 0; m < this.gets.length; m++) {
        var x = hx + this.offX[m], y = hy + this.offY[m];
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        var a = this.gets[m] * q >> 8, o = out[y * W + x];
        out[y * W + x] = rgb(red(o) + (r * a >> 16), green(o) + (g * a >> 16), blue(o) + (b * a >> 16));
      }
    }
  };

  Lights.prototype.shine = function (out, halo) {
    for (var n = 0; n < this.at.length; n++) {
      var i = this.at[n];
      if (out[i] === this.shown[n]) halo.add(i % W, i / W | 0, this.shown[n], 1.6);
    }
    halo.add(STAR_X, STAR_Y, STAR, 44);
  };

  /** The star's glint, every few seconds: its points lengthen, and it's bright right through, and back. */
  Lights.prototype.glint = function (out, t) {
    var u = t % 7.3, k = u < 1.4 ? sin(u / 1.4 * 3.1416) : 0, len = round(3 + 7 * k);
    for (var n = 1; n <= len; n++) {
      var a = (0.2 + 0.75 * k) * (1 - n / (len + 1));
      for (var d = 0; d < 4; d++) {
        var x = STAR_X + [1, -1, 0, 0][d] * n, y = STAR_Y + [0, 0, 1, -1][d] * n;
        if (x >= 0 && y >= 0 && x < W && y < H) out[y * W + x] = mix(out[y * W + x], STAR_HI, a);
      }
    }
    out[STAR_Y * W + STAR_X] = STAR_HI;
  };

  // ------------------------------------------------------------------------------------------- what stands about

  /** How far to look for a thing's edge, toward the fire and away; how bright it is there, how dark. */
  var LOOK = [1, 2.3, 4.6, 8], RIM = [1, 0.5, 0.24, 0.1], SHADE = [0.32, 0.3, 0.2, 0.1], WAYS = 128;

  /**
   * What stands in the room's light: the nutcracker on the mantel, the plate of cookies on the hearth. The side of
   * them that's to the fire catches it, a bright edge; the other side's in shade, with the moon's blue along it by the
   * window; and there's a little shadow under what's on the hearth.
   */
  function Figures(things) {
    this.things = things;
    this.drawn = new Int32Array(N);
    this.solid = new Uint8Array(N);
    var all = this.all = [];
    things.forEach(function (o) {
      for (var y = 0; y < o.pic.h; y++) for (var x = 0; x < o.pic.w; x++) {
        var c = o.pic.px[y * o.pic.w + x];
        if (c >>> 24 >= 128) all.push({ x: o.x + x, y: o.y + y, i: (o.y + y) * W + o.x + x, c: c });
      }
    });
    function way(dx, dy) { return round((Math.atan2(dy, dx) / (2 * PI) + 1) * WAYS) % WAYS / WAYS * 2 * PI; }
    function ahead(a) { return LOOK.map(function (far) { return round(sin(a) * far) * W + round(cos(a) * far); }); }
    all.forEach(function (p) {
      var dx = FIRE_CX - p.x, dy = FIRE.b - FIRE_H * 0.3 - p.y, vx = WIN_CX - p.x, vy = WIN_CY - p.y;
      p.fire = ahead(way(dx, dy));
      p.moon = ahead(way(vx, vy))[0];
      p.behind = (max(0, 1 - abs(dx) / (FIRE_W * 0.62)) * (p.y > FIRE.t ? 1 : 0.4) * 255 | 0) / 255;
      p.m = max(0, 1 - sqrt(vx * vx + vy * vy) / 120) * 127 | 0;
    });
  }

  Figures.prototype.draw = function (out, light) {
    for (var n = 0; n < this.all.length; n++) {
      var p = this.all[n];
      out[p.i] = this.drawn[p.i] = light.light(p.x, p.y, p.c);
    }
  };

  /** Once everything's in the picture: what's still seen of them, gone over once more. */
  Figures.prototype.relight = function (out, light) {
    var solid = this.solid, all = this.all, n, k, p, i;
    for (n = 0; n < all.length; n++) { i = all[n].i; solid[i] = out[i] === this.drawn[i] ? 1 : 0; }
    // On the hearth: a shadow, right under them
    for (n = 0; n < all.length; n++) {
      p = all[n];
      if (!solid[p.i] || solid[p.i + W] || p.y < GRATE - 2 || p.y > HEARTH + 4) continue;
      for (k = 1; k <= 3; k++) if (!solid[p.i + k * W]) {
        var u = out[p.i + k * W], d = 0.55 + 0.13 * k;
        out[p.i + k * W] = rgb(red(u) * d | 0, green(u) * d | 0, blue(u) * (0.12 + 0.88 * d) | 0);
      }
    }
    var fr = 205 * LR, fg = 128 * LG, fb = 74 * LB;
    for (n = 0; n < all.length; n++) {
      p = all[n]; i = p.i;
      if (!solid[i]) continue;
      var rim = 0, shade = 0, f = p.behind;
      for (k = 0; k < 4; k++) if (!solid[i + p.fire[k]]) { rim = RIM[k]; break; }
      for (k = 0; k < 4; k++) if (!solid[i - p.fire[k]]) { shade = SHADE[k]; break; }
      var moon = p.m > 0 && !solid[i + p.moon], c = out[i];
      rim *= (1 - f) * min(1.15, light.at(p.x, p.y) * 1.1 + 0.16 * light.fire);
      shade = shade * (1 - f) + 0.12 * f;
      var r = red(c) * (1 - shade + 0.35 * rim) + fr * rim;
      var g = green(c) * (1 - shade + 0.3 * rim) + fg * rim * 0.75;
      var b = blue(c) * (1 - 0.7 * shade + 0.2 * rim) + fb * rim * 0.4;
      if (moon) { r += p.m * (62 / 127); g += p.m * (112 / 127); b += p.m * (176 / 127); }
      out[i] = rgb(r | 0, g | 0, b | 0);
    }
  };

  // ------------------------------------------------------------------------------------------------- powder snow

  var TILE = 64, LUMPS = 5, SMOOTH = 6, FEW = 7, FULL = 0.98, MELT = 9;
  var POWDER = [0xFF5C80BC | 0, 0xFF82A6DA | 0, 0xFFAECBEE | 0, 0xFFD8E8FA | 0, 0xFFF8FCFF | 0];

  /**
   * Powder snow: round puffs, each with smaller ones all over it as a cauliflower has, that run into each other, drawn
   * as one billowing thing: lit from above, dark deep down between them, in a handful of tones. As a puff thins it's
   * eaten away from its edges, in wisps you can see through.
   */
  function Billows() {
    var x, y, i, j;
    this.deep = new Float32Array(N); this.faceX = new Float32Array(N); this.faceY = new Float32Array(N); this.body = new Float32Array(N);
    this.bw = W / 2 + 1;
    this.broad = new Float32Array(this.bw * (H / 2 + 1)); this.some = new Float32Array(this.bw * (H / 2 + 1));
    this.line = new Float32Array(W); this.lineSome = new Float32Array(W);
    this.x0 = W; this.y0 = H; this.x1 = -1; this.y1 = -1;
    this.puffs = [];

    // What eats a puff away: a tile of noise that repeats
    var noise = new Noise(77), holes = this.holes = new Float32Array(TILE * TILE);
    function some(a, b, k) { return noise.value(a * 0.11 + k, b * 0.11) * 0.85 + noise.value(a * 0.26 + k + 30, b * 0.26) * 0.15; }
    for (i = 0; i < holes.length; i++) {
      x = i % TILE; y = i / TILE | 0;
      var k = min(1, min(x, TILE - x) / 10) * min(1, min(y, TILE - y) / 10);
      holes[i] = some(x, y, 0) * k + some((x + 32) % TILE, (y + 32) % TILE, 60) * (1 - k) - 0.5;
    }
    // The small round billows all over a puff: how high, and which way they face
    var bump = this.bump = new Float32Array(TILE * TILE), bumpX = this.bumpX = new Float32Array(TILE * TILE), bumpY = this.bumpY = new Float32Array(TILE * TILE);
    var rnd = new Random(12), cell = TILE / LUMPS, at = [];
    for (i = 0; i < LUMPS * LUMPS; i++) {
      var ax = 0.5 + (rnd.next() - 0.5) * 0.7, ay = 0.5 + (rnd.next() - 0.5) * 0.7, z = rnd.next();
      at.push([ax, ay, 0.62 + z * z * 0.75]);
    }
    for (y = 0; y < TILE; y++) for (x = 0; x < TILE; x++) {
      var gx = Math.floor(x / cell), gy = Math.floor(y / cell), top = 0;
      for (j = gy - 1; j <= gy + 1; j++) for (i = gx - 1; i <= gx + 1; i++) {
        var a = at[(j + LUMPS) % LUMPS * LUMPS + (i + LUMPS) % LUMPS];
        var dx = (x - (i + a[0]) * cell) / (cell * a[2]), dy = (y - (j + a[1]) * cell) / (cell * a[2]), up = 1 - dx * dx - dy * dy;
        if (up <= top) continue;
        top = up;
        bump[y * TILE + x] = up; bumpX[y * TILE + x] = dx; bumpY[y * TILE + x] = dy;
      }
    }
  }

  Billows.prototype.begin = function () {
    this.puffs = [];
    for (var y = this.y0; y <= this.y1; y++) this.body.fill(0, y * W + this.x0, y * W + this.x1 + 1);
    this.x0 = W; this.y0 = H; this.x1 = -1; this.y1 = -1;
  };

  /** A puff round cx, cy, r across from there to its edge, z nearer to us than the others, `left` of it still there;
   * `turn` the billows on it; `squash` how high it is for its width. */
  Billows.prototype.puff = function (cx, cy, r, z, left, turn, squash) {
    if (left <= 0 || r < 0.6) return;
    squash = squash === undefined ? 1 : squash;
    var near = clamp((z + r * squash * 1.2 + 2.6) * 16 | 0, 0, 0xFFFF);
    this.puffs.push({ key: near * 4096 + this.puffs.length, cx: cx, cy: cy, r: r, z: z, gone: 1 - left, turn: turn, squash: squash });
  };

  Billows.prototype.lay = function (p) {
    var cx = p.cx, cy = p.cy, r = p.r, z = p.z, gone = p.gone, ry = r * p.squash;
    var ax = max(1, cx - r | 0), bx = min(W - 2, cx + r | 0), ay = max(1, cy - ry | 0), by = min(H - 2, cy + ry | 0);
    if (bx < ax || by < ay) return;
    var body = this.body, deep = this.deep, faceX = this.faceX, faceY = this.faceY, bump = this.bump, holes = this.holes;
    var tx = p.turn * 13 | 0, ty = p.turn * 7 | 0, ox = tx - (cx | 0), oy = ty - (cy | 0);
    var rough = min(1, r / 11), soft = 4.2 - 2.6 * gone, most = 1 - 0.55 * gone;
    var rise = ry * 0.56, hidden = z + rise + 2.6 * rough + MELT / 2 - 1.5;
    for (var y = ay; y <= by; y++) {
      var dy = (y - cy) / ry, row = (y + oy & TILE - 1) * TILE, holeRow = (y + ty & TILE - 1) * TILE;
      var half = r * sqrt(min(1, 1.17 - dy * dy));
      for (var x = max(ax, cx - half | 0), end = min(bx, (cx + half | 0) + 1); x <= end; x++) {
        var i = y * W + x, dx = (x - cx) / r, out = 1 - dx * dx - dy * dy;
        if (body[i] > FULL && deep[i] >= hidden + rise * (out + 0.17)) continue;
        var n = row + (x + ox & TILE - 1), q = out + (bump[n] - 0.6) * 0.42 * rough;
        if (q <= 0) continue;
        var b = gone <= 0 ? q : q - gone * 1.1 + holes[holeRow + (x + tx & TILE - 1)] * gone * 1.8;
        if (b <= 0) continue;
        var a = min(1, 0.12 + b * soft) * most;
        // (Where it's nearly gone it sinks back into what's behind it)
        var d = z + sqrt(q) * ry * 1.1 + bump[n] * 2.6 * rough - (1 - min(1, b * 2.2)) * gone * 16;
        var fx = dx * 0.95 + this.bumpX[n] * 0.5 * rough, fy = dy * 0.95 + this.bumpY[n] * 0.5 * rough;
        // Where it meets another they run into each other, over a few pixels: the nearer hides the other
        var k = body[i] <= 0 ? 1 : clamp(0.5 + (d - deep[i]) / MELT, 0, 1);
        if (k >= 1) { deep[i] = d; faceX[i] = fx; faceY[i] = fy; }
        else if (k > 0) { deep[i] += (d - deep[i]) * k; faceX[i] += (fx - faceX[i]) * k; faceY[i] += (fy - faceY[i]) * k; }
        body[i] += a * (1 - body[i]);
      }
    }
    if (ax < this.x0) this.x0 = ax;
    if (bx > this.x1) this.x1 = bx;
    if (ay < this.y0) this.y0 = ay;
    if (by > this.y1) this.y1 = by;
  };

  /** All the puffs since begin(), in `tones` (darkest first), each pixel through `light`; `glass`: only on the window's. */
  Billows.prototype.draw = function (out, tones, light, glass) {
    this.puffs.sort(function (a, b) { return b.key - a.key; });
    for (var n = 0; n < this.puffs.length; n++) this.lay(this.puffs[n]);
    this.puffs = [];
    if (this.x1 < 0) return;
    this.soften();
    for (var y = this.y0; y <= this.y1; y++) for (var x = this.x0; x <= this.x1; x++) {
      var i = y * W + x, b = this.body[i];
      if (b <= 0 || (glass && !glass.isGlass(x, y))) continue;
      var nx = this.faceX[i], ny = this.faceY[i], m = 1 / sqrt(nx * nx + ny * ny + 0.35);
      // From above, a little from the left; between the billows it's deep, and dark
      var stands = clamp((this.deep[i] - this.broad[(y >> 1) * this.bw + (x >> 1)]) * 0.045, -0.3, 0.12);
      var k = 0.45 + (-0.3 * nx - 0.8 * ny + 0.2) * m * 0.42 + stands + BAYER[(y & 3) * 4 + (x & 3)] * 0.04;
      var o = light(x, y, tones[clamp(k * tones.length | 0, 0, tones.length - 1)]);
      out[i] = b > 0.92 ? o : mix(out[i], o, (b * 6 + 0.5 | 0) / 6);
    }
  };

  /** How far toward us its surface is, smoothed: only over what's there, so that its edges don't sink. */
  Billows.prototype.soften = function () {
    var ax = this.x0 >> 1, bx = this.x1 >> 1, ay = this.y0 >> 1, by = this.y1 >> 1, bw = this.bw, gx, gy;
    for (gy = ay; gy <= by; gy++) for (gx = ax; gx <= bx; gx++) {
      var sum = 0, n = 0;
      for (var y = 2 * gy; y <= min(H - 1, 2 * gy + 1); y++) for (var x = 2 * gx; x <= min(W - 1, 2 * gx + 1); x++) {
        var i = y * W + x;
        if (this.body[i] > 0) { sum += this.deep[i]; n++; }
      }
      this.broad[gy * bw + gx] = sum; this.some[gy * bw + gx] = n;
    }
    for (gy = ay; gy <= by; gy++) this.run(gy * bw + ax, 1, bx - ax + 1);
    for (gx = ax; gx <= bx; gx++) this.run(ay * bw + gx, bw, by - ay + 1);
    for (gy = ay; gy <= by; gy++) for (i = gy * bw + ax; i <= gy * bw + bx; i++) this.broad[i] = this.some[i] > 0 ? this.broad[i] / this.some[i] : 0;
  };
  Billows.prototype.run = function (at, step, n) {
    var r = SMOOTH / 2, sum = 0, count = 0, line = this.line, lineSome = this.lineSome, i;
    for (i = 0; i < n; i++) {
      line[i] = this.broad[at + i * step]; lineSome[i] = this.some[at + i * step];
      if (i < r) { sum += line[i]; count += lineSome[i]; }
    }
    for (i = 0; i < n; i++) {
      if (i + r < n) { sum += line[i + r]; count += lineSome[i + r]; }
      if (i - r - 1 >= 0) { sum -= line[i - r - 1]; count -= lineSome[i - r - 1]; }
      this.broad[at + i * step] = sum; this.some[at + i * step] = count;
    }
  };

  // --------------------------------------------------------------------------------------------------- the scene

  /** The room's light with only the embers left, and how much of it comes and goes with the flames. */
  var EMBERS = 0.07, FLICKER = 0.2;
  var FOG = 4, FOG_W = W / FOG + 2, FOG_H = H / FOG + 2, FOG_LIT = 0xFFE4E8EE | 0, FOG_DARK = 0xFF8D96A6 | 0;

  /** The room's picture, alive: all of the above, in the order it's seen. */
  function Scene(art) {
    var room = new Picture(art.room), pixels = room.px, front = [], i;
    // The pixels in front of the fire (the logs: their alpha is 254 in the picture)
    for (i = 0; i < N; i++) { if (pixels[i] >>> 24 === 254) front.push(i); pixels[i] |= -16777216; }
    this.front = front;
    this.frontLit = new Int32Array(front.length);
    this.frame = new Int32Array(N);
    this.fire = new Fire(FIRE_W, FIRE_H, 7);
    this.lighting = new RoomLight(pixels, new Picture(art.light).px);
    this.window = new Window(pixels, new Picture(art.journey));
    this.hearth = new Hearth(pixels, front);
    this.lights = new Lights(pixels);
    this.halo = new Halo();
    var plate = new Picture(art.plate), nut = new Picture(art.nutcracker);
    this.figures = new Figures([
      { pic: plate, x: 198 - plate.w / 2 | 0, y: 147 - plate.h },
      { pic: nut, x: 214 - (nut.w >> 1), y: 43 - nut.h }
    ]);
    this.billows = null;
    this.noise = new Noise(23);
    this.candleGlow = CANDLES.map(function (c) { return new Glow(24, 22, 1, 0.62, 0.26, 1).at(c[0] + 0.5, c[1] - 2, 1); });
    this.thick = new Float32Array(FOG_W * FOG_H);
    this.rise = new Float32Array(FOG_W * FOG_H);
    this.t = 0;
  }

  Scene.prototype.step = function (dt) {
    this.t = fround(this.t + dt);
    this.fire.step(dt);
    this.window.step(dt);
    this.hearth.t = this.t;
  };

  Scene.prototype.compose = function (stage, gag) {
    var out = this.frame, fire = this.fire, light = this.lighting, halo = this.halo, front = this.front, lv = fire.level, n;
    // The room, in the fire's light: down to the embers', up to a roaring fire's, swinging with the flames
    light.set((lv < 1 ? EMBERS + (1 - EMBERS) * pow(lv, 0.8) : 1 + (lv - 1) * 0.5) * (1 + FLICKER * fire.flicker), fire.swayX, fire.swayY);
    light.draw(out);
    for (n = 0; n < this.candleGlow.length; n++) { this.candleGlow[n].strength = this.hearth.candlelight(n); light.glow(out, this.candleGlow[n]); }
    for (n = 0; n < stage.glows.length; n++) light.glow(out, stage.glows[n]);
    halo.clear();
    this.lights.draw(out, this.t);

    this.window.night(out);
    this.window.view(out, stage);
    if (stage.snow) this.window.snow(out);
    if (gag) gag.drawWindow(this, out);
    this.window.over(out, light.fire);

    // The fire, behind its logs
    if (stage.embers > 0) this.hearth.embers(out, fire, halo);
    for (n = 0; n < front.length; n++) this.frontLit[n] = out[front[n]];
    fire.draw(out, FIRE.l, FIRE.t);
    for (n = 0; n < front.length; n++) out[front[n]] = this.frontLit[n];
    this.hearth.candles(out, halo);
    this.hearth.steam(out);
    this.lights.glint(out, this.t);

    // What stands about, and whoever's there
    this.figures.draw(out, light);
    if (gag) gag.draw(this, out);
    this.figures.relight(out, light);

    this.hearth.dust(out, light);
    fire.shine(out, FIRE.l, FIRE.t, halo, 0.42);
    this.lights.shine(out, halo);
    halo.draw(out);
    if (stage.fog > 0) this.fog(out, stage);
  };

  /** Steam, or powder in the air: drifting up in wisps, lit from above; a 2 x 2 block at a time. */
  Scene.prototype.fog = function (out, stage) {
    var thick = this.thick, rise = this.rise, noise = this.noise, t = this.t, k;
    for (var j = 0; j < FOG_H; j++) for (var i = 0; i < FOG_W; i++) {
      // (Askew, each size of it its own way, and bent: noise as it comes is all squares)
      var x = i * FOG, y = j * FOG;
      var bend = (noise.value(x * 0.017 + y * 0.007 + 40, y * 0.022 - x * 0.008 + t * 0.12) - 0.5) * 1.7;
      var u = x * 0.024 + y * 0.014 + bend + t * 0.15, v = y * 0.040 - x * 0.012 - bend * 0.5 + t * 0.4, m = noise.value(u, v);
      thick[j * FOG_W + i] = m * 0.55 + noise.value(u * 1.9 - v, v * 1.9 + u) * 0.3 + noise.value(u * 3.3 + v * 2.4, v * 3.3 - u * 2.4) * 0.15;
      rise[j * FOG_W + i] = noise.value(u + 0.028, v + 0.08) - m;
    }
    function between(f, k, fx, fy) {
      var a = f[k] + (f[k + 1] - f[k]) * fx;
      return a + (f[k + FOG_W] + (f[k + FOG_W + 1] - f[k + FOG_W]) * fx - a) * fy;
    }
    for (var by = 0; by < H; by += 2) for (var bx = 0; bx < W; bx += 2) {
      var amount = stage.fog;
      if (stage.fogR > 0) {
        var dx = (bx - stage.fogX) / stage.fogR, dy = (by - stage.fogY) / stage.fogR;
        amount *= 1 - dx * dx - dy * dy;
        if (amount <= 0) continue;
      }
      var fx = bx % FOG / FOG, fy = by % FOG / FOG;
      k = (by / FOG | 0) * FOG_W + (bx / FOG | 0);
      var n = between(thick, k, fx, fy), a = min(0.97, amount * 1.3 - 0.15 + (n - 0.5) * 0.9);
      if (a <= 0) continue;
      var c = mix(FOG_DARK, FOG_LIT, clamp(0.6 + between(rise, k, fx, fy) * 5 + (n - 0.5) * 0.5, 0, 1)), at = by * W + bx;
      out[at] = mix(out[at], c, a); out[at + 1] = mix(out[at + 1], c, a);
      out[at + W] = mix(out[at + W], c, a); out[at + W + 1] = mix(out[at + W + 1], c, a);
    }
  };

  /** What billows, made when there's first any use for it. */
  Scene.prototype.puffs = function () { return this.billows || (this.billows = new Billows()); };

  // --------------------------------------------------------------------------------------------------- the stage

  /** What a gag does to the picture, besides what it draws. It sets it every step, from calm. */
  function Stage() {
    this.glows = [];
    this.rnd = new Random(17);
    this.spikes = 0;
    this.calm();
  }
  Stage.prototype.calm = function () {
    this.glows.length = 0;
    this.view = null; this.viewX = 0; this.viewY = 0;
    this.sky = null; this.skyX = 0; this.skyY = 0;
    this.snow = true; this.embers = 1;
    this.fog = 0; this.fogX = 0; this.fogY = 0; this.fogR = 0;
    this.shake = 0; this.shakeX = 0; this.shakeY = 0; this.tilt = 0;
    this.screen = 'room';
  };
  /** The camera shaken by up to `amount` room pixels, this step. */
  Stage.prototype.rumble = function (amount) {
    if (amount <= this.shake) return;
    this.shake = amount;
    this.shakeX = (this.rnd.next() * 2 - 1) * amount;
    this.shakeY = (this.rnd.next() * 2 - 1) * amount * 0.6;
  };
  /** So many more people watching: word gets round. */
  Stage.prototype.spike = function (n) { this.spikes += n; };
  Stage.prototype.takeSpikes = function () { var n = this.spikes; this.spikes = 0; return n; };

  // ----------------------------------------------------------------------------------- the badge, and no signal

  /** A 5-pixel-high font: digits, a few marks, and the letters of LIVE and NO SIGNAL. */
  var GLYPHS = {
    A: ['.#.', '#.#', '###', '#.#', '#.#'], E: ['###', '#..', '##.', '#..', '###'], G: ['.##', '#..', '#.#', '#.#', '.##'],
    I: ['###', '.#.', '.#.', '.#.', '###'], L: ['#..', '#..', '#..', '#..', '###'], N: ['##.', '#.#', '#.#', '#.#', '#.#'],
    O: ['.#.', '#.#', '#.#', '#.#', '.#.'], S: ['.##', '#..', '.#.', '..#', '##.'], V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
    0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'],
    3: ['###', '..#', '.##', '..#', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
    6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
    9: ['###', '#.#', '###', '..#', '###'], ':': ['...', '.#.', '...', '.#.', '...'], ',': ['...', '...', '...', '.#.', '#..'],
    eye: ['.....', '.###.', '##.##', '.###.', '.....'], dot: ['.##.', '####', '####', '.##.', '....']
  };
  function textWidth(s, size) { return (s.length * 4 - 1) * (size || 1); }
  function glyph(g, x, y, size, set) {
    for (var row = 0; row < g.length; row++) for (var col = 0; col < g[row].length; col++) {
      if (g[row].charAt(col) !== '#') continue;
      for (var dy = 0; dy < size; dy++) for (var dx = 0; dx < size; dx++) set(x + col * size + dx, y + row * size + dy);
    }
  }
  function print(s, x, y, size, set) {
    for (var i = 0; i < s.length; i++) if (GLYPHS[s.charAt(i)]) glyph(GLYPHS[s.charAt(i)], x + i * 4 * size, y, size, set);
  }

  var BADGE_W = 128, BADGE_H = 9;
  var TAB = [0xD8, 0x26, 0x2E, 255], INK = [0xF4, 0xF1, 0xEA, 255], DARK = [10, 10, 14, 0x96];

  /**
   * The stream's badge: a red LIVE, how long it's been live, and how many are watching, which jumps when something
   * happens and drifts back down over the next minutes. It has a picture of its own, the badge at its right edge: a
   * crooked camera doesn't move it. With nothing going on it fades to a hint of itself (strength).
   */
  function Badge() {
    this.w = BADGE_W; this.h = BADGE_H;
    this.data = new Uint8ClampedArray(BADGE_W * BADGE_H * 4);
    var rnd = this.rnd = new Random(5);
    this.live = 3 * 3600 + rnd.next() * 3600;             // it's been on since the afternoon
    this.usual = 1180 + rnd.next() * 200;
    this.extra = 0; this.shown = this.usual; this.drift = 0;
    this.strength = 1; this.still = 0;
    this.drawn = '';
  }
  Badge.prototype.step = function (dt) {
    this.live += dt;
    this.drift = clamp(this.drift + (this.rnd.next() - 0.5) * dt * 2, -1, 1);
    this.usual = max(900, this.usual + this.drift * dt * 3);
    this.extra *= exp(-dt / 90);
    var target = this.usual + this.extra;
    this.shown += (target - this.shown) * (1 - exp(-dt / (target > this.shown ? 1.5 : 4)));
    this.still += dt;
    var goal = this.still < 12 ? 1 : 0.4;
    this.strength += (goal - this.strength) * (1 - exp(-dt / (goal > this.strength ? 0.15 : 1.2)));
  };
  Badge.prototype.wake = function () { this.still = 0; };
  Badge.prototype.spike = function (n) { this.extra += n; };
  Badge.prototype.render = function () {
    var s = this.live | 0, two = function (n) { return (n < 10 ? '0' : '') + n; };
    var time = (s / 3600 | 0) + ':' + two((s / 60 | 0) % 60) + ':' + two(s % 60);
    var count = String(this.shown | 0).replace(/(\d)(?=(\d{3})+$)/g, '$1,');
    if (this.drawn === time + count) return;
    this.drawn = time + count;
    var data = this.data;
    var live = 10 + textWidth('LIVE'), rest = 18 + textWidth(time) + textWidth(count), left = BADGE_W - live - rest;
    function set(c) { return function (x, y) { data.set(c, (y * BADGE_W + left + x) * 4); }; }
    function box(x, w, c) {
      for (var yy = 0; yy < BADGE_H; yy++) for (var xx = x; xx < x + w; xx++) {
        if ((xx === x || xx === x + w - 1) && (yy === 0 || yy === BADGE_H - 1)) continue;
        set(c)(xx, yy);
      }
    }
    data.fill(0);
    var ink = set(INK), cx = live + 3;
    box(0, live, TAB);
    glyph(GLYPHS.dot, 2, 2, 1, ink);
    print('LIVE', 8, 2, 1, ink);
    box(live, rest, DARK);
    print(time, cx, 2, 1, ink);
    cx += textWidth(time) + 5;
    glyph(GLYPHS.eye, cx, 2, 1, ink);
    print(count, cx + 7, 2, 1, ink);
  };

  var BARS = [0xFFC0C0C0 | 0, 0xFFC0C000 | 0, 0xFF00C0C0 | 0, 0xFF00C000 | 0, 0xFFC000C0 | 0, 0xFFC00000 | 0, 0xFF0000C0 | 0];
  var BLACK = 0xFF0B0B0D | 0, WHITE = 0xFFEDEDED | 0, DARK_BLUE = 0xFF0B1E4A | 0;
  var UNDER = [0xFF0000C0 | 0, BLACK, 0xFFC000C0 | 0, BLACK, 0xFF00C0C0 | 0, BLACK, 0xFFC0C0C0 | 0];

  /** What the stream shows when the camera's gone. */
  function drawStatic(out) {
    for (var y = 0; y < H; y++) {
      var up = Math.random() < 0.04 ? 60 : 0;               // now and then a brighter band rolls through it
      for (var x = 0; x < W; x++) { var v = min(255, (Math.random() * 200 | 0) + up); out[y * W + x] = rgb(v, v, v); }
    }
  }

  /** Colour bars and NO SIGNAL. */
  function drawNoSignal(out) {
    var top = H * 2 / 3 | 0, mid = top + (H / 12 | 0), x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var bar = min(6, x * 7 / W | 0);
      out[y * W + x] = y < top ? BARS[bar] : y < mid ? UNDER[bar] : x < W / 4 ? DARK_BLUE : x * 2 < W ? WHITE : BLACK;
    }
    var text = 'NO SIGNAL', bw = textWidth(text, 2) + 12, bh = 22, bx = (W - bw) / 2 | 0, by = (top >> 1) - (bh >> 1);
    for (y = by; y < by + bh; y++) for (x = bx; x < bx + bw; x++) out[y * W + x] = BLACK;
    print(text, bx + 6, by + 6, 2, function (px, py) { out[py * W + px] = WHITE; });
  }

  // ------------------------------------------------------------------------------------------ things that happen

  /** Something that happens, `length` seconds of it. Each step it moves its things on and sets the stage; when the
   * frame's drawn it draws what it has in the window, and in the room. */
  function Gag(name, length) { this.name = name; this.length = length; this.t = 0; this.before = 0; }
  Gag.prototype.advance = function (dt, scene, stage) {
    this.before = this.t;
    this.t = fround(this.t + dt);
    this.step(dt, scene, stage);
  };
  Gag.prototype.drawWindow = function () {};
  Gag.prototype.draw = function () {};
  Gag.prototype.end = function (scene) { scene.fire.target = 1; };
  /** Whether so many seconds in was this step: to do a thing once. */
  Gag.prototype.at = function (s) { return this.before < s && this.t >= s; };

  var BEAM = 0xFFFFF6DC | 0, BEAM_FROM = 7;

  /**
   * The police outside: blue and red washing over the room from the window, then a searchlight sweeping it, its beam
   * white in the room's dust, a helicopter's hum in the camera. The lights change slowly and smoothly, under once a
   * second: nothing here flashes as a strobe does.
   */
  var Police = extend(function () {
    Gag.call(this, 'police', 72);
    this.blue = new Glow(210, 150, 0.25, 0.45, 1, 1);
    this.red = new Glow(210, 150, 1, 0.12, 0.16, 1);
    this.blueOut = new Glow(40, 52, 0.25, 0.45, 1, 0.7);    // on the glass itself: the lights outside, through it
    this.redOut = new Glow(40, 52, 1, 0.12, 0.16, 0.7);
    this.search = new Glow(21, 15, 1, 0.96, 0.82, 0.2);
    this.beam = 0;
    this.dust = new Noise(72);
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, wx = WIN_CX - 10, wy = WIN_CY + 15;
      // Blue and red by turns, in over 3 seconds, out over the last 8
      var on = smooth(1, 4, t) * (1 - smooth(62, 70, t)), p = sin(t * 2 * PI * 0.85);
      stage.glows.push(this.blue.at(wx, wy, on * 1.6 * max(0, p)), this.red.at(wx, wy, on * 0.8 * max(0, -p)),
        this.blueOut.at(WIN_CX, WIN_CY, on * 1.5 * max(0, p)), this.redOut.at(WIN_CX, WIN_CY, on * 0.9 * max(0, -p)));
      if (this.at(2)) stage.spike(2500);

      // The searchlight: in through the window, round the room, and away
      this.beam = 0;
      if (t > 10 && t < 68) {
        var s = t - 10;
        var x = FIRE_CX + W * 0.36 * sin(s * 0.33 + PI / 2) + smooth(58, 67, t) * 220, y = FIRE.t + 32 + 34 * sin(s * 0.51 + 1);
        // The helicopter: its blades' shadows through the beam (a little), its hum
        var heli = smooth(21, 23, t) * (1 - smooth(48, 52, t));
        this.beam = 0.95 * smooth(10, 12, t) * (1 - 0.18 * heli * max(0, sin(t * 2 * PI * 2.4)));
        stage.rumble(0.3 * heli);
        stage.glows.push(this.search.at(x, y, this.beam));
      }
      if (this.at(11)) stage.spike(5000);
      if (this.at(23)) stage.spike(9000);
    },
    draw: function (scene, out) {
      var beam = this.beam, t = this.t, s = this.search;
      if (beam <= 0.01) return;
      // From the window's upper panes, wider as it comes, to the light on the wall: what dust there is in it glows
      var ax = WIN_CX, ay = WINDOW.t + WIN_H * 0.4, dx = s.x - ax, dy = s.y - ay, long = max(1, dx * dx + dy * dy), len = sqrt(long);
      for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
        var along = ((x - ax) * dx + (y - ay) * dy) / long;
        if (along < 0 || along > 1.05) continue;
        var across = abs((x - ax) * dy - (y - ay) * dx) / len, half = BEAM_FROM + (s.ry * 1.12 - BEAM_FROM) * along;
        if (across >= half) continue;
        var q = across / half;
        var k = beam * (1 - q * q) * (0.5 - 0.26 * along) * (0.6 + 0.8 * this.dust.value(x * 0.06 + t * 0.5, y * 0.09 - t * 0.2));
        var e = (k * 24 + 0.5 | 0) / 24;                    // (in steps: it's painted, as the room is)
        if (e > 0) out[y * W + x] = mix(out[y * W + x], BEAM, e);
      }
      scene.halo.add(round(ax), round(ay), BEAM, 170 * beam);
      scene.halo.add(round(s.x), round(s.y), BEAM, 26 * beam);
    }
  });

  /** When the house jumps (to the motorway, the harbour, the sea, home); how long it shakes first; how long it's in the
   * air, how high it goes, how far sideways; how high it bounces. */
  var LAUNCHES = [5, 17.5, 30, 45], SHAKE = 1.8, HOP = 3.2, HIGH = 236, DRIFT = 50, BOUNCE = 6;

  /**
   * The house is moving, in jumps. It shakes, harder and harder, and leaps: the snowy forest drops away and the night
   * sky rushes down past the glass; it hangs at the top, then falls, and lands with a thump and a bounce. By a
   * motorway; a harbour; the open sea (the room rocking, a whale); and home, the forest again.
   */
  var Moving = extend(function (journey, sky) {
    Gag.call(this, 'moving', LAUNCHES[3] + HOP + 6.5);
    this.journey = journey; this.sky = sky;
    this.thump = 0;
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, place = 0, high = 0, along = 0, landed = -1, i, l;
      stage.view = this.journey;
      stage.sky = this.sky;
      stage.skyX = DRIFT / 2;
      for (i = 0; i < 4; i++) if (t >= LAUNCHES[i] + HOP) { place = i + 1; landed = t - LAUNCHES[i] - HOP; }
      for (i = 0; i < 4; i++) {
        l = LAUNCHES[i];
        if (t < l || t >= l + HOP) continue;
        var k = (t - l) / HOP;
        high = HIGH * 4 * k * (1 - k);
        place = k < 0.5 ? i : i + 1;
        along = (k < 0.5 ? k : k - 1) * DRIFT;
        stage.skyX = (k - 0.5) * DRIFT;
      }
      if (landed >= 0 && landed < 1.2) high += BOUNCE * exp(-landed * 5) * abs(sin(landed * 11));

      // At sea: the room rocking, the view bobbing the other way
      var seaAt = LAUNCHES[2] + HOP, leave = LAUNCHES[3] - SHAKE;
      var sea = smooth(seaAt, seaAt + 1.5, t) * (1 - smooth(leave - 1.5, leave, t));
      stage.tilt = sin((t - seaAt) * 0.8) * 1.4 * sea;
      high += sin((t - seaAt) * 0.8 + 0.6) * 3 * sea;

      // The sky's bottom just over the view's top
      var up = round(high), home = place === 0 || place === 4;
      stage.viewX = place * VIEW_W + along + (home ? HOME : 0);
      stage.viewY = -up;
      stage.skyY = this.sky.h + 2 - up;
      stage.snow = home && up < 12;

      // Shaking, harder and harder, before each jump; a jolt as it goes, a thump as it lands
      for (i = 0; i < 4; i++) {
        l = LAUNCHES[i];
        if (t >= l - SHAKE && t <= l) stage.rumble(0.25 + 0.85 * smooth(l - SHAKE, l, t));
        if (this.at(l)) { this.thump = 1.2; stage.spike(2500); }
        if (this.at(l + HOP)) { this.thump = 1.7; stage.spike(i === 2 ? 9000 : 3000); }
      }
      if (this.thump > 0.02) stage.rumble(this.thump);
      this.thump *= exp(-dt * 6);
    }
  });

  var WALK_SPEED = 11, LEGS = 3, OFF = -30;
  var CHARCOAL = 0xFF231612 | 0, EYE = 0xFFFFFBEF | 0, PUPIL = 0xFF1A0E0A | 0, STICK = 0xFFA87A48 | 0, MALLOW = 0xFFF6F0E2 | 0, TOASTED = 0xFFC9894A | 0;

  /**
   * The fire walks out: a little of it gathers on the logs, opens its eyes, looks both ways, hops out onto the hearth
   * and wanders off, its light going with it; the room goes cold and dark. Later it comes back with a marshmallow on a
   * stick, climbs back in, and the fire's lit again.
   */
  var Walkout = extend(function () {
    Gag.call(this, 'walkout', 64);
    this.body = new Fire(14, 20, 21);
    this.light = new Glow(96, 70, 1, 0.55, 0.2, 1);
    this.x = 0; this.feet = 0; this.face = -1; this.walked = 0;
    this.walking = this.legs = this.eyes = this.marshmallow = false;
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, start = FIRE_CX - 24, back = 38 + (start - OFF) / WALK_SPEED;
      this.body.step(dt);
      this.walking = false;
      if (t < 3) { this.x = FIRE_CX; this.feet = GRATE; }
      else if (t < 6) this.face = t < 4.2 || t > 5.4 ? -1 : 1;  // eyes open; it looks left, right, left
      else if (t < 7) this.hop(6, 7, FIRE_CX, GRATE, FIRE_CX - 10, HEARTH, 12);
      else if (t < 7.5) { /* a moment */ }
      else if (t < 8.5) this.hop(7.5, 8.5, FIRE_CX - 10, HEARTH, start, FLOOR, 8);
      else if (t < 38) this.walk(dt, -1, OFF);
      else if (t < back) { this.marshmallow = true; this.walk(dt, 1, start); }
      else if (t < back + 1) this.hop(back, back + 1, start, FLOOR, FIRE_CX - 10, HEARTH, 10);
      else if (t < back + 1.5) { /* a moment */ }
      else if (t < back + 2.5) this.hop(back + 1.5, back + 2.5, FIRE_CX - 10, HEARTH, FIRE_CX, GRATE, 12);
      this.legs = t > 5.6 && t < back + 2.5;
      this.eyes = t > 3 && t < back + 3.2 && t % 3.3 > 0.15;
      if (t > back + 2.5) this.marshmallow = false;

      // It gathers out of the fire, and goes back into it
      this.body.target = 0.95 * smooth(0, 3, t) * (1 - smooth(back + 3, back + 5, t));
      scene.fire.target = t < 3 ? 0.6 : t < back + 2.5 ? 0.05 : 1;
      // Its light goes with it, swaying as its flames do, further than it's big
      if (this.x > OFF - 20) stage.glows.push(this.light.at(this.x + this.body.swayX, this.feet - 12, (0.85 + 0.25 * this.body.flicker) * this.body.level));
      if (this.at(9)) stage.spike(4000);
      if (this.at(40)) stage.spike(3000);
    },
    /** From one place to another between two times, `high` pixels up in the middle. */
    hop: function (t0, t1, x0, y0, x1, y1, high) {
      var k = clamp((this.t - t0) / (t1 - t0), 0, 1);
      this.x = x0 + (x1 - x0) * k;
      this.feet = y0 + (y1 - y0) * k - high * 4 * k * (1 - k);
      this.face = x1 < x0 ? -1 : 1;
    },
    /** Along the floor, dir -1 left, 1 right; from off the picture's left edge if it's coming back. */
    walk: function (dt, dir, to) {
      if (dir > 0 && this.x < OFF) this.x = OFF;
      this.face = dir;
      if ((to - this.x) * dir <= 0) return;
      this.x += dir * WALK_SPEED * dt;
      this.walked += WALK_SPEED * dt;
      this.walking = true;
    },
    draw: function (scene, out) {
      var body = this.body, face = this.face, side, dx, dy, y;
      if (body.level < 0.02) return;
      var cx = round(this.x), feet = round(this.feet), step = (this.walked / 3 | 0) & 1;
      var bottom = feet - LEGS + (this.walking && step === 1 ? -1 : 0);      // the flames' bottom row
      body.draw(out, cx - body.w / 2, bottom - body.h + 1);
      body.shine(out, cx - body.w / 2, bottom - body.h + 1, scene.halo, 0.75);

      if (this.legs) for (side = 0; side <= 1; side++) {
        var lx = cx - 3 + side * 4, lifted = this.walking && side === step;
        for (y = bottom + 1; y <= feet - (lifted ? 1 : 0); y++) for (dx = 0; dx <= 1; dx++) put(out, lx + dx + (lifted ? face : 0), y, CHARCOAL);
      }
      var ey = bottom - 8;
      for (side = 0; side <= 1; side++) {
        var ex = cx - 4 + side * 4;
        if (this.eyes) {
          for (dy = 0; dy <= 1; dy++) for (dx = 0; dx <= 1; dx++) put(out, ex + dx, ey + dy, EYE);
          put(out, ex + (face > 0 ? 1 : 0), ey + 1, PUPIL);
        } else if (this.t > 3 && this.legs) for (dx = 0; dx <= 1; dx++) put(out, ex + dx, ey + 1, PUPIL);
      }
      if (this.marshmallow) {
        // A stick held up in front of it, a toasted marshmallow on the end
        var hx = cx + face * 5, hy = bottom - 4, mx = hx + face * 4 - 1, my = hy - 9;
        for (var i = 0; i <= 6; i++) put(out, hx + face * (i * 2 / 3 | 0), hy - i, STICK);
        for (dy = 0; dy <= 2; dy++) for (dx = 0; dx <= 2; dx++) {
          if (abs(dx - 1) + abs(dy - 1) === 2 && dy === 0) continue;
          put(out, mx + dx, my + dy, dy === 2 ? TOASTED : MALLOW);
        }
      }
    }
  });

  /** When the snow comes down the chimney; the heap, lump by lump: from the fire's middle, down from the hearth's top,
   * how big. */
  var BLAST = 3;
  var HEAP = [[0, 0, 33], [-24, 3, 25], [25, 3, 24], [-42, 5, 13], [44, 6, 12], [-9, 9, 27], [13, 10, 26], [-29, 11, 15], [33, 12, 13],
    [1, 17, 19], [-16, 19, 11], [20, 19, 10], [-2, 23, 9]];
  var HEAPED = [0xFF8296C4 | 0, 0xFFA6B9DE | 0, 0xFFC6D5EF | 0, 0xFFE3ECFA | 0, 0xFFFAFCFF | 0];

  /**
   * Avalanche: snow slides off the roof past the window, the house rumbles, and a ton of it comes down the chimney: a
   * blast of powder out of the fireplace, right over the camera, and the fire's out. As it clears there's a heap of
   * snow in the fireplace and a snowman standing in it, the room cold. In time it melts away, and the fire's lit again.
   */
  var Avalanche = extend(function (snowman) {
    Gag.call(this, 'avalanche', 90);
    this.snowman = snowman;
    var rnd = this.rnd = new Random(9);
    this.clumps = [];
    this.blast = [];
    for (var i = 0; i < 46; i++) {
      var a = -PI * (0.04 + 0.92 * rnd.next());              // up and out, and a few along the floor
      var far = 24 + rnd.next() * 112, r = 13 + rnd.next() * 19, at = rnd.next() * 0.3;
      this.blast.push({ way: i % 5 === 0 ? -a * 0.35 : a, far: far, r: r, at: at, span: 1.4 + rnd.next() * 1.6 });
    }
  }, {
    step: function (dt, scene, stage) {
      var t = this.t, rnd = this.rnd;
      // Snow off the roof, past the window: a lot, then the last of it
      if (t < 4.5 && rnd.next() < dt * (t < 3 ? 17 : 5)) {
        var x = WINDOW.l + rnd.next() * WIN_W, vy = 60 + rnd.next() * 50;
        this.clumps.push({ x: x, y: WINDOW.t - 8, vy: vy, r: 2.5 + rnd.next() * 5.5 });
      }
      this.clumps = this.clumps.filter(function (c) { c.y += c.vy * dt; return c.y <= WINDOW.b + 10; });

      // The rumble growing, then the thump
      stage.rumble(t < BLAST ? 0.2 + 0.35 * t / BLAST : 3.5 * exp(-(t - BLAST) * 1.6));
      if (this.at(0.5)) stage.spike(1500);
      if (this.at(BLAST)) { scene.fire.jump(0); stage.spike(12000); }
      scene.fire.target = t < BLAST || t > 80 ? 1 : 0;
      if (t >= BLAST && t <= 78) stage.embers = 0;

      // The powder in the air: it fills the room, and settles slowly. Then steam, round the fireplace, as the snow
      // melts on the stones still hot and the fire catches again
      if (t < 30) stage.fog = 0.86 * (t < 5 ? smooth(BLAST + 0.1, BLAST + 0.7, t) : 1 - smooth(5, 13, t));
      else {
        stage.fog = 0.6 * smooth(73, 76, t) * (1 - smooth(80, 86, t));
        stage.fogX = FIRE_CX; stage.fogY = FIRE_CY; stage.fogR = 60;
      }
    },
    drawWindow: function (scene, out) {
      if (!this.clumps.length) return;
      var b = scene.puffs();
      b.begin();
      this.clumps.forEach(function (c, n) {
        b.puff(c.x, c.y, c.r, n % 3 * 3, 1, c.x + c.vy);
        // Powder streaming off it
        b.puff(c.x + 1, c.y - c.r * 1.3, c.r * 0.66, 0, 0.8, c.x);
        b.puff(c.x, c.y - c.r * 2.2, c.r * 0.42, 0, 0.65, c.vy);
      });
      b.draw(out, POWDER, function (x, y, c) { return c; }, scene.window);
    },
    draw: function (scene, out) {
      var t = this.t, man = this.snowman, x, y;
      if (t < BLAST) return;
      var b = scene.puffs(), light = scene.lighting;
      // Snow in a room with its fire out: by the moon, and the tree's lights; warmer again as the fire catches
      function lit(px, py, c) { var k = light.at(px, py); return mul(c, 0.56 + 0.5 * k, 0.62 + 0.3 * k, 0.82 + 0.02 * k); }

      // The snowman, standing in it; sinking into it as it melts
      var sink = round(smooth(70, 79, t) * man.h), mx = FIRE_CX - (man.w >> 1), my = GRATE - man.h + sink;
      for (y = 0; y < man.h && my + y < GRATE; y++) for (x = 0; x < man.w; x++) {
        var c = man.px[y * man.w + x];
        if (c >>> 24 >= 128) out[(my + y) * W + mx + x] = lit(mx + x, my + y, c);
      }

      // The heap: on the firebox's floor, over the hearth and down onto the floor; lower and lower as it melts
      var left = 1 - smooth(72, 82, t);
      if (left > 0) {
        b.begin();
        HEAP.forEach(function (p, n) {
          b.puff(FIRE_CX + p[0] * (0.5 + 0.5 * left), HEARTH + p[1] + (1 - left) * p[2] * 0.4, p[2] * (0.4 + 0.6 * left), p[1] * 0.8 + 12,
            min(1, left * 4), n * 3.7, 0.12 + 0.4 * left);
        });
        b.draw(out, HEAPED, lit);
      }

      // The blast: out of the fireplace, bigger and bigger as it comes at the camera
      if (t < BLAST + 4) {
        b.begin();
        this.blast.forEach(function (p, n) {
          var u = t - BLAST - p.at;
          if (u < 0 || u > p.span) return;
          var k = 1 - exp(-u * 3.2);
          b.puff(FIRE_CX + cos(p.way) * p.far * 1.35 * k, GRATE - 14 + sin(p.way) * p.far * k, p.r * (0.22 + 1.05 * k), 30 * k + n % 7,
            min(1, (1 - u / p.span) * 1.9), n * 2.3 + u * 0.8);
        });
        b.draw(out, POWDER, function (px, py, q) { return mul(q, 0.86, 0.9, 0.96); });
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
   * The fireplace: `art` is { room, light, journey, sky, snowman, plate, nutcracker }. advance(seconds) moves it on in
   * steps of a twentieth of a second and says how many it took; render() draws `frame` (320 x 180, RGBA) and
   * `badge.data` (128 x 9); play() starts the next thing that happens, or the one named. Quiet lasts `pace.first`
   * seconds, then between `min` and `max`.
   */
  function Fireplace(art, pace, seed) {
    this.w = W; this.h = H;
    this.journey = new Picture(art.journey);
    this.sky = new Picture(art.sky);
    this.snowman = new Picture(art.snowman);
    this.scene = new Scene(art);
    this.stage = new Stage();
    this.badge = new Badge();
    this.frame = new Uint8ClampedArray(N * 4);
    this.whole = new Uint32Array(this.frame.buffer);
    this.pace = pace || { first: 20, min: 45, max: 120 };
    this.rnd = new Random(seed === undefined ? Date.now() & 0x7fffffff : seed);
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
      case 'moving': return new Moving(this.journey, this.sky);
      case 'walkout': return new Walkout();
      case 'avalanche': return new Avalanche(this.snowman);
      default: return new SignalLost();
    }
  };

  /** The next out of the bag; a new shuffle of them all when it's empty, not starting with the last one played. */
  Fireplace.prototype.next = function () {
    if (!this.bag.length) {
      this.bag = this.rnd.shuffle(NAMES.slice());
      if (this.bag[0] === this.last) this.bag.push(this.bag.shift());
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
        this.wait = this.pace.min + this.rnd.next() * (this.pace.max - this.pace.min);
      }
    } else {
      this.wait -= STEP;
      if (this.wait <= 0) this.play();
    }
    if (this.gag) this.badge.wake();
    this.badge.spike(stage.takeSpikes());
    this.badge.step(STEP);
  };

  Fireplace.prototype.advance = function (seconds) {
    this.pending += min(0.25, seconds);
    var steps = 0;
    while (this.pending >= STEP) { this.step(); this.pending -= STEP; steps++; }
    return steps;
  };

  Fireplace.prototype.render = function () {
    var stage = this.stage, from = this.scene.frame, to = this.whole;
    if (stage.screen === 'static') drawStatic(from);
    else if (stage.screen === 'nosignal') drawNoSignal(from);
    else this.scene.compose(stage, this.gag);
    for (var i = 0; i < N; i++) { var c = from[i]; to[i] = -16777216 | (c & 255) << 16 | c & 0xFF00 | c >> 16 & 255; }
    this.badge.render();
  };

  /** How much closer a picture that just covers a w x h screen must be, turned so many degrees, to still cover it. */
  Fireplace.cover = function (degrees, w, h) {
    if (!degrees) return 1;
    var a = abs(degrees) * PI / 180;
    return cos(a) + sin(a) * max(w / h, h / w);
  };

  Fireplace.NAMES = NAMES;
  Fireplace.STEP = STEP;

  if (typeof module !== 'undefined' && module.exports) module.exports = Fireplace;
  else root.CozyChaos = Fireplace;
})(typeof self !== 'undefined' ? self : this);
