/*
 * The picture at the top, alive: js/room.js's fireplace drawn over the still picture, twenty times a second, while
 * it's on the screen. A press (on it, or on the button under it) starts the next thing that happens. Without scripts,
 * or for anyone who has asked their device for less movement, the still picture stays.
 */
(function () {
  'use strict';

  var tv = document.querySelector('.tv');
  if (!tv || !window.CozyChaos || !window.requestAnimationFrame) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var screen = tv.querySelector('.screen');
  var room = tv.querySelector('canvas.room');
  var badge = tv.querySelector('canvas.badge');
  var button = document.querySelector('.btn.chaos');
  var W = 320, H = 180;

  /** A picture's pixels: { w, h, data }. */
  function load(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        var ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        resolve({ w: c.width, h: c.height, data: ctx.getImageData(0, 0, c.width, c.height).data });
      };
      img.onerror = reject;
      img.src = src;
    });
  }

  // The TV as wide as fits, in whole screen pixels to a pixel of the room where that's close: every pixel a square
  function fit() {
    var style = getComputedStyle(tv);
    var avail = tv.parentNode.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    var most = Math.min(avail, 1024);
    var unit = W / (window.devicePixelRatio || 1);
    var whole = Math.floor(most / unit) * unit;
    screen.style.width = (whole >= most * 0.8 ? whole : Math.min(most, 960)) + 'px';
  }

  var ART = ['room', 'light', 'journey', 'sky', 'snowman', 'plate', 'nutcracker'];
  Promise.all(ART.map(function (name) { return load('assets/' + name + '.png'); })).then(function (pictures) {
    var art = {};
    ART.forEach(function (name, i) { art[name] = pictures[i]; });
    var fire = new window.CozyChaos(art);
    var rctx = room.getContext('2d'), bctx = badge.getContext('2d');
    var frame = new ImageData(fire.frame, W, H);
    var mark = new ImageData(fire.badge.data, fire.badge.w, fire.badge.h);
    var last = 0, seen = true, shown = false, was = '';

    function draw(now) {
      window.requestAnimationFrame(draw);
      if (!seen || document.hidden) { last = 0; return; }
      var steps = fire.advance(last ? (now - last) / 1000 : 0.05);
      last = now;
      if (!steps && shown) return;
      fire.render();
      rctx.putImageData(frame, 0, 0);
      bctx.clearRect(0, 0, badge.width, badge.height);
      bctx.putImageData(mark, 0, 0);
      badge.style.opacity = fire.badge.strength.toFixed(2);   // it fades when nothing's going on

      // The camera: crooked, shaken, and closer by just enough that the screen's corners stay covered
      var s = fire.stage, t = '';
      if (s.tilt || s.shake) {
        var k = window.CozyChaos.cover(s.tilt, W, H) * (1 + 2 * s.shake / H);
        t = 'rotate(' + s.tilt.toFixed(3) + 'deg) scale(' + k.toFixed(4) + ') translate(' +
          (s.shakeX / W * 100).toFixed(3) + '%,' + (s.shakeY / H * 100).toFixed(3) + '%)';
      }
      if (t !== was) { room.style.transform = t; was = t; }

      // The fire's light on the wall behind the TV
      var f = fire.scene.fire;
      var glow = s.screen === 'room' ? 0.3 * Math.min(1.2, f.level) + 0.07 * f.flicker * Math.min(1, f.level) : 0.12;
      tv.style.setProperty('--glow', Math.max(0.04, glow).toFixed(3));

      if (!shown) {
        shown = true;
        room.hidden = false;
        badge.hidden = false;
        document.documentElement.classList.add('live');
        if (button) button.hidden = false;
      }
    }

    function chaos() { fire.play(); }
    screen.addEventListener('click', chaos);
    if (button) button.addEventListener('click', function () {
      chaos();
      if (screen.getBoundingClientRect().top < 0) screen.scrollIntoView({ block: 'start' });
    });

    if (window.IntersectionObserver) {
      new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; }).observe(screen);
    }
    fit();
    window.addEventListener('resize', fit);
    window.requestAnimationFrame(draw);
  }).catch(function () { /* the still picture stays */ });
})();
