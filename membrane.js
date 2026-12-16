(() => {
  'use strict';

  // Ellipses keep the clearance broad and rounded around complete blocks.
  const EXPONENT = 2;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const smooth = value => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  function norm(x, y) {
    return (Math.abs(x) ** EXPONENT + Math.abs(y) ** EXPONENT) ** (1 / EXPONENT);
  }

  function createMembrane() {
    let areas = [];
    let compact = false;
    let time = 0;

    function update(state, apertures) {
      compact = state.compact;
      time = state.reduced || state.paused || state.resetMotion
        ? 0
        : (state.time || 0) * .001;

      const mergeGap = compact ? 96 : 18;
      const merged = [];
      for (const box of apertures || []) {
        if (box.clearance <= .005) continue;
        const left = Math.min(box.left, box.right);
        const right = Math.max(box.left, box.right);
        const top = Math.min(box.top, box.bottom);
        const bottom = Math.max(box.top, box.bottom);
        if (right <= left || bottom <= top) continue;

        const area = { left, right, top, bottom, chapter: box.chapter, clearance: clamp(box.clearance) };
        let mergedAgain = true;
        while (mergedAgain) {
          mergedAgain = false;
          for (let i = merged.length - 1; i >= 0; i--) {
            const other = merged[i];
            const close = (compact || other.chapter === area.chapter) &&
              other.left <= area.right + mergeGap && other.right >= area.left - mergeGap &&
              other.top <= area.bottom + mergeGap && other.bottom >= area.top - mergeGap;
            if (!close) continue;
            area.left = Math.min(area.left, other.left);
            area.right = Math.max(area.right, other.right);
            area.top = Math.min(area.top, other.top);
            area.bottom = Math.max(area.bottom, other.bottom);
            area.clearance = Math.max(area.clearance, other.clearance);
            merged.splice(i, 1);
            mergedAgain = true;
          }
        }
        merged.push(area);
      }

      const gap = compact ? 40 : 58;
      areas = merged.map(area => {
        const halfWidth = (area.right - area.left) * .5;
        const halfHeight = (area.bottom - area.top) * .5;
        const baseX = halfWidth + gap;
        const baseY = halfHeight + gap;
        // Fit a soft oval around the full block, including its corners and
        // reading margin. Nearby elements stay one connected opening.
        const fit = Math.max(1, norm(halfWidth / baseX, halfHeight / baseY) * 1.06) * .95;
        return {
          cx: (area.left + area.right) * .5,
          cy: (area.top + area.bottom) * .5,
          rx: baseX * fit,
          ry: baseY * fit,
          chapter: area.chapter,
          clearance: area.clearance
        };
      });
    }

    function repel(point, seed = 0, tangentX = 1, tangentY = 0) {
      if (!areas.length) return point;

      const tangentLength = Math.hypot(tangentX, tangentY) || 1;
      const flowX = tangentX / tangentLength;
      const flowY = tangentY / tangentLength;
      const sideX = -flowY;
      const sideY = flowX;
      let chosen = null;
      let chosenRadius = Infinity;
      let chosenU = 0;
      let chosenV = 0;

      for (const area of areas) {
        const u = (point.x - area.cx) / area.rx;
        const v = (point.y - area.cy) / area.ry;
        if (Math.abs(u) > 1.65 || Math.abs(v) > 1.65) continue;
        const radius = norm(u, v);
        if (radius < chosenRadius && radius < 1.55) {
          chosen = area;
          chosenRadius = radius;
          chosenU = u;
          chosenV = v;
        }
      }
      if (!chosen) return point;

      const authority = chosen.clearance;
      const lane = Math.sin(seed * .73 + chosen.cx * .009 + chosen.cy * .011);
      const angle = Math.atan2(chosenV, chosenU);
      const phase = chosen.cx * .006 + chosen.cy * .008;
      const ripple = Math.sin(time * 1.08 + angle * 2.6 + phase) * .009;
      const target = (compact ? 1.13 : 1.045) + lane * (compact ? .01 : .014) + ripple;
      const influence = smooth((1.48 - chosenRadius) / .48) * authority;

      let u = chosenU, v = chosenV;
      if (chosenRadius < target) {
        if (chosenRadius > .025) {
          const gain = target / chosenRadius;
          u += (chosenU * gain - chosenU) * authority;
          v += (chosenV * gain - chosenV) * authority;
        } else {
          const polarity = Math.sin(seed * 2.399963229728653 + chosen.cx * .013 + chosen.cy * .017) < 0 ? -1 : 1;
          let sideU = sideX / chosen.rx * polarity;
          let sideV = sideY / chosen.ry * polarity;
          const sideNorm = norm(sideU, sideV) || 1;
          sideU /= sideNorm;
          sideV /= sideNorm;
          u = sideU * target * authority;
          v = sideV * target * authority;
        }
        point.x = chosen.cx + u * chosen.rx;
        point.y = chosen.cy + v * chosen.ry;
      }

      const gx = Math.sign(chosenU) * Math.abs(chosenU) ** (EXPONENT - 1) / chosen.rx;
      const gy = Math.sign(chosenV) * Math.abs(chosenV) ** (EXPONENT - 1) / chosen.ry;
      const gradientLength = Math.hypot(gx, gy) || 1;
      const normalX = gx / gradientLength;
      const normalY = gy / gradientLength;
      const incidence = Math.abs(normalX * flowX + normalY * flowY);
      let glideX = -normalY, glideY = normalX;
      const glideDot = glideX * flowX + glideY * flowY;
      const polarity = Math.sin(seed * 2.399963229728653 + chosen.cx * .013 + chosen.cy * .017) < 0 ? -1 : 1;
      const glideDirection = Math.abs(glideDot) < .16 ? polarity : Math.sign(glideDot);
      const glide = influence * (compact ? 4 : 7) * incidence * glideDirection;
      const outward = influence * (compact ? 2 : 4);
      point.x += normalX * outward + glideX * glide;
      point.y += normalY * outward + glideY * glide;
      point.pressure = Math.max(point.pressure || 0, influence);
      return point;
    }

    function bridge(x1, y1, x2, y2, seed = 0) {
      let chosen = null;
      let chosenDepth = Infinity;
      let chosenStartU = 0, chosenStartV = 0, chosenEndU = 0, chosenEndV = 0;
      // Reprojected mobile strands can sit slightly inside the nominal edge.
      // Catch those chords on compact screens while preserving desktop flow.
      const threshold = compact ? 1.0 : 1.035;

      for (const area of areas) {
        if (area.clearance < .72) continue;
        const startU = (x1 - area.cx) / area.rx;
        const startV = (y1 - area.cy) / area.ry;
        const endU = (x2 - area.cx) / area.rx;
        const endV = (y2 - area.cy) / area.ry;
        if (norm(startU, startV) < threshold || norm(endU, endV) < threshold) continue;

        const du = endU - startU, dv = endV - startV;
        const lengthSquared = du * du + dv * dv;
        if (lengthSquared < .000001) continue;
        const t = clamp(-(startU * du + startV * dv) / lengthSquared);
        const radius = norm(startU + du * t, startV + dv * t);
        if (radius >= threshold || radius >= chosenDepth) continue;
        chosen = area;
        chosenDepth = radius;
        chosenStartU = startU;
        chosenStartV = startV;
        chosenEndU = endU;
        chosenEndV = endV;
      }

      if (!chosen) return [];
      let startAngle = Math.atan2(chosenStartV, chosenStartU);
      let endAngle = Math.atan2(chosenEndV, chosenEndU);
      let turn = endAngle - startAngle - Math.PI * 2 * Math.round((endAngle - startAngle) / (Math.PI * 2));
      if (Math.abs(Math.abs(turn) - Math.PI) < .08) {
        turn = Math.sin(seed * 2.399963229728653 + chosen.cx * .013 + chosen.cy * .017) < 0
          ? -Math.PI : Math.PI;
      }

      // The shortest rounded arc prevents a chord from cutting through the
      // clear field. A small wave keeps neighboring strands from stacking.
      const base = compact ? 1.15 : Math.max(1.08, 1.045 + chosen.clearance * .04);
      const distance = Math.max(chosen.rx, chosen.ry) * Math.abs(turn);
      const steps = Math.max(2, Math.ceil(distance / 14));
      const phase = chosen.cx * .006 + chosen.cy * .008 + seed * .31;
      const points = [];
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const angle = startAngle + turn * t;
        const ripple = Math.sin(time * 1.08 + angle * 2.6 + phase) * .006;
        const radius = base + ripple;
        points.push({
          x: chosen.cx + Math.cos(angle) * chosen.rx * radius,
          y: chosen.cy + Math.sin(angle) * chosen.ry * radius
        });
      }
      return points;
    }

    function reset() { time = 0; }
    return { update, reset, repel, bridge };
  }

  window.createJourneyMembrane = createMembrane;
})();
