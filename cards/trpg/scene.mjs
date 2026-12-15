import { walkable } from './game.mjs';

// Local axes of a printed triangle. The chosen face ends upright in camera space.
export function orient(T, a, b, c) {
  const x = b.clone().sub(a).normalize(),
    z = a.clone().add(b).add(c).normalize();
  const y = z.clone().cross(x);
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)).invert();
}

function die(T) {
  const geometry = new T.IcosahedronGeometry(1),
    { position, uv } = geometry.attributes;
  const atlas = document.createElement('canvas');
  atlas.width = 1280;
  atlas.height = 1024;
  const ink = atlas.getContext('2d'),
    angles = [];
  ink.textAlign = 'center';
  ink.font = 'bold 84px Georgia';
  for (let i = 0; i < 20; i++) {
    const x = (i % 5) * 256,
      y = Math.floor(i / 5) * 256;
    const points = [0, 1, 2].map((j) => new T.Vector3().fromBufferAttribute(position, 3 * i + j));
    angles.push(orient(T, ...points));
    const grad = ink.createLinearGradient(x, y, x + 90, y + 244);
    grad.addColorStop(0, i % 2 ? '#76f3e7' : '#42d8d6');
    grad.addColorStop(0.45, '#15677d');
    grad.addColorStop(1, '#092540');
    ink.fillStyle = grad;
    ink.fillRect(x, y, 256, 256);
    ink.beginPath();
    for (const [j, [u, v]] of [
      [8, 232],
      [248, 232],
      [128, 24],
    ].entries()) {
      ink.lineTo(x + u, y + v);
      uv.setXY(3 * i + j, (x + u) / 1280, 1 - (y + v) / 1024);
    }
    ink.closePath();
    ink.lineWidth = 9;
    ink.strokeStyle = '#ffdf92';
    ink.stroke();
    ink.fillStyle = '#fff7d6';
    ink.fillText(i + 1, x + 128, y + 192);
    if (i === 5 || i === 8) ink.fillRect(x + 108, y + 199, 40, 4);
  }
  const map = new T.CanvasTexture(atlas);
  map.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ map }));
  return { mesh, angles };
}

const dark = 0x302033,
  gold = 0xf6b555,
  cream = 0xffedbe,
  stone = 0x8785a3,
  red = 0xcd3942,
  teal = 0x15c9b4;
const xOf = (i) => (i % 5) - 2,
  zOf = (i) => Math.floor(i / 5) - 2;

// Bake the painted wood, props and all tiles into one vertex-colour mesh.
// Each triangle retains its square for direct ray picking.
function table(T, s) {
  const positions = [],
    colors = [],
    picks = [];
  const cube = new T.BoxGeometry().toNonIndexed();
  const round = new T.CylinderGeometry(0.5, 0.5, 1, 10).toNonIndexed();
  const cone = new T.ConeGeometry(0.5, 1, 8).toNonIndexed();
  let ox = 0,
    oz = 0,
    cell = -1;
  function shape(g, col, x, y, z, w, h, d) {
    const color = new T.Color(col),
      a = g.attributes.position;
    for (let j = 0; j < a.count; j++) {
      positions.push(ox + x + a.getX(j) * w, y + a.getY(j) * h, oz + z + a.getZ(j) * d);
      colors.push(color.r, color.g, color.b);
      if (j % 3 === 0) picks.push(cell);
    }
  }
  const box = (...a) => shape(cube, ...a),
    disk = (...a) => shape(round, ...a),
    cap = (...a) => shape(cone, ...a);
  for (let j = -6; j <= 6; j++) {
    box(j % 2 ? 0x623843 : 0x704038, 0, -0.57, j, 18, 0.34, 0.98);
    for (let k = 0; k < 4; k++)
      box(0x522c33, Math.sin(j + k) * 4, -0.396, j - 0.41 + k * 0.23, 3 + k, 0.015, 0.016);
  }
  box(dark, 0, -0.25, 0.38, 5.65, 0.3, 6.4);
  box(0xb5743a, 0, -0.16, 0.38, 5.56, 0.22, 6.31);
  box(0x18484e, 0, -0.03, 0.38, 5.38, 0.09, 6.12);
  for (const i of [-1, 1]) {
    box(gold, i * 2.66, 0.024, 0.39, 0.05, 0.06, 6.1);
    for (const z of [-2.6, 3.38]) disk(gold, i * 2.62, 0.05, z, 0.17, 0.08, 0.17);
    // Candles, scrolls and wax seals around the board
    for (let j = 0; j < 3; j++) {
      const x = i * (3.18 + j * 0.27),
        z = -2 + j * 0.48;
      disk(cream, x, -0.1, z, 0.34, 0.82 - j * 0.18, 0.34);
      cap(0xff9138, x, 0.48 - j * 0.09, z, 0.21, 0.36, 0.21);
    }
    box(0xe1bb7a, i * 3.8, -0.34, 1.44, 1.6, 0.04, 2.1);
    for (let n = 0; n < 6; n++) box(0x71413b, i * 3.8, -0.307, 0.62 + n * 0.21, n % 2 ? 1.1 : 0.8, 0.01, 0.04);
    disk(red, i * 3.58, -0.25, 2.12, 0.39, 0.08, 0.39);
    disk(gold, i * 3.58, -0.2, 2.12, 0.18, 0.03, 0.18);
  }
  for (let j = 0; j < 4; j++) {
    const x = (j < 2 ? -1 : 1) * (1.82 - (j % 2) * 0.69);
    const open = s.phase === 'reveal' && ['great', 'pass', 'miss', 'fumble'][j] === s.last.outcome;
    box(gold, x, 0.038, 2.98, 0.57, 0.06, 0.77);
    box(open ? cream : 0x65213e, x, 0.08, 2.98, 0.5, 0.04, 0.69);
    disk(open ? red : gold, x, 0.11, 2.98, 0.25, 0.03, 0.25);
    box(open ? cream : 0x65213e, x, 0.135, 2.98, 0.08, 0.02, 0.08);
  }
  // Gate and pennants above the far row
  box(0x453955, 0, 0.08, -2.65, 2.06, 0.3, 0.32);
  for (const i of [-1, 1]) {
    box(stone, i * 0.69, 0.45, -2.72, 0.49, 1.12, 0.54);
    cap(red, i * 0.69, 1.22, -2.72, 0.79, 0.61, 0.79);
    box(gold, i * 0.69, 1.65, -2.72, 0.04, 0.56, 0.04);
    box(red, i * 0.69 + 0.18, 1.82, -2.72, 0.38, 0.21, 0.04);
  }
  box(gold, 0, 0.84, -2.7, 1.04, 0.18, 0.3);
  for (let i = 0; i < 25; i++) {
    cell = i;
    ox = xOf(i);
    oz = zOf(i);
    const item = s.board[i],
      can = walkable(s, i);
    box(i === s.pos ? gold : can ? teal : 0x7a5845, 0, 0.072, 0, 0.975, 0.13, 0.975);
    box(i === s.pos ? 0xffdf84 : can ? 0xb2f4ce : i % 2 ? 0xd5b17a : 0xeac790, 0, 0.145, 0, 0.87, 0.04, 0.87);
    if (item === 'path' && i !== s.pos) {
      if (can) disk(0x168d85, 0, 0.17, 0, 0.16, 0.01, 0.16);
      else box(0xc39766, 0, 0.17, 0, 0.09, 0.01, 0.09);
      continue;
    }
    disk(0x966044, 0, 0.176, 0.03, 0.71, 0.018, 0.61);
    if (i === s.pos) {
      disk(0x752131, 0, 0.23, 0, 0.72, 0.1, 0.72);
      cap(red, 0, 0.53, 0, 0.69, 0.7, 0.65);
      box(dark, 0, 0.69, 0.06, 0.43, 0.37, 0.38);
      for (const k of [-1, 1]) box(cream, 0.09 * k, 0.71, 0.26, 0.055, 0.1, 0.04);
      disk(0x99273d, 0, 0.87, 0, 0.76, 0.07, 0.73);
      cap(0xe04a40, 0, 1.12, 0, 0.61, 0.49, 0.61);
      disk(gold, 0, 1.35, 0, 0.14, 0.13, 0.14);
    } else if (item === 'guard' || item === 'boss') {
      box(item === 'guard' ? dark : red, 0, 0.42, 0, 0.45, 0.47, 0.36);
      box(cream, 0, 0.79, 0, 0.59, 0.53, 0.45);
      for (const k of [-1, 1]) {
        box(dark, k * 0.14, 0.81, 0.23, 0.13, 0.17, 0.05);
        box(cream, k * 0.12, 0.52, 0.18, 0.08, 0.11, 0.12);
        if (item === 'boss') cap(gold, k * 0.24, 1.14, 0, 0.19, 0.36, 0.19);
      }
      box(dark, 0, 0.69, 0.23, 0.07, 0.07, 0.05);
    } else if (item === 'wall' || item === 'tower' || item === 'well') {
      const h = item === 'wall' ? 0.54 : item === 'tower' ? 0.89 : 0.31;
      disk(stone, 0, 0.18 + h / 2, 0, 0.71, h, 0.71);
      disk(dark, 0, 0.19 + h, 0, 0.58, 0.034, 0.58);
      for (let j = 0; j < 6; j++)
        box(
          0xb3acb4,
          Math.sin((j * Math.PI) / 3) * 0.31,
          h + 0.24,
          Math.cos((j * Math.PI) / 3) * 0.31,
          0.18,
          0.15,
          0.18,
        );
      if (item === 'tower') cap(teal, 0, 1.42, 0, 0.92, 0.64, 0.92);
      if (item === 'well') disk(teal, 0, 0.53, 0, 0.44, 0.02, 0.44);
    } else if (item === 'merchant') {
      box(0x35726b, 0, 0.41, 0, 0.47, 0.5, 0.4);
      box(0xf3ae72, 0, 0.73, 0, 0.36, 0.31, 0.34);
      cap(gold, 0, 0.96, 0, 0.85, 0.31, 0.85);
      box(cream, 0, 0.67, 0.14, 0.27, 0.21, 0.16);
    } else if (item === 'chest') {
      box(0x8e3c25, 0, 0.38, 0, 0.64, 0.37, 0.46);
      box(0xd97130, 0, 0.57, 0, 0.66, 0.15, 0.48);
      for (const k of [-1, 1]) box(gold, k * 0.19, 0.43, 0, 0.075, 0.47, 0.5);
      box(gold, 0, 0.43, 0.25, 0.13, 0.15, 0.05);
    } else if (item === 'bridge' || item === 'hatch') {
      box(dark, 0, 0.19, 0, 0.84, 0.04, 0.86);
      for (let j = -2; j <= 2; j++) box(item === 'bridge' ? 0xae5732 : stone, 0, 0.27, j * 0.17, 0.69, 0.08, 0.13);
      if (item === 'hatch') disk(gold, 0.19, 0.34, 0, 0.13, 0.07, 0.13);
    } else {
      for (let j = -1; j <= 1; j++) {
        if (item === 'fire')
          cap(j === 0 ? 0xffd038 : 0xf44827, j * 0.17, 0.48, 0, 0.32, j === 0 ? 0.76 : 0.49, 0.36);
        else disk(j === 0 ? 0x8a57cd : 0xb486dc, j * 0.2, 0.4, j * 0.13, 0.38, j === 0 ? 0.46 : 0.32, 0.41);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.userData.picks = picks;
  return g;
}

export function tabletop({ move, roll, landed, canvasAria }) {
  let board,
    dice,
    flight = null,
    press = null,
    cleanup;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function pose(ctx, face) {
    dice.mesh.quaternion.copy(ctx.camera.quaternion).multiply(dice.angles[face - 1]);
  }
  function redraw(ctx, state) {
    board.geometry.dispose();
    board.geometry = table(ctx.THREE, state);
    dice.mesh.position.set(0, 0.64, 3.17);
    dice.mesh.scale.setScalar(0.54);
    pose(ctx, state.last?.face ?? 20);
  }
  function finish(ctx) {
    const { outside, face } = flight;
    flight = null;
    redraw(ctx, ctx.game.state);
    if (!outside) pose(ctx, face);
    landed(outside);
  }
  return {
    create(ctx) {
      const { THREE: T, scene, camera, renderer } = ctx;
      scene.background = new T.Color(0x422833);
      const light = new T.DirectionalLight(0xffe7c0, 2.05);
      light.position.set(-3, 8, 4);
      scene.add(light, new T.HemisphereLight(0xfff7ed, 0xb593cb, 1.72));
      board = new T.Mesh(new T.BufferGeometry(), new T.MeshLambertMaterial({ vertexColors: true }));
      dice = die(T);
      scene.add(board, dice.mesh);
      camera.fov = 25;
      const canvas = renderer.domElement;
      canvas.setAttribute('aria-label', canvasAria);
      const release = (e) => {
        if (!press || press.id !== e.pointerId) return;
        const { x, y } = press;
        press = null;
        const dx = e.clientX - x,
          dy = y - e.clientY;
        if (dy > 18 || Math.abs(dx) > 40 || (Math.abs(dx) < 10 && Math.abs(dy) < 10))
          roll(Math.abs(dx) > canvas.clientWidth * 0.29 && Math.abs(dx) > dy);
      };
      const cancel = () => {
        press = null;
      };
      canvas.addEventListener('pointerup', release);
      canvas.addEventListener('pointercancel', cancel);
      cleanup = () => {
        canvas.removeEventListener('pointerup', release);
        canvas.removeEventListener('pointercancel', cancel);
      };
      redraw(ctx, ctx.game.state);
    },
    dispose() {
      cleanup?.();
      press = null;
      flight = null;
    },
    resize(ctx, w, h) {
      const d = 2.32 * Math.max(6.99, (6.55 * h) / w);
      ctx.camera.position.set(0, d * 0.825, d * 0.565 + 0.2);
      ctx.camera.lookAt(0, 0, 0.2);
      if (!flight) pose(ctx, ctx.game.state.last?.face ?? 20);
    },
    key(ctx, e) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        roll(false);
        return;
      }
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key];
      if (delta) {
        e.preventDefault();
        move(ctx.game.state.pos + delta);
      }
    },
    pick(ctx, hits, e) {
      if (flight) return;
      if (ctx.game.state.phase === 'throw') {
        press = { id: e.pointerId, x: e.clientX, y: e.clientY };
        ctx.renderer.domElement.setPointerCapture(e.pointerId);
      } else if (hits[0]?.object === board) move(board.geometry.userData.picks[hits[0].faceIndex]);
    },
    toss(outside, face = 20) {
      flight = { outside, face, start: performance.now() };
    },
    rebuild(ctx, state) {
      const interrupted = flight;
      flight = null;
      press = null;
      redraw(ctx, state);
      if(interrupted) landed(interrupted.outside);
    },
    onEvents(ctx, events) {
      if (!events.some((e) => e.type === 'landed')) redraw(ctx, ctx.game.state);
    },
    update(ctx) {
      if (!flight) return;
      const t = (performance.now() - flight.start) / 1000;
      const { outside, face } = flight;
      const u = Math.min(1, t / 0.86);
      if (u === 1 || reduced()) {
        finish(ctx);
        return;
      }
      const m = dice.mesh;
      // Two short bounces. The die's terminal face was already fixed on release.
      const h = u < 0.62 ? u * (0.62 - u) * 19 : (u - 0.62) * (1 - u) * 13;
      m.position.set(
        outside ? u * 5 : Math.sin(2 * Math.PI * u) * 0.46,
        0.64 + h,
        3.17 - Math.sin(Math.PI * u) * 2.75,
      );
      m.scale.setScalar(0.54 + 0.44 * Math.sin(Math.PI * u));
      pose(ctx, face);
      m.rotateX(4 * Math.PI * (1 - u) ** 2);
      m.rotateZ(2 * Math.PI * (1 - u) ** 2);
    },
  };
}
