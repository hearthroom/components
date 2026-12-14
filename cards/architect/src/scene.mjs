import { model } from './model.mjs';
const keys = { ArrowUp: 'flip', ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'near', ' ': 'away' };
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => x * x * (3 - 2 * x);
function orientation(T, basis) {
  const axis = (n) => [1, 2, 3].map((i) => (Math.abs(n) === i ? Math.sign(n) : 0));
  return new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().set(...axis(basis[0]), 0, ...axis(basis[1]), 0, ...axis(basis[2]), 0, 0, 0, 0, 1),
  );
}
function note(listener, hz, end, volume) {
  const ac = listener.context;
  if (ac.state !== 'running') return;
  const sound = ac.createOscillator(),
    gain = ac.createGain(),
    now = ac.currentTime;
  sound.type = 'triangle';
  sound.frequency.setValueAtTime(hz, now);
  sound.frequency.exponentialRampToValueAtTime(end, now + 0.13);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
  sound.connect(gain);
  gain.connect(listener.gain);
  sound.start();
  sound.stop(now + 0.25);
  sound.onended = () => {
    sound.disconnect();
    gain.disconnect();
  };
}
export function dungeonScene(move, settled) {
  let board,
    anim,
    release,
    listener,
    down,
    clock = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function rebuild(ctx, s) {
    const interrupted = !!anim;
    board?.dispose();
    anim = undefined;
    board = model(ctx.THREE, s);
    ctx.scene.add(board.root);
    board.root.quaternion.copy(orientation(ctx.THREE, s.basis));
    face(ctx);
    if (interrupted) settled();
  }
  function face(ctx) {
    // Keep the avatar and door readable after turning the room away.
    const inverse = board.root.quaternion.clone().invert();
    for (const obj of [board.hero, board.door, board.lock, board.portal, board.speaker])
      obj.quaternion.copy(inverse);
    const view = ctx.camera.position.clone().normalize().applyQuaternion(inverse);
    for (const wall of board.walls) {
      const delta = wall.position.clone().sub(board.hero.position);
      const ahead = delta.dot(view);
      const blocked = ahead > 0 && delta.addScaledVector(view, -ahead).length() < 0.85;
      wall.scale.setScalar(blocked ? 0.19 : 1);
    }
  }
  function activate() {
    const ac = listener?.context;
    if (ac && ['suspended', 'interrupted'].includes(ac.state)) ac.resume().catch(() => {});
  }
  return {
    activate,
    get moving() {
      return !!anim;
    },
    create(ctx) {
      const { THREE: T, scene, renderer, camera } = ctx;
      listener = ctx.listener;
      renderer.setClearColor(0, 0);
      camera.fov = 34;
      scene.add(new T.HemisphereLight(0xffedff, 0xb78bfe, 1.73));
      const key = new T.DirectionalLight(0xffedcf, 2.24);
      key.position.set(4, 7, 5);
      scene.add(key);
      const rim = new T.DirectionalLight(0x87caff, 2.6);
      rim.position.set(-5, 2, -4);
      scene.add(rim);
      const canvas = renderer.domElement;
      const start = (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        down = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        canvas.focus({ preventScroll: true });
      };
      const stop = (e) => {
        if (!down || down.id !== e.pointerId) return;
        const x = e.clientX - down.x,
          y = e.clientY - down.y;
        down = null;
        if (Math.max(Math.abs(x), Math.abs(y)) < 23) return;
        move(Math.abs(y) > Math.abs(x) ? (y < 0 ? 'flip' : 'near') : x < 0 ? 'left' : 'right');
      };
      const cancel = () => {
        down = null;
      };
      canvas.addEventListener('pointerdown', start);
      canvas.addEventListener('pointerup', stop);
      canvas.addEventListener('pointercancel', cancel);
      release = () => {
        cancel();
        canvas.removeEventListener('pointerdown', start);
        canvas.removeEventListener('pointerup', stop);
        canvas.removeEventListener('pointercancel', cancel);
      };
      rebuild(ctx, ctx.game.state);
    },
    resize(ctx, w, h) {
      const c = ctx.camera;
      c.position
        .set(0.47, 0.38, 1)
        .normalize()
        .multiplyScalar(11.4 * Math.max(1, h / w));
      c.lookAt(0, 0, 0);
      face(ctx);
    },
    key(ctx, e) {
      if (Object.hasOwn(keys, e.key)) {
        e.preventDefault();
        move(keys[e.key]);
      }
    },
    onEvents(ctx, events) {
      for (const e of events) {
        if (e.type === 'entered') {
          rebuild(ctx, ctx.game.state);
          return;
        }
        if (e.type !== 'tilted') continue;
        const s = ctx.game.state,
          paths = {};
        for (const [key, positions] of Object.entries(e.paths)) {
          if (positions.length) paths[key] = [board[key].position.clone(), ...positions.map(board.vec)];
        }
        anim = {
          age: 0,
          paths,
          start: board.root.quaternion.clone(),
          end: orientation(ctx.THREE, s.basis),
          board: s.board,
        };
        note(listener, 230, 76, 0.13);
      }
    },
    update(ctx, dt) {
      clock += dt;
      if (!reduce.matches) {
        board.lamp.scale.setScalar(0.74 + 0.29 * Math.sin(clock * 5));
        board.root.position.y = 0.035 * Math.sin(clock * 1.6);
        for (const p of board.coins) p.rotation.y = clock * 1.4;
      }
      if (!anim) return;
      anim.age += dt;
      const t = reduce.matches ? 1 : anim.age;
      board.root.quaternion.slerpQuaternions(anim.start, anim.end, ease(clamp(t / 0.32)));
      const fall = clamp((t - 0.23) / 0.28);
      for (const [k, points] of Object.entries(anim.paths)) {
        const progress = fall * fall * (points.length - 1),
          i = Math.min(Math.floor(progress), points.length - 2);
        const a = points[i],
          b = points[i + 1],
          u = progress - i;
        board[k].position.lerpVectors(a, b, a.distanceToSquared(b) > 1.1 ? Math.round(u) : u);
      }
      face(ctx);
      if (fall === 1) {
        const hit = anim.board.hit && board.speaker.visible;
        board.sync(anim.board);
        anim = null;
        face(ctx);
        note(listener, hit ? 140 : 340, hit ? 34 : 520, hit ? 0.3 : 0.11);
        settled();
      }
    },
    rebuild,
    dispose() {
      release?.();
      board?.dispose();
      board = anim = listener = undefined;
    },
  };
}
