(() => {
  'use strict';

  const STEP = 1 / 60;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const approach = (value, target, gain) => value + (target - value) * gain;
  const springDrag = Math.exp(-8.5 * STEP);
  const chargeDecay = Math.exp(-STEP / .46);

  // Neighbours are defined by where the strands actually meet on screen.
  // Scatter mass, position and velocity onto a coarse lattice, then sample
  // it bilinearly. A dense knot costs the same as the dispersed fan.
  function createFlock(size, compact) {
    const pitch = compact ? 44 : 68;
    const cell = new Int32Array(size);
    const tx = new Float32Array(size), ty = new Float32Array(size);
    let columns = 0, mass, centerX, centerY, speedX, speedY;
    function deposit(j, weight, x, y, vx, vy) {
      mass[j] += weight;
      centerX[j] += x * weight;
      centerY[j] += y * weight;
      speedX[j] += vx * weight;
      speedY[j] += vy * weight;
    }
    function gather(width, height, x, y, vx, vy) {
      columns = Math.ceil(width / pitch) + 4;
      const rows = Math.ceil(height / pitch) + 4;
      if (mass?.length !== rows * columns) {
        const grid = () => new Float32Array(rows * columns);
        mass = grid();
        centerX = grid();
        centerY = grid();
        speedX = grid();
        speedY = grid();
      } else {
        mass.fill(0);
        centerX.fill(0);
        centerY.fill(0);
        speedX.fill(0);
        speedY.fill(0);
      }
      for (let i = 0; i < size; i++) {
        const u = x[i] / pitch + 1, v = y[i] / pitch + 1;
        if (u < 0 || v < 0 || u >= columns - 1 || v >= rows - 1) {
          cell[i] = -1;
          continue;
        }
        const a = tx[i] = u - Math.floor(u), b = ty[i] = v - Math.floor(v);
        const j = cell[i] = Math.floor(u) + columns * Math.floor(v);
        deposit(j, (1 - a) * (1 - b), x[i], y[i], vx[i], vy[i]);
        deposit(j + 1, a * (1 - b), x[i], y[i], vx[i], vy[i]);
        deposit(j + columns, (1 - a) * b, x[i], y[i], vx[i], vy[i]);
        deposit(j + columns + 1, a * b, x[i], y[i], vx[i], vy[i]);
      }
    }
    function read(grid, j, a, b) {
      return approach(approach(grid[j], grid[j + 1], a),
        approach(grid[j + columns], grid[j + columns + 1], a), b);
    }
    function steer(i, x, y, vx, vy, pressure, out) {
      out.x = out.y = 0;
      const j = cell[i];
      if (j < 0) return;
      const a = tx[i], b = ty[i];
      const density = read(mass, j, a, b);
      if (density < .01) return;
      const crowd = clamp((density - 3) / 10);
      // Loose schools cohere. Crowded ones open out, particularly where
      // pressure just arrived. Alignment transfers a turn across crossings.
      const pull = (11 - crowd * 22 - pressure * 9) * clamp(density * .6);
      const align = 3.8 * clamp(density / 3);
      out.x = pull * (read(centerX, j, a, b) / density - x) + align * (read(speedX, j, a, b) / density - vx);
      out.y = pull * (read(centerY, j, a, b) / density - y) + align * (read(speedY, j, a, b) / density - vy);
    }
    return { gather, steer };
  }

  function createSwarm(strandLinks, links, nodeCount, compact, seed) {
    const divisions = compact ? 8 : 16;
    const stride = divisions + 1;
    const size = strandLinks.length * stride;
    const probeX = new Float32Array(size);
    const probeY = new Float32Array(size);
    const pressure = new Float32Array(size);
    const flock = createFlock(size, compact);
    const steering = { x: 0, y: 0 };
    const velocityX = new Float32Array(size);
    const velocityY = new Float32Array(size);
    let offsetX = new Float32Array(size);
    let offsetY = new Float32Array(size);
    let nextX = new Float32Array(size);
    let nextY = new Float32Array(size);
    const renderX = new Float32Array(size);
    const renderY = new Float32Array(size);
    const strandCharge = new Float32Array(strandLinks.length);
    const response = new Float32Array(strandLinks.length);
    const charge = new Float32Array(nodeCount);
    const contactCharge = new Float32Array(nodeCount);
    const cooldown = new Float32Array(nodeCount);
    const outgoing = Array.from({ length: nodeCount }, () => []);
    const packets = links.map(([a, b], index) => {
      outgoing[a].push({ edge: index, to: b, direction: 1 });
      outgoing[b].push({ edge: index, to: a, direction: -1 });
      return { direction: 0, progress: 0, age: 0, strength: 0, duration: 0 };
    });
    const packetLimit = compact ? 7 : 11;
    let randomState = seed || 1;
    const random = () => {
      randomState ^= randomState << 13;
      randomState ^= randomState >>> 17;
      randomState ^= randomState << 5;
      return (randomState >>> 0) / 4294967296;
    };
    const springResponse = 46 + random() * 10;
    let idle = .6 + random() * .6;
    let elapsed = 0;
    let probesReady = false;
    let previousCursor = null;
    let cursorVX = 0;
    let cursorVY = 0;
    let scrollDirection = 0;
    let pendingNode = -1;

    function reset() {
      pressure.fill(0);
      response.fill(0);
      for (const values of [offsetX, offsetY, nextX, nextY, renderX, renderY, velocityX, velocityY, strandCharge, charge, cooldown]) {
        values.fill(0);
      }
      for (const packet of packets) packet.direction = 0;
      probesReady = false;
      previousCursor = null;
      cursorVX = cursorVY = 0;
      scrollDirection = 0;
      pendingNode = -1;
      elapsed = 0;
      idle = .6 + random() * .6;
    }

    function fire(node, strength) {
      if (node >= 0 && node < nodeCount) charge[node] = Math.max(charge[node], strength);
    }

    function advancePackets(nodes) {
      let active = 0;
      packets.forEach((packet, edge) => {
        if (!packet.direction) return;
        packet.age += STEP;
        if (packet.age >= packet.duration) {
          const receiver = links[edge][packet.direction > 0 ? 1 : 0];
          fire(receiver, packet.strength * .73);
          packet.direction = 0;
        } else active++;
      });
      for (let node = 0; node < nodeCount && active < packetLimit; node++) {
        if (charge[node] < .40 || cooldown[node] > 0) continue;
        const edges = outgoing[node];
        const start = Math.floor(random() * edges.length);
        let sent = 0;
        for (let i = 0; i < edges.length && sent < 2 && active < packetLimit; i++) {
          const { edge, to, direction } = edges[(start + i) % edges.length];
          const packet = packets[edge];
          if (packet.direction || charge[to] >= charge[node] * .79) continue;
          const distance = Math.hypot(nodes[to].x - nodes[node].x, nodes[to].y - nodes[node].y);
          packet.direction = direction;
          packet.age = 0;
          packet.progress = 0;
          packet.strength = charge[node] * .91;
          packet.duration = clamp(.14 + distance / 1250, .16, .42);
          sent++;
          active++;
        }
        if (sent) cooldown[node] = .48 + random() * .17;
      }
    }

    function step(nodes, input, sweep) {
      const { cursor, width, height, flow, hover } = input;
      const reach = clamp(Math.min(width, height) * .18, 58, 135);
      const limit = compact ? 17 : 29;
      for (let i = 0; i < charge.length; i++) {
        charge[i] *= chargeDecay;
        cooldown[i] = Math.max(0, cooldown[i] - STEP);
      }

      idle -= STEP;
      if (idle <= 0) {
        const start = Math.floor(random() * nodeCount);
        for (let i = 0; i < nodeCount; i++) {
          const node = (start + i) % nodeCount;
          const p = nodes[node];
          if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) continue;
          fire(node, .66 + random() * .10);
          break;
        }
        idle = 1.35 + random() * 1.15;
      }
      const direction = Math.abs(flow) > .36 ? Math.sign(flow) : Math.abs(flow) < .16 ? 0 : scrollDirection;
      if (direction && direction !== scrollDirection) fire(direction > 0 ? 5 : 1, .79);
      scrollDirection = direction;
      fire(hover, .94);
      fire(pendingNode, 1);
      pendingNode = -1;
      if (cursor) {
        for (let i = 0; i < nodes.length; i++) {
          const distance = Math.hypot(nodes[i].x - cursor.x, nodes[i].y - cursor.y);
          fire(i, .95 * cursor.strength * clamp(1 - distance / reach));
        }
      }
      advancePackets(nodes);
      contactCharge.fill(0);
      if (probesReady) flock.gather(width, height, probeX, probeY, velocityX, velocityY);

      for (let strand = 0; strand < strandLinks.length; strand++) {
        const [a, b] = strandLinks[strand];
        const base = strand * stride;
        let contact = 0;
        let contactNode = a;
        let strain = 0;
        const chargeA = charge[a], chargeB = charge[b];
        for (let k = 1; k < divisions; k++) {
          const i = base + k;
          const t = k / divisions;
          let forceX = 0, forceY = 0;
          // A firing node sends a small transverse flex into its attached strands.
          const envelope = 4 * t * (1 - t);
          const flex = approach(chargeA, -chargeB, t) * envelope * (strand % 2 ? -1 : 1) * limit * 8;
          if (compact) forceX += flex;
          else forceY += flex;

          if (cursor && probesReady) {
            const span = sweep;
            const along = clamp(((probeX[i] - span.x) * span.dx + (probeY[i] - span.y) * span.dy) * span.inverseLengthSquared);
            const dx = probeX[i] - (span.x + span.dx * along);
            const dy = probeY[i] - (span.y + span.dy * along);
            const distanceSquared = dx * dx + dy * dy;
            if (distanceSquared < reach * reach) {
              const distance = Math.sqrt(distanceSquared);
              const falloff = 1 - distance / reach;
              const strength = cursor.strength * falloff * falloff;
              const radial = 1 / Math.max(distance, 7);
              const pressure = limit * springResponse * 2.3 * strength;
              forceX += pressure * (dx * radial + cursorVX * .50 - dy * radial * .28);
              forceY += pressure * (dy * radial + cursorVY * .50 + dx * radial * .28);
              if (strength > contact) {
                contact = strength;
                contactNode = t < .62 ? a : b;
              }
            }
          }

          // All probes use the same snapshot, independent of iteration order.
          const x = offsetX[i], y = offsetY[i];
          forceX += 54 * (offsetX[i - 1] + offsetX[i + 1] - 2 * x) - springResponse * x;
          forceY += 54 * (offsetY[i - 1] + offsetY[i + 1] - 2 * y) - springResponse * y;
          if (probesReady) {
            strain = Math.max(strain, pressure[i]);
            flock.steer(i, probeX[i], probeY[i], velocityX[i], velocityY[i], pressure[i], steering);
            forceX += steering.x;
            forceY += steering.y;
          }
          velocityX[i] = (velocityX[i] + forceX * STEP) * springDrag;
          velocityY[i] = (velocityY[i] + forceY * STEP) * springDrag;
          const px = x + velocityX[i] * STEP, py = y + velocityY[i] * STEP;
          const cap = Math.min(1, limit / Math.max(.001, Math.sqrt(px * px + py * py)));
          nextX[i] = px * cap;
          nextY[i] = py * cap;
          if (cap < 1) {
            velocityX[i] *= .65;
            velocityY[i] *= .65;
          }
        }
        response[strand] = approach(response[strand], strain, strain > response[strand] ? .21 : .052);
        strandCharge[strand] = Math.max(strandCharge[strand] * chargeDecay, contact,
          response[strand] * .53, Math.max(chargeA, chargeB) * .52);
        // Direct contact drives the graph. Neighbor flex alone cannot keep it firing.
        if (contact > .23) contactCharge[contactNode] = Math.max(contactCharge[contactNode], Math.min(.91, contact * 1.32));
      }
      for (let i = 0; i < contactCharge.length; i++) fire(i, contactCharge[i]);
      [offsetX, nextX] = [nextX, offsetX];
      [offsetY, nextY] = [nextY, offsetY];
    }

    function advance(nodes, input) {
      if (input.stimulus >= 0) pendingNode = input.stimulus;
      elapsed = Math.min(STEP * 3, elapsed + input.delta / 1000);
      if (elapsed >= STEP) advanceSprings(nodes, input);
      // The fixed-step solver leaves the preceding positions in the spare
      // buffers. Interpolate once per probe, even on frames between steps.
      const t = elapsed / STEP;
      for (let i = 0; i < size; i++) {
        renderX[i] = approach(nextX[i], offsetX[i], t);
        renderY[i] = approach(nextY[i], offsetY[i], t);
      }
      for (const packet of packets) {
        if (packet.direction) packet.progress = clamp((packet.age + elapsed) / packet.duration);
      }
    }

    function advanceSprings(nodes, input) {
      const { cursor } = input;
      const dx = cursor && previousCursor ? cursor.x - previousCursor.x : 0;
      const dy = cursor && previousCursor ? cursor.y - previousCursor.y : 0;
      const dt = Math.floor(elapsed / STEP) * STEP;
      const cursorGain = 1 - Math.exp(-dt / .072);
      const maxSweep = Math.min(1, 200 / Math.max(1, Math.hypot(dx, dy)));
      const sweepX = dx * maxSweep, sweepY = dy * maxSweep;
      cursorVX = approach(cursorVX, clamp(dx / (dt * 1100), -1, 1), cursorGain);
      cursorVY = approach(cursorVY, clamp(dy / (dt * 1100), -1, 1), cursorGain);
      const sweep = cursor ? { x: cursor.x - sweepX, y: cursor.y - sweepY, dx: sweepX, dy: sweepY,
        inverseLengthSquared: 1 / Math.max(1, sweepX * sweepX + sweepY * sweepY) } : null;
      previousCursor = cursor;
      while (elapsed >= STEP) {
        step(nodes, input, sweep);
        elapsed -= STEP;
      }
    }

    function capture(strand, position, x, y, stimulus = 0) {
      const index = strand * stride + position;
      probeX[index] = x;
      probeY[index] = y;
      pressure[index] = stimulus;
      probesReady = true;
    }

    function deform(point, strand, progress) {
      const position = progress * divisions;
      const lower = Math.min(divisions - 1, Math.floor(position));
      const index = strand * stride + lower;
      const t = position - lower;
      const eased = t * t * (3 - 2 * t);
      point.x += approach(renderX[index], renderX[index + 1], eased);
      point.y += approach(renderY[index], renderY[index + 1], eased);
    }

    return { divisions, advance, reset, capture, deform, response, strandCharge, charge, packets };
  }

  window.createJourneySwarm = createSwarm;
})();
