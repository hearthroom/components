// Original vector portrait. The glasses, mouth and sweat change with testimony.
export function portrait(level) {
  const shaken = level === 'direct',
    nervous = level === 'graze' || shaken;
  return `<svg aria-hidden="true" viewBox="0 0 180 164" xmlns="http://www.w3.org/2000/svg" stroke="#132640" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
  <circle cx="90" cy="91" r="69" fill="#ffb953" stroke="#ffe399"/>
  <path fill="#ef7048" d="M6 166Q9 128 65 117L112 118Q162 122 178 166"/>
  <path fill="#fdf2cf" d="M14 164L26 134L73 122L90 164M164 164L150 134L104 120L87 164"/>
  <path fill="#ffb32e" d="M24 124Q68 103 142 124L127 148L94 157L53 146Z"/>
  <path fill="#fff2b4" d="M30 124Q69 132 118 119L144 125Q109 151 54 141Z"/>
  <g transform="rotate(${shaken ? 7 : nervous ? 0 : -6} 90 73)">
  <path fill="#253962" d="M47 116L24 119L32 99L9 83L29 68L13 56L38 40L28 22L64 26L76 7L100 19L140 8L133 29L164 35L146 55L162 73L144 84L152 107L120 111Z"/>
  <path fill="#ffc292" d="M47 73C15 62 23 107 48 102Q53 126 92 133Q132 127 138 98Q160 89 145 72L128 46L53 44Z"/>
  <path fill="#ffdfb8" stroke="none" d="M55 69L131 54L134 97Q132 117 97 127L64 117Z"/>
  <path fill="#385382" d="M35 88L27 65L43 41L42 30L64 32L78 12L93 25L131 16L123 32L151 38L131 48L140 67L111 49L94 71L90 48L64 67L69 49L46 65L42 86Z"/>
  <path stroke="#80b1cc" stroke-width="5" d="M49 44L65 39M79 30L88 32M103 35L119 29"/>
  <g transform="rotate(${shaken ? 12 : 0} 90 83)">
  <path d="M34 77L54 82M85 82Q93 78 102 82M135 82L145 76" fill="none"/>
  <g fill="#eafbff" fill-opacity=".56"><circle cx="69" cy="85" r="18"/><circle cx="119" cy="85" r="18"/></g>
  ${shaken ? '<path d="M63 83l12 4-12 4M125 83l-12 4 12 4" fill="none"/>' : nervous ? '<path d="M73 83v6M123 83v6"/>' : '<path d="M59 81l18 5M127 81l-17 5M70 85v3M116 85v3"/>'}
  <path stroke="white" stroke-width="3" d="M56 81l6-7M105 81l6-7"/></g>
  <path d="M94 90l-3 5 4 1" stroke="#c87455" stroke-width="2" fill="none"/>
  ${shaken ? '<path d="M77 117q13-26 33-5l-4 7z" fill="#943952"/>' : nervous ? '<path d="M81 113l6-4 8 3 8-5" fill="none"/>' : '<path d="M75 108q22 5 39-7-13 33-39 7z" fill="white" stroke-width="3"/>'}
  ${nervous ? '<path d="M38 55Q12 82 36 83Q50 81 38 55" fill="#7be6ff"/>' : '<path d="M151 46v24M140 58h22" stroke="#fff4aa"/>'}
  </g><path d="M87 139l14 9-9 15-14-15z" fill="#37d5cc"/></svg>`;
}
const ink = '#0a304a';
function path(p, d, fill, stroke = ink, width = 2) {
  const shape = new Path2D(d);
  if (fill) {
    p.fillStyle = fill;
    p.fill(shape);
  }
  if (stroke) {
    p.lineWidth = width;
    p.strokeStyle = stroke;
    p.stroke(shape);
  }
}
function disc(p, x, y, r, color, stroke) {
  p.beginPath();
  p.arc(x, y, r, 0, Math.PI * 2);
  p.fillStyle = color;
  p.fill();
  if (stroke) {
    p.strokeStyle = stroke;
    p.lineWidth = 1.6;
    p.stroke();
  }
}
function symbol(p, o) {
  if (o.kind === 'shield') {
    path(p, 'M-30 -11L0 -17 30 -11 20 11 0 22 -20 11Z', '#8fb6cc');
    path(p, 'M0 -14L25 -9 16 9 0 18Z', '#46708a', null);
    path(p, 'M0 -10L8 0 0 10 -8 0Z', '#ecfafc');
  } else if (o.kind === 'cup') {
    path(p, 'M-11 -10Q-26 -14 -14 0L0 6 15 0Q25 -14 11 -10M0 2V12M-10 14H10', null, '#ffad45', 5);
    path(p, 'M-13 -14H13Q12 6 0 7Q-12 6 -13 -14Z', '#f69939');
    path(p, 'M-10 -11H8M-7 -7L-5 -2', null, '#fff0a6', 3);
  } else if (o.kind === 'gold' || o.kind === 'clue') {
    path(p, 'M-16 -9L10 -16L16 9 -10 16Z', '#fff2c4');
    path(p, 'M-9 -5L6 -9M-7 0L1 -2', null, '#806039');
    disc(p, 7, 6, 6, o.kind === 'gold' ? '#f16b45' : '#12bfa7', ink);
  } else {
    p.rotate(-0.35);
    const i = o.icon;
    if (i === 'boot') {
      path(p, 'M-9 -15H5V2L15 6V13H-10Z', '#b67c5e');
      path(p, 'M-9 -10H5M-9 9H12', null, '#ffe0a4');
    } else if (i === 'purse') {
      path(p, 'M-5 -7L-8 -15H8L5 -7C26 18 -23 18 -5 -7Z', '#df9460');
      path(p, 'M-6 -7H6', null, '#ffe098', 3);
    } else if (i === 'bell') {
      disc(p, 0, 10, 4, '#ffae23', ink);
      path(p, 'M-14 7Q-10 3 -10 -5Q0 -22 10 -5Q10 3 14 7Z', '#ffd563');
    } else if (i === 'spoon') {
      path(p, 'M-10 13L6 -6', null, '#e1a260', 5);
      disc(p, 7, -8, 7, '#ffe0a4', ink);
    } else if (i === 'leaf') {
      path(p, 'M-9 11Q-15 -10 15 -17L12 -2 5 0 10 2Q4 10 -9 11Z', '#deffdd');
      path(p, 'M-14 16L9 -10', null, ink);
    } else if (i === 'glove') {
      path(
        p,
        'M-10 13L-14 -1Q-19 -14 -9 -5L-8 -14Q-6 -20 -3 -12Q1 -21 3 -12Q10 -18 9 -8L13 -9 11 6 7 14Z',
        '#ffb164',
      );
      path(p, 'M-11 9H9V15H-11Z', '#fffad3');
    } else if (i === 'pot') {
      path(p, 'M-15 -5H15L11 11H-11ZM-6 -10H6M-19 -2H-15M15 -2H19', '#92d7e7');
      path(p, 'M-11 0H1', null, 'white');
    } else if (i === 'card') {
      path(p, 'M-11 -15H11V15H-11Z', '#fff9d9');
      path(p, 'M0 -9L7 0 0 9 -7 0Z', '#f86252');
    } else if (i === 'glass' || i === 'rock') {
      path(p, 'M-16 -4L-2 -16 13 -10 16 3 4 14 -14 9Z', i === 'rock' ? '#8f94bd' : '#a5efff');
      path(p, 'M-13 -3L1 0 12 -9M1 0L6 12', null, ink);
    } else if (i === 'cloth') {
      path(p, 'M-10 -14L11 -10 16 10 6 7 3 14 -15 8Z', '#ff8166');
      path(p, 'M-9 -7L7 -4M-10 -2L6 1', null, '#ffe29b');
    } else {
      disc(p, 0, 0, 14, '#ffc069', ink);
      path(p, 'M-10 2Q-5 -13 5 -7T4 6Q-5 9 -3 0L2 -1', null, '#a34e42', 3);
    }
  }
}
function bubble(p, o, x, y, label) {
  p.save();
  p.translate(x, y);
  const gold = o.kind === 'gold',
    clue = o.kind === 'clue';
  const rim = gold ? '#ffdc5c' : clue ? '#77ffe2' : '#9feefa';
  if (gold || clue) {
    p.shadowColor = rim;
    p.shadowBlur = 18;
  }
  if (o.kind !== 'shield') {
    disc(p, 0, 0, o.r, gold ? '#cb8228' : clue ? '#138e89' : '#164f68ca', o.kind === 'cup' ? '#ffc464' : rim);
    path(p, 'M-16 -10Q-13 -17 -6 -18', null, '#e8ffff', 3);
  }
  p.shadowBlur = 0;
  p.save();
  symbol(p, o);
  p.restore();
  if (label) {
    p.font = 'bold 13px system-ui,sans-serif';
    p.textAlign = 'center';
    const limit = o.kind === 'gold' ? 154 : o.kind === 'clue' ? 132 : o.kind === 'cup' ? 79 : 102;
    const w = Math.min(limit, p.measureText(o.name).width + 12);
    p.translate(Math.max(w / 2 + 2 - x, Math.min(0, 398 - w / 2 - x)), 0);
    p.fillStyle = '#06243dda';
    p.beginPath();
    p.roundRect(-w / 2, 24, w, 20, 9);
    p.fill();
    p.fillStyle = gold || o.kind === 'cup' ? '#ffdf8e' : '#effffd';
    p.fillText(o.name, 0, 39, w - 8);
  }
  p.restore();
}
export function paint(p, objects, ms, hook, carried, reduce) {
  const t = reduce ? 0 : ms / 1000;
  const water = p.createLinearGradient(0, 0, 0, 340);
  water.addColorStop(0, '#20a6b6');
  water.addColorStop(0.42, '#106485');
  water.addColorStop(1, '#082542');
  p.fillStyle = water;
  p.fillRect(0, 0, 400, 340);
  p.lineCap = 'round';
  p.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    p.save();
    p.translate(i * 92 + 8 * Math.sin(i + t), 0);
    path(p, 'M0 0H48L-90 306L-110 310Z', '#baf9f914', null);
    p.restore();
  }
  for (let i = 0; i < 40; i++) {
    const y = (i * 93 + 340 - ((t * ((i % 5) + 3)) % 340)) % 340;
    disc(p, (i * 157) % 400, y, 1 + (i % 3), '#9bf4ee40');
  }
  for (let i = 0; i < 17; i++) {
    p.save();
    p.translate(i * 26, 350);
    p.scale(1, 0.4 + ((i * 7) % 11) / 13);
    path(p, 'M0 0Q-28 -44 -4 -75Q-10 -25 12 -19L20 -50Q29 -16 6 0', '#06304b', null);
    p.restore();
  }
  for (let i = 0; i < 13; i++) {
    p.save();
    p.translate(i * 35 + Math.sin(i + t) * 4, 4 + (i % 3) * 3);
    path(p, 'M-12 0Q-6 3 11 0', null, '#9af2deaa', 3);
    p.restore();
  }
  for (const o of objects) bubble(p, o, o.x, o.y, true);
  p.save();
  p.translate(200, 19);
  const a = Math.atan2(200 - hook.x, hook.y - 19);
  const d = Math.hypot(hook.x - 200, hook.y - 19);
  p.rotate(a);
  p.setLineDash([3, 8]);
  path(p, 'M0 10V365', null, '#c1fffb70', 1.6);
  p.setLineDash([]);
  path(p, 'M0 0V' + d, null, ink, 5);
  path(p, 'M0 0V' + d, null, '#ffe79c', 2.4);
  p.translate(0, d);
  path(p, 'M0 -7V4C0 19 20 14 13 0L10 5', null, ink, 8);
  path(p, 'M0 -7V4C0 19 20 14 13 0L10 5', null, '#ffcf62', 4);
  disc(p, 0, -6, 5, '#f46747', ink);
  p.restore();
  disc(p, 200, 19, 13, '#ffc16b', ink);
  disc(p, 200, 19, 6, ink);
  if (carried) bubble(p, carried, hook.x, hook.y + 9, false);
}
