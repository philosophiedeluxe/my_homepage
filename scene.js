(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const STRANDS = 68;
  const SAMPLES = 128;
  const MOBILE_STRANDS = 48;
  const MOBILE_SAMPLES = 96;
  const constantMobileStroke = new URLSearchParams(window.location.search).get('zero-lines') === 'constant';
  const MAX_LINK_SAMPLES = 240;
  const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
  const smoother = x => { const t = clamp(x); return t * t * t * (t * (t * 6 - 15) + 10); };
  function noiseHash(x, y, seed) {
    let value = Math.imul(x ^ seed, 0x45d9f3b);
    value = Math.imul(value ^ y, 0x45d9f3b);
    value ^= value >>> 16;
    return (value >>> 0) / 2147483647.5 - 1;
  }
  function coherentNoise(x, y, seed) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = smoother(x - x0), ty = smoother(y - y0);
    return lerp(
      lerp(noiseHash(x0, y0, seed), noiseHash(x0 + 1, y0, seed), tx),
      lerp(noiseHash(x0, y0 + 1, seed), noiseHash(x0 + 1, y0 + 1, seed), tx), ty
    );
  }
  const point = (x, y) => ({ x, y });
  const rgba = (color, alpha) => 'rgba(' + color.join(',') + ',' + clamp(alpha) + ')';
  const mixColor = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
  const palette = [
    [[52, 190, 255], [255, 72, 189], [255, 188, 69]],
    [[126, 104, 255], [42, 237, 218], [255, 117, 177]],
    [[44, 241, 213], [55, 157, 255], [255, 111, 191]],
    [[82, 161, 255], [220, 73, 239], [255, 172, 68]],
    [[48, 209, 255], [157, 111, 255], [255, 91, 183]],
    [[217, 89, 255], [255, 112, 163], [255, 199, 66]]
  ];

  // Rotate hue in HSV while keeping the original chroma and peak channel.
  function tintColor([r, g, b], hueShift, brightness) {
    const peak = Math.max(r, g, b);
    const chroma = peak - Math.min(r, g, b);
    if (!chroma) return [r, g, b];
    const hue = peak === r ? (g - b) / chroma
      : peak === g ? 2 + (b - r) / chroma
        : 4 + (r - g) / chroma;
    return [5, 3, 1].map(offset => {
      const sector = (offset + hue + hueShift / 60 + 6) % 6;
      const channel = peak - chroma * Math.max(0, Math.min(sector, 4 - sector, 1));
      return Math.round(clamp(channel + brightness, 0, 255));
    });
  }

  function createVisitProfile(seed) {
    const hueShift = noiseHash(0, 1, seed) * 3.5;
    const brightness = noiseHash(0, 2, seed) * 3;
    const familyHues = [0, 1, 2].map(i => hueShift + noiseHash(i, 3, seed) * 1.5);
    return {
      colors: palette.map(chapter => chapter.map((color, i) =>
        tintColor(color, familyHues[i], brightness + noiseHash(i, 4, seed)))),
      tempo: 1 + noiseHash(0, 5, seed) * .06,
      responseTime: 300 + noiseHash(0, 6, seed) * 60,
      chapterPhases: palette.map((_, i) => noiseHash(i, 7, seed) * .12),
      strandPhases: Array.from({ length: STRANDS }, (_, i) => noiseHash(i, 8, seed) * .2)
    };
  }

  const ink = [7, 13, 28];
  const white = [247, 252, 255];
  const skillNodes = [
    point(-.91, .26), point(-.64, -.64), point(-.22, -.30), point(.24, -.76),
    point(.79, -.38), point(.82, .43), point(.24, .73), point(-.58, .64), point(0, 0)
  ];
  const neighbors = [
    [1, 2, 7, 8], [0, 2, 3, 8], [0, 1, 3, 4, 8], [1, 2, 4, 8],
    [2, 3, 5, 8], [4, 6, 8], [5, 7, 8], [0, 6, 8], [0, 1, 2, 3, 4, 5, 6, 7]
  ];
  const synapses = [];
  neighbors.forEach((targets, source) => targets.forEach(target => {
    if (source < target) synapses.push([source, target]);
  }));
  const methodNodeIds = [0, 2, 4, 6, 1];
  const strandLinks = Array.from({ length: STRANDS }, (_, i) => synapses[(i * 7) % synapses.length]);
  // One connected route, including the turns around the text, for the bright
  // signal in the work chapter. Each edge ends at the next one's origin.
  const signalRoute = [[0, 2], [2, 4], [4, 8]].map(([from, to]) =>
    synapses.findIndex(([a, b]) => a === from && b === to));

  // Reuse a single measured polyline. A knot is a curve sample. Between two
  // knots the renderer can add extra vertices to skirt the text opening.
  function createTrace() {
    const capacity = Math.max(SAMPLES, MOBILE_SAMPLES, MAX_LINK_SAMPLES) * 24 * 5 + 1;
    const x = new Float32Array(capacity);
    const y = new Float32Array(capacity);
    const lengths = new Float64Array(capacity);
    const knots = new Float64Array(Math.max(SAMPLES, MOBILE_SAMPLES) + 1);
    let end = 0;
    let cornerX = 0, cornerY = 0, incomingX = 0, incomingY = 0, incomingLength = 0;
    let marked = -1;
    function start(px, py) {
      end = 0;
      x[0] = cornerX = px;
      y[0] = cornerY = py;
      incomingLength = 0;
      marked = -1;
    }
    function vertex(px, py) {
      const dx = px - x[end], dy = py - y[end];
      lengths[end + 1] = lengths[end] + Math.sqrt(dx * dx + dy * dy);
      x[++end] = px;
      y[end] = py;
    }
    function record() {
      if (marked >= 0) knots[marked] = lengths[end];
      marked = -1;
    }
    // Keep one pending corner. Round a sharp change of direction before
    // measuring length so luminous particles follow exactly the same bend.
    function append(px, py) {
      const dx = px - cornerX, dy = py - cornerY;
      const length = Math.sqrt(dx * dx + dy * dy);
      const trim = Math.min(20, .46 * incomingLength, .46 * length);
      const bend = trim > 1 ? trim * (1 - (incomingX * dx + incomingY * dy) / (incomingLength * length)) : 0;
      if (bend > .22) {
        const ax = -incomingX * trim / incomingLength, ay = -incomingY * trim / incomingLength;
        const bx = dx * trim / length, by = dy * trim / length;
        vertex(cornerX + ax, cornerY + ay);
        if (bend > 2) vertex(cornerX + (9 * ax + bx) / 16, cornerY + (9 * ay + by) / 16);
        vertex(cornerX + (ax + bx) / 4, cornerY + (ay + by) / 4);
        record();
        if (bend > 2) vertex(cornerX + (ax + 9 * bx) / 16, cornerY + (ay + 9 * by) / 16);
        vertex(cornerX + bx, cornerY + by);
      } else {
        if (incomingLength) vertex(cornerX, cornerY);
        record();
      }
      cornerX = px;
      cornerY = py;
      incomingX = dx;
      incomingY = dy;
      incomingLength = length;
    }
    function mark(sample) { marked = sample; }
    function locate(values, last, distance) {
      let low = 0;
      while (last - low > 1) {
        const mid = (low + last) >> 1;
        if (values[mid] <= distance) low = mid;
        else last = mid;
      }
      return low;
    }
    function at(distance, out) {
      const i = locate(lengths, end, distance);
      const t = clamp((distance - lengths[i]) / Math.max(.00001, lengths[i + 1] - lengths[i]));
      out.x = lerp(x[i], x[i + 1], t);
      out.y = lerp(y[i], y[i + 1], t);
      return out;
    }
    function sample(progress, out) {
      return at(progress * lengths[end], out);
    }
    function stroke(ctx) {
      vertex(cornerX, cornerY);
      record();
      // Coalesce nearly straight runs only when every intermediate vertex
      // is within a fraction of a CSS pixel. Keep turns and short loops.
      ctx.beginPath();
      ctx.moveTo(x[0], y[0]);
      let start = 0;
      for (let i = 2; i <= end; i++) {
        const dx = x[i] - x[start], dy = y[i] - y[start];
        const length2 = dx * dx + dy * dy;
        let keep = i - start > 8;
        for (let j = start + 1; !keep && j < i; j++) {
          const vx = x[j] - x[start], vy = y[j] - y[start];
          const along = vx * dx + vy * dy;
          const cross = vx * dy - vy * dx;
          keep = along < 0 || along > length2 || cross * cross > .04 * length2 || !length2;
        }
        if (keep) {
          start = i - 1;
          ctx.lineTo(x[start], y[start]);
        }
      }
      ctx.lineTo(x[end], y[end]);
      ctx.stroke();
    }
    function matchBend(px, py, distance) {
      // When a bend changes sides, prefer the nearby part of this strand.
      // Penalise distance along the curve to avoid jumping onto another loop.
      let best = Infinity, chosen = distance;
      for (let i = 1; i <= end; i++) {
        const dx = x[i] - x[i - 1], dy = y[i] - y[i - 1];
        const vx = px - x[i - 1], vy = py - y[i - 1];
        const t = clamp((vx * dx + vy * dy) / Math.max(.001, dx * dx + dy * dy));
        const at = lerp(lengths[i - 1], lengths[i], t);
        const cost = (vx - dx * t) ** 2 + (vy - dy * t) ** 2 + ((at - distance) * .075) ** 2;
        if (cost < best) {
          best = cost;
          chosen = at;
        }
      }
      return chosen;
    }
    function travel(particle, samples, step, allowance) {
      // Re-anchor on the same part of the deforming curve before advancing
      // in CSS pixels. A changing loop upstream cannot pull the point back.
      const pos = particle.u * samples;
      const k = Math.min(samples - 1, Math.floor(pos));
      const total = lengths[end];
      let distance = lerp(knots[k], knots[k + 1], pos - k) + step;
      if (total > 0 && step) {
        if (distance < 0 || distance >= total) distance = (distance % total + total) % total;
        else if (allowance < Infinity) {
          const px = particle.x, py = particle.y;
          at(distance, particle);
          const dx = particle.x - px, dy = particle.y - py;
          const movement = dx * dx + dy * dy;
          if (movement > allowance * allowance) {
            const ratio = allowance / Math.sqrt(movement);
            distance = matchBend(px + dx * ratio, py + dy * ratio, distance);
          }
        }
        const i = locate(knots, samples, distance);
        particle.u = (i + (distance - knots[i]) / Math.max(.00001, knots[i + 1] - knots[i])) / samples;
      }
      particle.distance = distance;
      return at(distance, particle);
    }
    // Trace backwards from the moving point, including every turn. Reversing
    // the current shrinks the wake to zero before it changes direction.
    const tail = {};
    function trail(ctx, head, extent, color, strength) {
      const d = clamp(head.distance - extent, 0, lengths[end]);
      if (Math.abs(d - head.distance) < 2) return;
      at(d, tail);
      const light = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
      light.addColorStop(0, rgba(color, 0));
      light.addColorStop(.64, rgba(color, strength * .64));
      light.addColorStop(1, rgba(white, strength));
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      const i = locate(lengths, end, d);
      if (extent > 0) {
        for (let j = i + 1; j < end && lengths[j] < head.distance; j++) ctx.lineTo(x[j], y[j]);
      } else {
        for (let j = i; j > 0 && lengths[j] > head.distance; j--) ctx.lineTo(x[j], y[j]);
      }
      ctx.lineTo(head.x, head.y);
      ctx.strokeStyle = light;
      ctx.lineWidth = 1.1 + strength * 1.65;
      ctx.stroke();
    }
    return { start, append, mark, sample, travel, trail, stroke };
  }

  // On desktop, one family stays attached to the open side of the main
  // bundle. The handoff is a shared bend of the existing field, not a second
  // set of paths which converges on a separate route.
  function createPassage() {
    const groups = 6, count = groups * 5;
    const steps = SAMPLES;
    const guideOrder = Math.floor(groups / 2) * 5 + 2;
    const guideStrand = Math.round(guideOrder * (STRANDS - 1) / (count - 1));
    const leaders = new Float32Array(groups), speed = new Float32Array(groups);
    const bend = new Float32Array(count), heads = new Float32Array(count);
    const rootX = new Float32Array(count), rootY = new Float32Array(count);
    const x = new Float32Array(steps + 1), y = new Float32Array(steps + 1);
    const point = {};
    const relaxed = new Float32Array(steps + 1);
    let previous = -1, direction = 1, clock, width, height, cursor, progress;
    let left, right, bottom, top, focusY, reach;
    function update(state, chapter, w, h, time, pointer, snap, obstacle, hubY, wash) {
      if (state.compact || state.reduced) {
        previous = -1;
        return;
      }
      width = w;
      height = h;
      reach = Math.min(h * .24, w * .126);
      clock = time * .001;
      cursor = pointer;
      const a = state.layout[chapter].content, b = state.layout[chapter + 1].content;
      const sideShift = Math.abs(
        (b.left + b.width * .5) - (a.left + a.width * .5)
      );
      if (sideShift < w * .065) {
        previous = -1;
        bend.fill(0);
        return;
      }
      direction = b.left > a.left ? 1 : -1;
      // Use actual text edges, including the scroll cue. These positions
      // vary continuously with the page, even while a heading is revealing.
      left = direction > 0 ? a.left + a.width : w - a.left;
      right = direction > 0 ? b.left : w - b.left - b.width;
      bottom = (state.layout[chapter].exit ?? a.top + a.height) - state.viewportTop;
      top = b.top - state.viewportTop;
      const pad = Math.min(85, w * .076);
      const cy = clamp(hubY, obstacle.y - obstacle.ry * .68, obstacle.y + obstacle.ry * .68);
      const center = (bottom + top) * .5 + state.viewportTop - state.fieldViewportTop;
      progress = 1 - center / h;
      const phase = state.scrollPhase - chapter;
      progress = lerp(0, lerp(clamp(progress), 1, smooth((phase - .935) / .065)), smooth(phase / .065));
      focusY = hubY;
      // Land each filament on a different point of the living rim. The
      // physical side stays the same when the chapter numbering changes.
      const departing = progress < .5;
      const sign = departing ? direction : -direction;
      if (Math.abs(progress - .5) > .12) {
        const i = guideOrder;
        const angle = i * 2.39996 + .46 * Math.sin(clock * .94 + i * .15);
        const dy = (.72 * Math.sin(angle) + .28 * Math.sin(clock * 1.07 + i)) * h * .148;
        point.x = obstacle.x + sign * obstacle.rx * .91;
        point.y = cy + dy;
        wash(point, i);
        const u = direction > 0 ? point.x : w - point.x;
        rootX[i] = departing ? clamp(u, left + pad, w * .97) : clamp(u, w * .03, right - pad);
        rootY[i] = point.y;
      }
      const dt = state.delta * .001;
      const target = progress * 1.24 - .12;
      for (let g = 0; g < groups; g++) {
        const frequency = 24 - g * 1.45;
        const next = g ? lerp(leaders[g - 1], target, .32) : target;
        if (snap || previous !== chapter) {
          leaders[g] = target;
          speed[g] = 0;
        } else {
          const error = leaders[g] - next;
          const impulse = speed[g] + frequency * error;
          const decay = Math.exp(-frequency * dt);
          leaders[g] = next + (error + impulse * dt) * decay;
          speed[g] = (speed[g] - frequency * impulse * dt) * decay;
        }
      }
      previous = chapter;
    }

    // Soft positive part, with a continuous first derivative at both ends.
    function positive(z, radius) {
      if (z < -radius) return 0;
      if (z > radius) return z;
      return (radius + z) ** 2 / (4 * radius);
    }

    function route(strand, order, phase, charge, flow, swarm) {
      const g = Math.floor(order / 5), lane = (order % 5) / 4 - .5;
      const lag = (g - 2.5) * .021 + lane * .016;
      const a = smooth(progress / (.31 + lag));
      const b = smooth((1 - progress) / (.31 - lag));
      const open = bend[order] = a * b;
      // Roll the end out of its home bundle before unspooling sideways.
      const origin = lerp(rootX[order], -width * .11, smooth((a - .28) / .72));
      const end = lerp(rootX[order], width * 1.11, smooth((b - .28) / .72));
      const pulse = clock * (1.36 + .13 * (g % 3)) + g * 1.91 + phase * .45;
      const guide = lerp(leaders[g], progress * 1.24 - .12, .58 - .06 * g);
      const lead = guide + .104 * Math.sin(pulse) + .054 * Math.cos(clock * 2.19 + g) +
        lane * .074 + phase * .055 - .065 * flow * Math.abs(lane);
      heads[order] = direction > 0 ? lead : 1 - lead;
      const spread = .91 + .23 * Math.min(1, Math.abs(speed[g])) + .23 * charge;
      const eddy = clock * 2.22 * (g % 2 ? 1 : -1) + g * 2.31 + lane * .38;
      const scale = Math.min(height * .136, width * .07);
      const room = Math.max(28, Math.min(112, (top - bottom) * .7));
      const radius = Math.min(width * .15, 265);
      const rise = .5 + .5 * Math.sin(pulse + lane);
      const curve = (.74 + rise * .29) * reach;
      const rollA = smooth(a / .32), rollB = smooth(b / .32);
      const diveA = 1 - smooth((a - .64) / .36), diveB = 1 - smooth((b - .64) / .36);
      const depth = 26 + rise * 32 + lane * 14;
      const bow = height * (.08 + rise * .105);
      for (let j = 0; j <= steps; j++) {
        const t = j / steps, local = t - lead;
        const near = 1 / (1 + local * local * 65);
        const roll = local * 9 + pulse * .83 + lane * .48;
        const orbit = local * 18 + eddy;
        const curl = .035 * Math.cos(orbit) * near * spread * 4 * t * (1 - t);
        const depart = t * (1 - smooth(t / .44));
        const arrive = (1 - t) * (1 - smooth((1 - t) / .44));
        const u = lerp(origin, end, t + curl * open - depart * (1 - a) * .85 + arrive * (1 - b) * .85);
        const along = u / width;
        const middle = Math.exp(-11 * (along - .5) ** 2);
        const wave = Math.sin(along * TAU * 1.09 - clock * 1.72 + flow);
        const broadTurn = 2 * smoother(clamp((along - .12) / .76)) - 1;
        const edgeFadedWave = wave * Math.sin(Math.PI * clamp(along));
        const axis = lerp((bottom + top) * .5, height * .5, .88 * middle) -
          curve * (broadTurn + .28 * edgeFadedWave);
        const flick = Math.sin(roll) * (.19 + near * .53) + Math.cos(roll * .54 - clock * .87 + phase) * .22;
        const offset = (flick + lane * (.54 - near * .39) + near * Math.sin(orbit) * .45) * scale * spread;
        const outward = a > b ? 1 - t : t;
        const home = lerp(rootY[order], focusY, smooth(outward / .63)) + scale * outward *
          ((order / (count - 1) - .5) * 1.38 + .47 * Math.sin(outward * 6 - clock * 1.07 + g + phase));
        const at = direction > 0 ? j : steps - j;
        point.x = direction > 0 ? u : width - u;
        point.y = lerp(home, axis + offset, open);
        if (cursor) {
          const dx = (point.x - cursor.x) / 178, dy = (point.y - cursor.y) / 164;
          point.y += cursor.strength * Math.max(0, 1 - dx * dx - dy * dy) ** 2 * (g % 2 ? 96 : -96);
        }
        swarm.deform(point, strand, at / steps);
        const z = direction > 0 ? point.x : width - point.x;
        const before = positive(z - left, 42);
        const after = positive(right - z, 42);
        const fan = Math.sin(along * 7 - clock * 1.6 + g * 1.22) * .16;
        const under = smooth((left - z) / (width * .47));
        const over = smooth((z - right) / (width * .47));
        const lower = bottom + depth + under * bow * (1 + fan) - before * before / radius;
        const upper = top - depth - over * bow * (1 - fan) + after * after / radius;
        // Spread pressure over the full bend. A pinned end dives out of
        // view before it moves to the other side of a paragraph.
        const curlA = (1 - smooth(t / .64)) * diveA;
        const curlB = (1 - smooth((1 - t) / .64)) * diveB;
        let py = point.y;
        py += positive(height * 1.05 - py, room) * curlA * rollA;
        py -= positive(py + height * .05, room) * curlB * rollB;
        py += positive(lower - py, room) * rollA;
        py -= positive(py - upper, room) * rollB;
        x[at] = point.x;
        y[at] = py;
      }
      // Smooth curvature along the fibre, leaving the two roots fixed.
      for (let pass = 0; pass < 2; pass++) {
        const src = pass ? relaxed : y, dst = pass ? y : relaxed;
        for (let i = 0; i <= steps; i++) {
          const d = Math.min(4, i, steps - i);
          dst[i] = (src[i - d] + src[i + d] + 2 * src[i]) * .25;
        }
      }
    }
    function at(screenX) {
      const ascending = x[steps] >= x[0];
      const target = clamp(screenX, Math.min(x[0], x[steps]), Math.max(x[0], x[steps]));
      let low = 0, high = steps;
      while (high - low > 1) {
        const mid = (low + high) >> 1;
        if ((x[mid] < target) === ascending) low = mid;
        else high = mid;
      }
      const span = x[high] - x[low];
      return lerp(y[low], y[high], Math.abs(span) > .01 ? clamp((target - x[low]) / span) : .5);
    }
    function extent(screenX) {
      const lo = Math.min(x[0], x[steps]), hi = Math.max(x[0], x[steps]);
      const shoulder = Math.min(width * .12, (hi - lo) * .28);
      return shoulder > 1
        ? smoother(clamp((screenX - lo) / shoulder)) * smoother(clamp((hi - screenX) / shoulder))
        : 0;
    }
    return { update, route, at, extent, count, guideOrder, guideStrand, bend, heads };
  }

  function createScene(canvas) {
    const context = canvas.getContext('2d', { alpha: true });
    if (!context || !window.createJourneySwarm || !window.createJourneyMembrane) return null;
    const brand = document.querySelector('canvas.brand-mark');
    const brandContext = brand?.getContext('2d');
    let width = 1;
    let height = 1;
    let hitNodes = [];
    let hitGroup = -1;
    let buildSourceNodes = [];
    const organismSeed = window.crypto?.getRandomValues
      ? window.crypto.getRandomValues(new Uint32Array(1))[0]
      : Math.floor(Math.random() * 0x100000000);
    const visit = createVisitProfile(organismSeed);
    const trace = createTrace();
    const passage = createPassage();
    const membrane = window.createJourneyMembrane();
    const particles = Array.from({ length: STRANDS }, (_, strand) =>
      Array.from({ length: 4 }, (_, pulse) => {
        const start = (strand * .037 + pulse * .39 + noiseHash(strand, pulse, organismSeed) * .012 + 1) % 1;
        return { start, u: start, speed: .85 + .15 * noiseHash(strand, pulse + 4, organismSeed), x: 0, y: 0 };
      }));
    const emphasis = new Float32Array(skillNodes.length);
    let scrollWake = 0;
    let swarm;
    let swarmCompact;
    let lastViewportTop = null;
    let pixelRatio = 1;
    let maxRatio = 0;
    let slowFrames = 0;
    let stableTime = 0;
    let recoveryDelay = 2400;
    let upgradeAge = 5000;

    function sizeBuffer(ratio) {
      pixelRatio = ratio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function tuneResolution(state) {
      if (state.paused || state.reduced || state.resetMotion) {
        stableTime = 0;
        return;
      }

      if (state.compact) upgradeAge = Math.min(5000, upgradeAge + state.delta);
      if (pixelRatio > 1) {
        slowFrames = Math.max(0, slowFrames + (state.delta > 24 ? 1 : -2));
      }
      if (pixelRatio > 1 && slowFrames >= 15) {
        slowFrames = 0;
        stableTime = 0;
        if (state.compact && upgradeAge < 4000) {
          // A quick relapse after a sharper buffer calls for a longer retry.
          recoveryDelay = Math.min(14400, recoveryDelay * 2);
          upgradeAge = 5000;
        }
        sizeBuffer(pixelRatio > 1.3 ? 1.25 : 1);
        return;
      }

      // Preserve the desktop policy. On mobile, gradually restore detail only
      // after a sustained run of fast frames, never beyond the viewport cap.
      if (!state.compact || maxRatio <= pixelRatio) return;
      stableTime = state.delta <= 20 ? stableTime + state.delta : 0;
      if (stableTime < recoveryDelay) return;
      stableTime = 0;
      slowFrames = 0;
      upgradeAge = 0;
      sizeBuffer(pixelRatio < 1.25 ? Math.min(1.25, maxRatio) : maxRatio);
    }

    function resize() {
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      const ratio = Math.min(window.devicePixelRatio || 1, 1.6, Math.sqrt(2100000 / (w * h)));
      if (width === w && height === h && maxRatio === ratio) return;
      maxRatio = ratio;
      width = w;
      height = h;
      slowFrames = 0;
      stableTime = 0;
      recoveryDelay = 2400;
      upgradeAge = 5000;
      membrane.reset();
      swarm?.reset();
      sizeBuffer(ratio);
      if (brandContext) {
        const brandRatio = Math.min(window.devicePixelRatio || 1, 3);
        brand.width = brand.height = Math.round(24 * brandRatio);
        brandContext.setTransform(brandRatio, 0, 0, brandRatio, 0, 0);
      }
    }

    function dot(p, radius, color, opacity = 1) {
      if (opacity < .015) return;
      context.beginPath();
      context.arc(p.x, p.y, radius, 0, TAU);
      context.fillStyle = rgba(color, opacity);
      context.fill();
      if (radius > 3.2) {
        context.lineWidth = .9;
        context.strokeStyle = rgba(ink, opacity * .92);
        context.stroke();
      }
    }

    function cubic(a, b, c, d, t, out = {}) {
      const s = 1 - t;
      out.x = s*s*s*a.x + 3*s*s*t*b.x + 3*s*t*t*c.x + t*t*t*d.x;
      out.y = s*s*s*a.y + 3*s*s*t*b.y + 3*s*t*t*c.y + t*t*t*d.y;
      return out;
    }

    function draw(state) {
      tuneResolution(state);
      const { phase, scrollPhase, pointer, signalProgress, skill, method, hover, hoverBuildIndex, buildTargets, apertures, layout, viewportTop, fieldViewportTop = viewportTop, compact, accent, reduced } = state;
      const time = reduced ? 0 : state.time * visit.tempo;
      const scrollEnergy = reduced ? 0 : clamp(state.scrollEnergy || 0);
      const scrollFlow = reduced ? 0 : Math.max(-1, Math.min(1, state.scrollFlow || 0));
      if (state.resetMotion || state.paused || reduced) scrollWake = 0;
      else {
        scrollWake = lerp(scrollWake, scrollFlow, 1 - Math.exp(-state.delta / visit.responseTime));
        if (!scrollFlow && Math.abs(scrollWake) < .002) scrollWake = 0;
      }
      const signalFlow = lerp(scrollFlow, scrollWake, .32);
      const strain = Math.abs(scrollFlow - scrollWake);
      const advanceTime = state.paused || reduced || state.resetMotion ? 0 : state.delta * visit.tempo * .001;
      const chapter = Math.min(4, Math.floor(phase));
      const blend = smooth(phase - chapter);
      const rhythmShift = reduced ? 0 : lerp(visit.chapterPhases[chapter], visit.chapterPhases[chapter + 1], blend);
      const rhythm = time * .00112 + rhythmShift + Math.sin(time * .00068) * .38;
      const mobileOpening = compact ? smoother(clamp(phase / .22)) : 0;
      // The contour follows the same viewport as the text. The palette and
      // organic motion can still follow the damped phase.
      const morphPhase = reduced && !compact ? phase : scrollPhase;
      const morphChapter = Math.min(4, Math.floor(morphPhase));
      const morphBlend = smooth(morphPhase - morphChapter);
      const sectionA = layout[morphChapter];
      const sectionB = layout[morphChapter + 1] || sectionA;
      const anchorA = sectionA?.junction || { x: width * .5, y: viewportTop + height * .5 };
      const anchorB = sectionB?.junction || anchorA;
      const breath = reduced ? 0 : Math.sin(time * .00034);
      const current = reduced ? 0 : time * .00022;
      const activityNoise = coherentNoise(13.7, current * .16, organismSeed + 29);
      const activity = reduced ? 0 : clamp(.82 + activityNoise * .18 + scrollEnergy * (compact ? .2 : .08), .58, 1);
      const focusDriftX = reduced ? 0 : coherentNoise(current * .24, 8.3, organismSeed + 41) * Math.min(width, height) * .005;
      const focusDriftY = reduced ? 0 : coherentNoise(17.6, current * .21, organismSeed + 53) * Math.min(width, height) * .004;

      // The moving focus follows the real section anchors, so the network flows with the page content.
      const focusX = clamp(lerp(anchorA.x, anchorB.x, morphBlend) + focusDriftX,
        width * .07, width * .93);
      const anchorY = lerp(anchorA.y, anchorB.y, morphBlend) - fieldViewportTop;
      const flowCenterY = height * (.5 + Math.sin(phase * .72) * .045 + breath * .025);
      const focusY = clamp(lerp(anchorY, flowCenterY, .62) + focusDriftY,
        height * .14, height * .86);
      const boxA = layout[morphChapter]?.content || { left: width * .2, top: viewportTop + height * .2, width: width * .6, height: height * .6 };
      const boxB = layout[morphChapter + 1]?.content || boxA;
      const horizontalShift = Math.abs(
        (boxB.left + boxB.width * .5) - (boxA.left + boxA.width * .5)
      );
      const travelX = boxB.left + boxB.width * .5 - boxA.left - boxA.width * .5;
      const opposedBlocks = compact || reduced ? 0 : smoother(clamp(
        (horizontalShift - width * .065) / (width * .15)
      ));
      const transitionWindow = compact || reduced ? 0 :
        smoother(clamp((morphBlend - .12) / .22)) *
        smoother(clamp((.88 - morphBlend) / .22));
      const crossSideTransition = opposedBlocks * transitionWindow;
      const interpolatedContent = {
        left: lerp(boxA.left, boxB.left, morphBlend),
        top: lerp(boxA.top, boxB.top, morphBlend) - fieldViewportTop,
        width: lerp(boxA.width, boxB.width, morphBlend),
        height: lerp(boxA.height, boxB.height, morphBlend)
      };
      // Follow the same single scroll phase on every viewport. Unioning adjacent
      // mobile sections made the text clearance span almost the full canvas.
      const content = interpolatedContent;
      const paddingX = compact ? clamp(width * .018, 10, 18) : clamp(width * .035, 28, 56);
      const paddingY = compact ? clamp(height * .035, 18, 30) : clamp(height * .045, 28, 48);
      const obstacle = {
        x: content.left + content.width * .5,
        y: content.top + content.height * .5,
        rx: Math.max(width * .14, content.width * .5 + paddingX),
        ry: Math.max(height * .12, content.height * .5 + paddingY)
      };
      const snap = state.resetMotion || state.paused || reduced || swarmCompact !== compact ||
        Math.abs(viewportTop - lastViewportTop) > height * .46;
      const cursor = state.pointerTracking && state.pointerPresence > .01 ? {
        x: (pointer.x + 1) * width * .5,
        y: (pointer.y + 1) * height * .5,
        strength: clamp(state.pointerPresence)
      } : null;
      membrane.update(state, apertures);
      function wash(p, seed = 0, tangentX = 1, tangentY = 0) {
        p.pressure = 0;
        return membrane.repel(p, seed, tangentX, tangentY);
      }
      const pen = { x: 0, y: 0 };
      function moveTo(x, y) {
        pen.x = x;
        pen.y = y;
        trace.start(x, y);
      }
      function lineTo(x, y, seed = 0) {
        const dx = x - pen.x, dy = y - pen.y;
        if (dx * dx + dy * dy > 18 * 18) {
          for (const p of membrane.bridge(pen.x, pen.y, x, y, seed)) trace.append(p.x, p.y);
        }
        trace.append(x, y);
        pen.x = x;
        pen.y = y;
      }
      function washedLink(a, b, color, opacity, bend = 0, lineWidth = 1, seed = 0, packet = null) {
        if (opacity < .01) return;
        const dx = b.x - a.x, dy = b.y - a.y;
        const samples = Math.max(28, Math.min(MAX_LINK_SAMPLES, Math.ceil(Math.hypot(dx, dy) / 12)));
        const c1 = point(a.x + dx * .34 - bend, a.y + dy * .15);
        const c2 = point(b.x - dx * .29 - bend, b.y - dy * .15);
        const gradient = context.createLinearGradient(a.x, a.y, b.x, b.y);
        gradient.addColorStop(0, rgba(color, opacity * .32));
        gradient.addColorStop(.52, rgba(color, opacity));
        gradient.addColorStop(1, rgba(white, opacity * .9));
        const pathPoint = {};
        function sampleLink(t) {
          const u = 1 - t;
          const tangentX = 3 * u * u * (c1.x - a.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (b.x - c2.x);
          const tangentY = 3 * u * u * (c1.y - a.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (b.y - c2.y);
          return wash(cubic(a, c1, c2, b, t, pathPoint), seed, tangentX, tangentY);
        }
        for (let i = 0; i <= samples; i++) {
          const p = i === 0 ? a : i === samples && packet ? b : sampleLink(i / samples);
          if (i === 0) moveTo(p.x, p.y);
          else lineTo(p.x, p.y, seed);
        }
        context.lineWidth = lineWidth;
        context.strokeStyle = gradient;
        trace.stroke(context);
        if (packet?.direction) {
          const t = packet.direction > 0 ? packet.progress : 1 - packet.progress;
          const glow = Math.sin(Math.PI * packet.progress) ** .55 * packet.strength;
          const size = compact ? 2.05 : 2.7;
          dot(trace.sample(clamp(t - .045 * packet.direction), pathPoint), size * .72, color, glow * .8);
          const head = trace.sample(t, pathPoint);
          dot(head, size * 1.9, color, glow * .32);
          dot(head, size, white, glow);
        }
      }
      const growth = compact
        ? Math.max(smoother(clamp((phase + .14) / 2.9)), mobileOpening * .62)
        : smoother(clamp((phase + .14) / 2.9));
      const desktopNodeSpreadX = lerp(.37, .25, crossSideTransition);
      const desktopNodeSpreadY = lerp(.31, .21, crossSideTransition);
      const spreadX = width * (.075 + growth * (compact ? .37 : desktopNodeSpreadX));
      const spreadY = height * (.065 + growth * (compact ? .31 : desktopNodeSpreadY));
      const waveAmount = 10 + growth * Math.min(width, height) * (compact ? .1 : .075) +
        (compact ? scrollEnergy * 14 : 0);
      const exitMargin = height * .055;
      const desiredExitCenter = lerp(focusY, height * .5, growth * .64);
      const availableExitSpread = 2 * Math.min(
        desiredExitCenter - exitMargin,
        height - exitMargin - desiredExitCenter
      );
      // Keep the outlet as one broad current. Letting it expand almost the
      // full viewport height turns the fibres into long radial spokes.
      // Give the first viewport a visible field beyond the text opening.
      // The wider outlet adds fibres around the hero without widening its
      // readability aperture or turning the current into radial spokes.
      const outputSpread = Math.min(height * (.32 + growth * .22), availableExitSpread);
      const exitCenter = clamp(
        desiredExitCenter,
        exitMargin + outputSpread * .5,
        height - exitMargin - outputSpread * .5
      );
      const colors = visit.colors[chapter].map((color, i) => mixColor(color, visit.colors[chapter + 1][i], blend));
      const streamColors = [mixColor(colors[0], accent, .22), mixColor(colors[1], white, .06), mixColor(colors[2], accent, .12)];
      const strands = compact ? MOBILE_STRANDS : STRANDS;
      const hoverNode = hover?.group === 4 ? hover.index : hover?.group === 3 ? methodNodeIds[hover.index] : -1;
      const nodes = skillNodes.map((n, index) => {
        const nodeNoiseX = coherentNoise(index * 1.37 + 4.2, current * .34, organismSeed + index * 17);
        const nodeNoiseY = coherentNoise(index * 1.19 + 8.6, current * .29, organismSeed + index * 31);
        const drift = reduced ? 0 : (Math.sin(current * 1.45 + index * .83) * .86 + nodeNoiseX * activity * .14) * waveAmount;
        const driftY = reduced ? 0 : (Math.cos(current * 1.12 + index * 1.07) * .86 + nodeNoiseY * activity * .14) * waveAmount * .72;
        return wash(point(focusX + n.x * spreadX + drift, exitCenter + n.y * spreadY + driftY), index + .2, 0, 1, index);
      });
      const core = wash(point(focusX, focusY), 8.8, 0, 1, nodes.length);
      const braid = compact ? 1 - mobileOpening : 1 - growth;
      if (!swarm || swarmCompact !== compact) {
        swarm = window.createJourneySwarm(strandLinks.slice(0, strands), synapses, nodes.length, compact, organismSeed);
        swarmCompact = compact;
      } else if (state.resetMotion || reduced || Math.abs(viewportTop - lastViewportTop) > height * .46) {
        swarm.reset();
      }
      lastViewportTop = viewportTop;
      if (!reduced && !state.paused) {
        const trigger = state.nodeStimulus;
        let stimulus = trigger?.group === 4 ? trigger.index : trigger?.group === 3 ? methodNodeIds[trigger.index] : -1;
        if (stimulus < 0 && state.arrival && !snap) {
          let closest = Infinity;
          for (let i = 0; i < nodes.length; i++) {
            const { x, y } = nodes[i];
            const hidden = x < 0 || x > width || y < 0 || y > height;
            const d = (x - state.arrival.x) ** 2 + (y - state.arrival.y) ** 2 +
              (hidden ? width * width + height * height : 0);
            if (d < closest) {
              stimulus = i;
              closest = d;
            }
          }
        }
        swarm.advance(nodes, { cursor, width, height, flow: scrollFlow, hover: hoverNode, stimulus, delta: state.delta });
      }
      const mobileExitSpread = Math.min(width * .9, width * (.12 + growth * .78));
      const routes = Array.from({ length: strands }, (_, index) => {
        const lane = index / (strands - 1) - .5;
        const bundle = Math.floor(index / (strands / 3)) - 1;
        const within = (index % (strands / 3)) / (strands / 3 - 1) - .5;
        const edge = strandLinks[index];
        const startNode = nodes[edge[0]], endNode = nodes[edge[1]];
        const start = compact
          ? point(width * .5 + bundle * width * .075 + within * width * .018, height * 1.14)
          : point(-width * .14, lerp(
            exitCenter + bundle * height * (.11 + growth * .025) + within * height * .018,
            exitCenter + lane * height * (.18 + growth * .035),
            crossSideTransition
          ));
        const coreDrift = reduced ? 0 :
          Math.sin(current * 1.12 + lane * 2.8 + visit.strandPhases[index]) * Math.min(height * .012, 10);
        const laneCore = point(
          focusX + lane * Math.min(width * .025, 38),
          focusY + lane * Math.min(height * (.16 + growth * .035), 170) + coreDrift
        );
        const lineCore = compact ? core : crossSideTransition > .001
          ? wash(point(lerp(core.x, laneCore.x, crossSideTransition),
            lerp(core.y, laneCore.y, crossSideTransition)), index + 8.8)
          : core;
        const exit = compact
          ? point(width * .5 + lane * mobileExitSpread, -height * .14)
          : point(width * 1.14, exitCenter + lane * outputSpread);
        if (compact) return [start, lineCore, startNode, endNode, exit];
        // Keep the main fibres on the shared current. Their linked nodes
        // tug the route locally; the synapse layer draws the full connection.
        const nodeTether = lerp(1, .1, crossSideTransition);
        const nearStart = point(lerp(lineCore.x, startNode.x, nodeTether),
          lerp(lineCore.y, startNode.y, nodeTether));
        const nearEnd = point(lerp(lineCore.x, endNode.x, nodeTether),
          lerp(lineCore.y, endNode.y, nodeTether));
        return [start, lineCore, nearStart, nearEnd, exit];
      });
      const strandPhases = routes.map((_, index) =>
        index * .17 + Math.sin(index * 2.399) * .11 + (reduced ? 0 : visit.strandPhases[index] + rhythmShift));
      const wavePhases = routes.map((_, index) => index * .14 + visit.strandPhases[index] + rhythmShift);
      const shoal = routes.map((_, i) => Math.floor(i / 6) * 2.4 + (i % 6) * .082 + visit.strandPhases[i] * .38);
      const flowPoint = (index, progress, out = {}) => {
        const route = routes[index];
        const side = index % 2 ? 1 : -1;
        // The inlet responds first. The rest of the strand blends toward the
        // slower response so quick reversals travel through the existing wave.
        const localFlow = lerp(scrollFlow, scrollWake, progress * .55);
        const strandPhase = strandPhases[index];
        const wave = reduced ? 0 : Math.sin(current * 2.1 + wavePhases[index] + progress * TAU * 1.45 + localFlow * (compact ? .72 : .24));
        const scaled = progress * (route.length - 1);
        const segment = Math.min(route.length - 2, Math.floor(scaled));
        const t = scaled - segment;
        const previous = route[Math.max(0, segment - 1)];
        const a = route[segment], b = route[segment + 1];
        const next = route[Math.min(route.length - 1, segment + 2)];
        const t2 = t * t, t3 = t2 * t;
        // Catmull-Rom keeps velocity through the hub and synapses instead of stopping at each stage.
        out.x = .5 * ((2 * a.x) + (-previous.x + b.x) * t +
          (2 * previous.x - 5 * a.x + 4 * b.x - next.x) * t2 +
          (-previous.x + 3 * a.x - 3 * b.x + next.x) * t3);
        out.y = .5 * ((2 * a.y) + (-previous.y + b.y) * t +
          (2 * previous.y - 5 * a.y + 4 * b.y - next.y) * t2 +
          (-previous.y + 3 * a.y - 3 * b.y + next.y) * t3);
        const tangentX = .5 * ((-previous.x + b.x) +
          2 * (2 * previous.x - 5 * a.x + 4 * b.x - next.x) * t +
          3 * (-previous.x + 3 * a.x - 3 * b.x + next.x) * t2);
        const tangentY = .5 * ((-previous.y + b.y) +
          2 * (2 * previous.y - 5 * a.y + 4 * b.y - next.y) * t +
          3 * (-previous.y + 3 * a.y - 3 * b.y + next.y) * t2);
        const inlet = 1 - smooth(progress / .25);
        const braidStrength = compact ? 1 - mobileOpening : braid;
        const weaveFrequency = compact ? TAU * 3.2 : TAU * 5.2;
        const weaveShape = compact ? Math.sin(Math.PI * progress) : Math.sin(Math.PI * clamp(progress / .25));
        const weaveWidth = compact
          ? width * (.045 + growth * .012)
          : height * (.065 + growth * .007);
        const waveEnvelope = Math.sin(Math.PI * progress);
        const braidShift = side * braidStrength * Math.sin(progress * weaveFrequency + strandPhase + current * .4 + localFlow * (compact ? .62 : .2)) * weaveWidth * weaveShape;
        const currentWave = wave * waveEnvelope * waveAmount * 1.35 *
          (.84 + activity * .16 + scrollEnergy * (compact ? .28 : .08));
        if (compact) out.x += braidShift;
        else out.y += braidShift * inlet;
        out.y += currentWave;
        out.x += (reduced ? 0 : Math.cos(current * 1.7 + index * .18 + progress * TAU) *
          waveEnvelope * waveAmount * .34);
        if (!reduced) {
          const organic = coherentNoise(progress * 3.8 + index * .137, current * .32 + index * .083, organismSeed + index * 97);
          const tangentLength = Math.sqrt(tangentX * tangentX + tangentY * tangentY) || 1;
          const contour = organic * waveEnvelope * waveAmount *
            (.12 + scrollEnergy * (compact ? .12 : .025)) * activity;
          out.x -= tangentY / tangentLength * contour;
          out.y += tangentX / tangentLength * contour;
          // Small groups carry a bend down the free length of the strand.
          // Tension at the opening briefly separates their paths before
          // their common heading draws them back together.
          const propagation = progress * TAU * 1.6 - rhythm * 1.65 + localFlow;
          const tension = swarm.response[index];
          const reach = compact ? 12 : Math.min(height * .04, 35);
          const beat = Math.sin(propagation + shoal[index]);
          const gather = Math.sin(propagation * .72 + rhythmShift);
          const flex = reach * (gather * .53 + beat * (.54 + tension * .64 + strain * .46));
          // Keep the emerging stream alive beyond the last on-screen node.
          const loose = compact ? waveEnvelope : Math.min(1, waveEnvelope + progress * .65);
          if (compact) out.x += flex * loose;
          else out.y += flex * loose;
        }
        if (compact) {
          // Changing the spatial frequency at every wheel event made the
          // far end of each strand jerk. Propagate a small moving bend instead.
          const mobileWavePhase = progress * TAU * 2.05 +
            strandPhase + (reduced ? 0 : time * .0011) - localFlow * 1.25;
          out.x += Math.sin(mobileWavePhase) * waveEnvelope * (28 + scrollEnergy * 16);
          out.y += Math.cos(mobileWavePhase * .72 + strandPhase) * waveEnvelope * (12 + scrollEnergy * 10);
        }
        if (!reduced) swarm.deform(out, index, progress);
        return wash(out, index, tangentX, tangentY);
      };

      context.clearRect(0, 0, width, height);
      context.lineCap = 'round';
      context.lineJoin = 'round';

      // Mobile strands carry the same continuous field bottom-to-top around the text.
      const output = {};
      const samples = compact ? MOBILE_SAMPLES : SAMPLES;
      const probeStride = samples / swarm.divisions;
      const allowance = snap ? Infinity : state.delta * (1.25 + scrollEnergy * 1.15);
      const activeGroup = phase >= 3.62 && phase < 4.82 ? 4 : phase >= 2.72 && phase < 3.72 ? 3 : -1;
      const selectedNode = activeGroup === 4 ? skill : activeGroup === 3 ? methodNodeIds[method] : -1;
      for (let i = 0; i < emphasis.length; i++) {
        const goal = Number(i === hoverNode || i === selectedNode);
        const gain = snap ? 1 : 1 - Math.exp(-state.delta / (goal ? 65 : 145));
        emphasis[i] = lerp(emphasis[i], goal, gain);
      }
      passage.update(state, morphChapter, width, height, time, cursor, snap, obstacle, focusY, wash);
      const guide = passage.guideOrder;
      if (!compact && !reduced) {
        passage.route(passage.guideStrand, guide, visit.strandPhases[passage.guideStrand],
          swarm.strandCharge[passage.guideStrand], signalFlow, swarm);
      }
      const crossing = !compact && !reduced
        ? passage.bend[guide] * crossSideTransition
        : 0;
      const transitionStrength = crossing;
      const bridgeHalfWidth = Math.min(height * .34, 300);
      const passageLimit = Math.min(height * .32, 280);
      for (let strand = 0; strand < strands; strand++) {
        const color = streamColors[strand % 3];
        const primary = strand % 5 === 0;
        let rimPressure = 0;
        const strandEdge = strandLinks[strand];
        const followsHover = hoverNode >= 0 && strandEdge.includes(hoverNode);
        const charge = reduced ? 0 : swarm.strandCharge[strand];
        for (let sample = 0; sample <= samples; sample++) {
          const p = output;
          flowPoint(strand, sample / samples, p);
          rimPressure = Math.max(rimPressure, p.pressure || 0);
          if (transitionStrength > .001) {
            // Only opposite-side handoffs pull the established field into
            // the crossing. Quintic gates keep the entering and leaving
            // tangents soft, while every fibre stays continuous.
            const x = p.x / width;
            const bridgeGate = smoother(clamp((x - .04) / .28)) *
              smoother(clamp((.96 - x) / .28));
            const amount = transitionStrength * passage.extent(p.x) * bridgeGate;
            const lane = strand / (strands - 1) - .5;
            const breath = .92 + .08 * Math.sin(time * .00115 + lane * TAU * 1.4 + visit.strandPhases[strand]);
            const target = passage.at(p.x) + lane * bridgeHalfWidth * breath;
            const offset = clamp((target - p.y) * .68, -passageLimit, passageLimit);
            if (amount > .001 && Math.abs(offset) > .1) {
              p.y += offset * amount;
              wash(p, strand, 1, 0);
            }
          }
          if (!reduced && sample % probeStride === 0) {
            swarm.capture(strand, sample / probeStride, p.x, p.y, p.pressure);
          }
          if (sample === 0) moveTo(p.x, p.y);
          else lineTo(p.x, p.y, strand);
          trace.mark(sample);
        }
        const source = streamColors[Math.floor(strand / (strands / 3))];
        const thread = compact
          ? context.createLinearGradient(focusX, height, focusX, 0)
          : context.createLinearGradient(0, focusY, width, focusY);
        const lineContrast = (compact
          ? 1.16 + scrollEnergy * .22
          : 1 + transitionStrength * .16) * (1 + rimPressure * (compact ? .07 : .045));
        const textReleaseAlpha = compact && strand % 8 === 0 ? .72 - scrollEnergy * .16 : 1;
        thread.addColorStop(0, rgba(source, (.48 + growth * .12) * lineContrast * textReleaseAlpha));
        thread.addColorStop(.31, rgba(mixColor(color, white, charge * .25), (.72 + growth * .16) * lineContrast * textReleaseAlpha));
        thread.addColorStop(.66, rgba(streamColors[(strand + 1) % 3], (.54 + growth * .22 + charge * .12) * lineContrast * textReleaseAlpha));
        thread.addColorStop(1, rgba(color, (.42 + growth * .20) * lineContrast * textReleaseAlpha));
        context.strokeStyle = thread;
        const strokeEnergy = constantMobileStroke ? 0 : scrollEnergy;
        context.lineWidth = compact
          ? (primary ? 1.8 + strokeEnergy * .4 : .96 + strokeEnergy * .18) + rimPressure * .11
          : (primary ? 1.55 + transitionStrength * .18 : .78 + transitionStrength * .12) + rimPressure * .07;
        trace.stroke(context);

        const lead = transitionStrength ? passage.heads[guide] : 0;
        const pulses = followsHover ? 4 : primary ? 3 : 2;
        const drift = lerp(1, Math.sign(travelX), transitionStrength);
        const speed = (compact ? 148 : 215) * (1 + signalFlow * 1.85 * drift + charge * .38);
        for (let pulse = 0; pulse < 4; pulse++) {
          const particle = particles[strand][pulse];
          if (reduced) particle.u = particle.start;
          const p = trace.travel(particle, samples, advanceTime * speed * particle.speed, allowance);
          if (pulse >= pulses) continue;
          const hot = pulse === 0 && (primary || followsHover || charge > .38);
          if (!reduced && pulse === 0 && (primary || followsHover || charge > .12)) {
            const energy = clamp(charge * .74 + swarm.response[strand] * .55 + scrollEnergy * .32);
            const strength = clamp((primary ? .46 : followsHover ? .58 : 0) + energy * .62);
            const extent = (compact ? 36 : 52) * (1 + energy * .74) * clamp(speed / (compact ? 148 : 215), -1, 1);
            trace.trail(context, p, extent, color, strength);
          }
          const radius = compact
            ? (hot ? 2.4 + scrollEnergy * 1.1 : followsHover ? 1.8 + scrollEnergy * .6 : 1.3 + scrollEnergy * .45)
            : hot ? 3.1 : followsHover ? 1.95 : 1.65;
          const opacity = compact
            ? Math.min(1, hot ? .86 + scrollEnergy * .12 : followsHover ? .78 + scrollEnergy * .14 : .62 + scrollEnergy * .18)
            : followsHover ? .98 : .86 + growth * .13;
          const pulseGlow = crossing && hot ? crossing * smooth(1 - Math.abs(p.u - lead) * 3) : 0;
          if (pulseGlow > .01) {
            const size = 14 + charge * 9;
            const bloom = context.createRadialGradient(p.x, p.y, 0, p.x, p.y, size);
            bloom.addColorStop(0, rgba(color, pulseGlow * .6));
            bloom.addColorStop(1, rgba(color, 0));
            context.fillStyle = bloom;
            context.fillRect(p.x - size, p.y - size, size * 2, size * 2);
          }
          dot(p, radius + pulseGlow, hot ? white : color, opacity);
        }
      }

      // Fine connective tissue ties the flowing fan into a legible neural network.
      const networkOpacity = .34 + growth * .61;
      const signalStep = clamp(signalProgress) * signalRoute.length;
      const segmentIndex = Math.min(signalRoute.length - 1, Math.floor(signalStep));
      synapses.forEach(([aIndex, bIndex], edge) => {
        const a = nodes[aIndex], b = nodes[bIndex];
        const bendNoise = coherentNoise(edge * .41 + 2.7, current * .3, organismSeed + 113);
        const bend = reduced ? 0 : (Math.sin(time * .00013 + edge * 1.71 + rhythmShift + signalFlow * (compact ? .6 : .12)) * .82 + bendNoise * activity * .18) * (8 + growth * 24) * (1 + scrollEnergy * (compact ? .24 : .08));
        const major = edge % 4 === 0;
        const related = hoverNode === aIndex || hoverNode === bIndex;
        const packet = reduced ? null : swarm.packets[edge];
        const glow = packet?.direction ? packet.strength * .26 : 0;
        washedLink(a, b, streamColors[edge % 3], networkOpacity * (major ? .48 : .23) * (related ? 1.45 : 1) + glow, bend,
          (major ? (compact ? 1.22 : 1.05) : (compact ? .76 : .62)) + (related ? .38 : 0) + glow, edge + .3, packet);
        if (!compact && edge === signalRoute[segmentIndex]) {
          dot(trace.sample(signalStep - segmentIndex, output), 4.8, white, .86 + growth * .14);
        }
      });

      // Each text block joins the network through its nearest stable neuron as it builds in.
      buildTargets.forEach(build => {
        const index = build.index;
        const progress = clamp(build.progress);
        const target = point(build.x, build.y);
        if (progress < .005 || target.y < -18 || target.y > height + 18) return;

        const nodesOnEntrySide = nodes.map((node, nodeIndex) => ({ node, nodeIndex }))
          .filter(({ node }) => build.fromRight ? node.x >= target.x : node.x <= target.x);
        const sourceCandidates = nodesOnEntrySide.length ? nodesOnEntrySide :
          nodes.map((node, nodeIndex) => ({ node, nodeIndex }));
        let nearestIndex = sourceCandidates[0].nodeIndex;
        let nearestDistance = Infinity;
        sourceCandidates.forEach(({ node, nodeIndex }) => {
          const dx = node.x - target.x, dy = node.y - target.y;
          const distance = dx * dx + dy * dy;
          if (distance < nearestDistance) {
            nearestDistance = distance;
            nearestIndex = nodeIndex;
          }
        });

        let sourceIndex = buildSourceNodes[index];
        if (sourceIndex === undefined) {
          sourceIndex = nearestIndex;
        } else {
          const current = nodes[sourceIndex];
          const dx = current.x - target.x, dy = current.y - target.y;
          const onEntrySide = !nodesOnEntrySide.length ||
            (build.fromRight ? current.x >= target.x : current.x <= target.x);
          if (!onEntrySide || nearestDistance < (dx * dx + dy * dy) * .72) sourceIndex = nearestIndex;
        }
        buildSourceNodes[index] = sourceIndex;

        const start = nodes[sourceIndex];
        const dx = target.x - start.x, dy = target.y - start.y;
        const bend = Math.sin(phase * .78 + index * 1.13) * Math.min(width, height) * .042;
        const c1 = point(start.x + dx * .36, start.y + dy * .16 + bend);
        const c2 = point(target.x - dx * .3, target.y - dy * .16 - bend * .42);
        const color = build.hovered || hoverBuildIndex === index
          ? mixColor(streamColors[index % 3], white, .5)
          : streamColors[index % 3];
        const emphasis = build.hovered || hoverBuildIndex === index;
        const opacity = .18 + progress * (emphasis ? .75 : .46);
        const curveLength = Math.hypot(c1.x - start.x, c1.y - start.y) +
          Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(target.x - c2.x, target.y - c2.y);
        const steps = Math.max(1, Math.min(MAX_LINK_SAMPLES, Math.ceil(progress * curveLength / 9)));
        const gradient = context.createLinearGradient(start.x, start.y, target.x, target.y);
        gradient.addColorStop(0, rgba(color, opacity * .5));
        gradient.addColorStop(.72, rgba(color, opacity));
        gradient.addColorStop(1, rgba(white, opacity));
        moveTo(start.x, start.y);
        for (let step = 1; step <= steps; step++) {
          const along = progress * step / steps;
          const p = cubic(start, c1, c2, target, along);
          const remaining = 1 - along;
          const tangentX = 3 * remaining * remaining * (c1.x - start.x) +
            6 * remaining * along * (c2.x - c1.x) + 3 * along * along * (target.x - c2.x);
          const tangentY = 3 * remaining * remaining * (c1.y - start.y) +
            6 * remaining * along * (c2.y - c1.y) + 3 * along * along * (target.y - c2.y);
          wash(p, index + .3, tangentX, tangentY);
          lineTo(p.x, p.y, index + .3);
        }
        context.lineWidth = .72 + progress * (emphasis ? 1.05 : .65);
        context.strokeStyle = gradient;
        trace.stroke(context);

        const travel = ((reduced ? 0 : time * .00024) + index * .271) % 1;
        const fade = reduced ? 1 : smooth(Math.min(travel, 1 - travel) * 10);
        dot(trace.sample(travel, output), emphasis ? 2.8 : 2.05, emphasis ? white : color, (.78 + progress * .2) * fade);
        if (progress > .94) {
          dot(trace.sample(1, output), emphasis ? 2.45 : 1.8, white, (progress - .94) * 13);
        }
      });

      nodes.forEach((p, index) => {
        const highlight = emphasis[index];
        const pulse = reduced ? .5 : .5 + .5 * Math.sin(time * .0012 + index * 1.87);
        const charge = reduced ? 0 : swarm.charge[index];
        const color = streamColors[index % 3];
        dot(p, (compact ? 8 : 11) + charge * 3, color, charge * .28 * smooth(charge / .32));
        dot(p, (index === 8 ? 6.3 : 4.2 + pulse * .45) + highlight * 2.7 + charge * 1.8,
          mixColor(color, white, lerp(charge * .72, 1, highlight)), networkOpacity);
        dot(p, 1.35 + .95 * highlight, ink, networkOpacity * .96);
      });

      // Short dendrites grow from the page-wide nodes and flex with the flowing field.
      for (const index of [0, 2, 3, 5, 6, 7]) {
        const node = nodes[index];
        const angleBase = Math.atan2(skillNodes[index].y, skillNodes[index].x);
        const length = (14 + growth * Math.min(width, height) * .12);
        for (let branch = 0; branch < 2; branch++) {
          const angle = angleBase + branch * 1.48 + (reduced ? 0 : Math.sin(current + index) * .13);
          const fork = point(node.x + Math.cos(angle) * length, node.y + Math.sin(angle) * length * .82);
          const spread = angle + (branch ? -.42 : .42);
          const tip = point(fork.x + Math.cos(spread) * length * .62, fork.y + Math.sin(spread) * length * .55);
          const control = point((node.x + fork.x) * .5, (node.y + fork.y) * .5);
          const washSeed = index + branch * .37;
          moveTo(node.x, node.y);
          for (let step = 1; step <= 6; step++) {
            const t = step / 6, inverse = 1 - t;
            const p = point(
              inverse * inverse * node.x + 2 * inverse * t * control.x + t * t * fork.x,
              inverse * inverse * node.y + 2 * inverse * t * control.y + t * t * fork.y
            );
            const tangentX = 2 * inverse * (control.x - node.x) + 2 * t * (fork.x - control.x);
            const tangentY = 2 * inverse * (control.y - node.y) + 2 * t * (fork.y - control.y);
            wash(p, washSeed, tangentX, tangentY);
            lineTo(p.x, p.y, washSeed);
          }
          let visibleTip = point(tip.x, tip.y);
          for (let step = 1; step <= 4; step++) {
            const t = step / 4;
            const p = wash(point(lerp(fork.x, tip.x, t), lerp(fork.y, tip.y, t)), washSeed, tip.x - fork.x, tip.y - fork.y);
            lineTo(p.x, p.y, washSeed);
            visibleTip = p;
          }
          context.strokeStyle = rgba(streamColors[(index + branch) % 3], networkOpacity * .72);
          context.lineWidth = branch ? .7 : 1.12;
          trace.stroke(context);
          dot(visibleTip, 1.25, white, networkOpacity * .74);
        }
      }

      const interactiveGroup = activeGroup;
      hitNodes = [];
      hitGroup = interactiveGroup;
      if (interactiveGroup !== -1) {
        const indices = interactiveGroup === 4 ? Array.from({ length: 8 }, (_, i) => i) : methodNodeIds;
        const chosen = interactiveGroup === 4 ? skill : method;
        indices.forEach((nodeIndex, order) => {
          const p = nodes[nodeIndex];
          const endpoint = layout[interactiveGroup].controls[order];
          const target = point(endpoint.x, endpoint.y - viewportTop);
          const hovered = hover?.group === interactiveGroup && hover.index === order;
          if (target.y > 0 && target.y < height) {
            washedLink(p, target, streamColors[nodeIndex % 3], order === chosen || hovered ? .84 : .31, 12,
              order === chosen || hovered ? 1.65 : .78, nodeIndex + order * .31);
          }
          hitNodes.push(p);
        });
      }

      if (brandContext) {
        brandContext.clearRect(0, 0, 24, 24);
        brandContext.lineCap = 'round';
        const iconStrands = Array.from({ length: 12 }, (_, i) => Math.floor(i * strands / 12));
        const iconPaths = iconStrands.map(strand => Array.from({ length: 15 }, (_, i) =>
          flowPoint(strand, .12 + i / 14 * .43)));
        const iconPoints = iconPaths.flat();
        const minX = Math.min(...iconPoints.map(p => p.x)), maxX = Math.max(...iconPoints.map(p => p.x));
        const minY = Math.min(...iconPoints.map(p => p.y)), maxY = Math.max(...iconPoints.map(p => p.y));
        const scale = 18 / Math.max(1, maxX - minX, maxY - minY);
        const project = p => ({ x: 12 + (p.x - (minX + maxX) * .5) * scale,
          y: 12 + (p.y - (minY + maxY) * .5) * scale });
        iconPaths.forEach((path, i) => {
          brandContext.beginPath();
          path.forEach((p, j) => {
            const q = project(p);
            if (!j) brandContext.moveTo(q.x, q.y);
            else brandContext.lineTo(q.x, q.y);
          });
          brandContext.strokeStyle = rgba(streamColors[i % 3], .82);
          brandContext.lineWidth = .8;
          brandContext.stroke();
          const strand = iconStrands[i];
          const pulseProgress = .12 + ((((reduced ? 0 : time * .00011) + strand * .037 + phase * .10) % 1 + 1) % 1) * .43;
          const pulse = project(flowPoint(strand, pulseProgress));
          brandContext.beginPath();
          brandContext.arc(pulse.x, pulse.y, .72, 0, TAU);
          brandContext.fillStyle = rgba(white, .8);
          brandContext.fill();
        });
      }

    }

    function hit(x, y) {
      const index = hitNodes.findIndex(p => Math.hypot(p.x - x, p.y - y) < 23);
      return index < 0 ? null : { group: hitGroup, index };
    }

    return { resize, draw, hit };
  }

  window.createJourneyScene = createScene;
})();
