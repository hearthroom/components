import { translated } from './copy.mjs';
import { xyz, compile, EXIT } from './room.mjs';

// Keep the hundreds of brass fittings, battens and bricks in a handful of
// instanced batches. Only pieces that move independently get a separate group.
export function model(T, state) {
  const root = new T.Group(),
    fixed = new T.Group();
  root.add(fixed);
  const geometry = {
    cube: new T.BoxGeometry(),
    coin: new T.CylinderGeometry(0.5, 0.5, 1, 12),
    spike: new T.ConeGeometry(0.5, 1, 4),
  };
  const materials = {
    solid: new T.MeshStandardMaterial({ roughness: 0.71, metalness: 0.11 }),
    lit: new T.MeshBasicMaterial(),
  };
  const batches = new Map();
  function box(group, c, x, y, z, w, h, d, rot = 0, kind = 'cube', lit = false) {
    const key = group.id + kind + lit;
    if (!batches.has(key)) batches.set(key, { group, kind, lit, parts: [] });
    const obj = new T.Object3D();
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.z = rot;
    if (kind === 'coin') obj.rotation.x = Math.PI / 2;
    obj.updateMatrix();
    batches.get(key).parts.push([obj.matrix, new T.Color(c)]);
  }
  const vec = (n) => new T.Vector3(...xyz(n).map((v) => v - 1.5));
  function part(n) {
    const p = new T.Group();
    p.position.copy(vec(n));
    root.add(p);
    return p;
  }
  const ink = 0x211835,
    gold = 0xf29b47,
    bright = 0xffe099,
    mint = 0x7dffeb,
    red = 0xff384c;
  const sides = [-1, 1];
  // Six inward-facing faces, each with a dark inset tile grid. Back-face
  // culling opens whichever three sides currently face the player.
  const floor = document.createElement('canvas');
  floor.width = floor.height = 512;
  const f = floor.getContext('2d');
  f.fillStyle = '#16122e';
  f.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = i * 128,
        y = j * 128;
      f.fillStyle = '#65589b';
      f.fillRect(x + 2, y + 2, 124, 124);
      f.fillStyle = (i + j) % 2 ? '#3b3564' : '#443b70';
      f.fillRect(x + 3, y + 5, 122, 120);
      f.strokeStyle = '#544a82';
      f.strokeRect(x + 11, y + 12, 106, 105);
      for (const a of [14, 114])
        for (const b of [14, 114]) {
          f.fillStyle = '#8873bd';
          f.fillRect(x + a - 2, y + b - 2, 4, 4);
        }
    }
  function texture(canvas) {
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  root.add(
    new T.Mesh(
      new T.BoxGeometry(4.04, 4.04, 4.04),
      new T.MeshStandardMaterial({ map: texture(floor), side: T.BackSide }),
    ),
  );
  for (const x of sides)
    for (const y of sides) {
      for (let axis = 0; axis < 3; axis++) {
        const pos = [x * 2.04, y * 2.04],
          size = [0.095, 0.095];
        pos.splice(axis, 0, 0);
        size.splice(axis, 0, 4.1);
        box(fixed, 0x9577dc, ...pos, ...size);
        for (const t of [-1.77, -1, 0, 1, 1.77]) {
          pos[axis] = t;
          size[axis] = 0.08;
          box(fixed, bright, ...pos, ...size.map((v) => v + 0.045));
        }
      }
      for (const z of sides) {
        box(fixed, gold, x * 2.04, y * 2.04, z * 2.04, 0.28, 0.28, 0.28);
        box(fixed, bright, x * 2.04, y * 2.04, z * 2.19, 0.12, 0.12, 0.05, Math.PI / 4);
      }
    }
  const { groups: g } = compile(state.blocks);
  const walls = [];
  for (const n of g.wall || []) {
    const p = part(n);
    walls.push(p);
    box(p, 0x312742, 0, 0, 0, 0.97, 0.97, 0.97);
    for (const v of sides) {
      box(p, n % 3 ? 0x8275ac : 0x756792, 0, 0.23 * v, 0, 0.98, 0.42, 0.99);
      box(p, 0x51436e, v * 0.21, 0.23 * v, 0.496, 0.027, 0.42, 0.01);
      box(p, 0xb0a2cd, 0, 0.23 * v + 0.19, 0.5, 0.97, 0.035, 0.013);
    }
    box(p, 0xa192c2, 0, 0.48, 0, 0.96, 0.05, 0.96);
  }
  // A real canvas texture, never markup or a URL derived from the model.
  const sign = document.createElement('canvas');
  sign.width = 768;
  sign.height = 152;
  const c = sign.getContext('2d');
  c.fillStyle = '#392442';
  c.fillRect(0, 0, 768, 152);
  c.strokeStyle = '#f8bd66';
  c.lineWidth = 8;
  c.strokeRect(6, 6, 756, 140);
  c.font = 'bold 86px system-ui';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffdf96';
  c.fillText(translated(state, 'sign'), 384, 76, 708);
  const plaque = new T.Mesh(
    new T.PlaneGeometry(2.1, 0.42),
    new T.MeshBasicMaterial({ map: texture(sign), side: T.DoubleSide }),
  );
  plaque.position.set(-0.34, 2.075, 2.13);
  root.add(plaque);
  const hero = part(state.board.hero);
  // Little surveyor in a gilt hard hat, scarlet expedition scarf and dark boots.
  for (const v of sides) {
    box(hero, ink, 0.19 * v, -0.4, 0, 0.24, 0.17, 0.42);
    box(hero, 0xe98c23, 0.35 * v, -0.18, 0, 0.12, 0.23, 0.29);
    box(hero, 0x78f9ff, 0.132 * v, 0.081, 0.367, 0.071, 0.137, 0.04, 0, 'cube', true);
  }
  box(hero, 0x1a5073, 0, -0.23, 0, 0.56, 0.31, 0.47);
  box(hero, red, 0, -0.084, 0, 0.69, 0.14, 0.62);
  box(hero, red, -0.401, -0.01, -0.04, 0.41, 0.145, 0.16, -0.33);
  box(hero, 0xffac26, 0, 0.174, 0, 0.72, 0.49, 0.62);
  box(hero, ink, 0, 0.093, 0.289, 0.59, 0.284, 0.14);
  box(hero, 0xffc434, 0, 0.271, 0, 0.86, 0.097, 0.79);
  box(hero, 0xffd449, 0, 0.389, 0, 0.55, 0.14, 0.54);
  box(hero, bright, 0, 0.405, 0, 0.13, 0.18, 0.59);
  box(hero, 0xfff8bf, 0, 0.352, 0.332, 0.16, 0.16, 0.091, Math.PI / 4, 'cube', true);
  const crate = part(Math.max(0, state.board.box));
  box(crate, 0x854123, 0, 0, 0, 0.81, 0.81, 0.81);
  for (const a of sides)
    for (const b of sides) {
      box(crate, gold, a * 0.395, b * 0.395, 0, 0.115, 0.115, 0.91);
      box(crate, gold, 0, a * 0.395, b * 0.395, 0.91, 0.115, 0.115);
      box(crate, gold, a * 0.395, 0, b * 0.395, 0.115, 0.91, 0.115);
      box(crate, 0xffc57a, 0, 0, a * 0.414, 1, 0.09, 0.06, (b * Math.PI) / 4);
    }
  const speaker = part(Math.max(0, state.board.speaker));
  box(speaker, red, 0, 0, 0, 0.72, 0.67, 0.5);
  for (const [size, z, color] of [
    [0.74, 0.22, gold],
    [0.56, 0.27, ink],
    [0.24, 0.32, red],
  ])
    box(speaker, color, 0, 0, z, size, 0.11, size, 0, 'coin');
  if (g.cage) for (const v of sides) box(speaker, 0xa9adc6, v * 0.4, 0, 0.22, 0.07, 0.95, 0.15);
  const door = part(EXIT);
  box(door, ink, 0, 0, 0, 0.96, 1, 0.48);
  for (const v of sides) box(door, gold, v * 0.436, 0, 0.24, 0.104, 0.98, 0.22);
  box(door, bright, 0, 0.445, 0.25, 0.98, 0.11, 0.25);
  const portal = part(EXIT),
    lock = part(EXIT);
  box(portal, mint, 0, -0.04, 0.266, 0.73, 0.87, 0.06, 0, 'cube', true);
  box(portal, 0x008e94, 0, -0.06, 0.306, 0.53, 0.76, 0.03);
  box(lock, gold, 0, -0.09, 0.38, 0.47, 0.324, 0.125);
  for (const a of sides) box(lock, bright, a * 0.14, 0.123, 0.354, 0.059, 0.21, 0.053);
  box(lock, bright, 0, 0.24, 0.354, 0.32, 0.06, 0.06);
  box(lock, ink, 0, -0.091, 0.45, 0.078, 0.13, 0.035);
  const crack = part(g.crack?.[0] ?? 0);
  box(crack, 0x793d68, 0, 0, 0, 0.955, 0.948, 0.28);
  for (const v of [-1, 0, 1])
    box(crack, bright, 0, v * 0.28, 0.16, 0.066, 0.39, 0.052, v === 0 ? -0.62 : 0.62);
  const coins = [];
  // The cage light pulses while the architect is speaking.
  const lamp = new T.Mesh(new T.SphereGeometry(0.094, 10, 6), new T.MeshBasicMaterial({ color: 0xfff1b9 }));
  lamp.position.set(0, 0.4, 0);
  speaker.add(lamp);
  for (const n of g.coin || []) {
    const p = part(n);
    coins.push(p);
    box(p, 0xffb026, 0, 0, 0, 0.58, 0.13, 0.58, 0, 'coin');
    for (const v of sides) box(p, bright, 0, 0, v * 0.073, 0.22, 0.22, 0.03, Math.PI / 4);
  }
  for (const [name, color] of Object.entries({
    honey: 0xff9a1e,
    wax: 0x88c6ff,
    switch: mint,
    spike: 0xff6992,
    portal: 0xcd71ff,
  })) {
    for (const n of g[name] || []) {
      const [x, y, z] = vec(n).toArray(),
        base = y + (name === 'spike' ? 0.41 : -0.41);
      box(fixed, ink, x, base, z, 0.94, 0.152, 0.94);
      box(fixed, color, x, base + 0.054, z, 0.79, 0.13, 0.79, 0, 'cube', true);
      if (name === 'spike')
        for (const a of sides)
          for (const b of sides)
            box(fixed, color, x + 0.22 * a, base - 0.26, z + 0.22 * b, 0.32, 0.56, 0.32, Math.PI, 'spike');
      else if (name === 'portal') box(fixed, ink, x, base + 0.135, z, 0.51, 0.03, 0.51);
      else if (name === 'switch') box(fixed, 0x117365, x, base + 0.15, z, 0.32, 0.08, 0.32);
    }
  }
  for (const { group, kind, lit, parts } of batches.values()) {
    const mesh = new T.InstancedMesh(geometry[kind], materials[lit ? 'lit' : 'solid'], parts.length);
    parts.forEach(([m, color], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, color);
    });
    group.add(mesh);
  }
  function sync(b) {
    for (const [k, p] of Object.entries({ hero, box: crate, speaker })) {
      p.visible = b[k] >= 0;
      if (p.visible) p.position.copy(vec(b[k]));
    }
    crack.visible = !!g.crack && !b.broken;
    portal.visible = b.open;
    lock.visible = !b.open;
  }
  sync(state.board);
  function dispose() {
    const used = new Set([...Object.values(geometry), ...Object.values(materials)]);
    root.traverse((o) => {
      if (o.isInstancedMesh) used.add(o);
      if (o.geometry) used.add(o.geometry);
      if (o.material) used.add(o.material);
      if (o.material?.map) used.add(o.material.map);
    });
    for (const obj of used) obj.dispose();
    root.removeFromParent();
  }
  return { root, hero, box: crate, speaker, coins, lamp, vec, walls, door, portal, lock, sync, dispose };
}
