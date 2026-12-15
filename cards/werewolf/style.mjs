export const style = `
.guild {--gold:#ffcf82;--paper:#fff0d9;--quiet:#c3b4b3;--rail:#514252;--ink:#151321;--panel:#231e2e;
  position:relative;width:100%;height:100%;overflow:auto;overscroll-behavior:contain;color:var(--paper);background:
  radial-gradient(ellipse at 25% 40%,#37273f,transparent 64%),var(--ink);
  font:15px/1.55 system-ui,sans-serif;letter-spacing:.025em;container-type:inline-size;isolation:isolate}
.guild * {box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
.guild .term {white-space:nowrap}
.guild :is(h1,h2,.eyebrow) {text-wrap:balance}
.guild :is(p,.notice) {text-wrap:pretty}
.guild:lang(en) :is(.stack p,.notice) {text-wrap:balance}
.guild:lang(ko),.guild:lang(ko) :is(h1,h2,p,button) {word-break:keep-all}
.guild:lang(ja),.guild:lang(ja) :is(h1,h2,p,button) {line-break:strict;word-break:auto-phrase}
.guild:lang(en) .person {display:grid;grid-template-columns:100px 1fr 44px;gap:8px;align-items:center;text-align:left}
.guild:lang(en) .person span {grid-column:1;grid-row:1}
.guild:lang(en) .person b {grid-column:3;grid-row:1;text-align:right;font-size:15px}
.guild:lang(en) .scores {display:grid;gap:3px}
.guild:lang(en) .track {grid-column:2;grid-row:1}
.guild:lang(en) .choices {grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr))}
.guild:lang(en) .folio .sub {letter-spacing:0}
.guild:lang(en) .mark {display:none}
.guild:lang(en) .eyebrow {letter-spacing:0}
.guild .head>div:last-child {flex:none;max-width:36%}
.guild h1,.guild h2,.guild p {margin:0}
.guild :is(h1,h2) {font-family:Georgia,serif;line-height:1.28;font-weight:800;letter-spacing:0;word-spacing:0}
.guild :is(h1,h2):lang(zh-Hant) {font-family:"Songti TC","Noto Serif TC",serif}
.guild :is(h1,h2):lang(zh-Hans) {font-family:"Songti SC","Noto Serif SC",serif}
.guild :is(h1,h2):lang(ja) {font-family:"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif}
.guild :is(h1,h2):lang(ko) {font-family:"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif}
.guild h1 {font-size:clamp(20px,5cqw,32px)}
.guild h2 {font-size:clamp(21px,5.4cqw,29px)}
.guild .folio {width:min(1140px,100%);margin:var(--hr-game-strip-h,0px) auto 0;padding:20px 24px 28px;display:grid;gap:18px}
.guild .head,.guild .row {display:flex;align-items:center;justify-content:space-between;gap:8px}
.guild .head {border-bottom:1px solid var(--rail);padding:0 0 16px}
.guild .mark {display:grid;place-items:center;flex:none;width:46px;height:46px;font-size:30px;line-height:1;color:var(--gold);border:1px solid #976857;border-radius:50%;background:#422132}
.guild .folio .sub,.guild .hint {font-size:13px;color:var(--quiet);overflow-wrap:anywhere}
.guild .sub {letter-spacing:.12em}
.guild .gold,.guild .folio .eyebrow {color:var(--gold)}
.guild .eyebrow {font-size:13px;letter-spacing:.1em;font-weight:700}
.guild .timer {font:bold 24px/1.2 ui-monospace,monospace;letter-spacing:0;white-space:nowrap;text-align:right}
.guild .spread {display:grid;grid-template-columns:minmax(0,1.55fr) minmax(330px,1fr);align-items:start;gap:24px}
.guild .board {width:100%;aspect-ratio:1;position:relative;border:2px solid #9a7254;outline:1px solid #60403e;outline-offset:3px;
  background:#100f1c;box-shadow:0 20px 54px #0004;touch-action:none}
.guild .host {position:absolute;inset:0;overflow:hidden}
.guild canvas {display:block}
.guild .side,.guild .stack,.guild .log {display:grid;gap:14px;min-width:0}
.guild .stack {gap:9px}
.guild .log {gap:10px}
.guild .fields {display:flex;flex-wrap:wrap;gap:2px 12px;margin-bottom:3px;font-size:13px;color:var(--quiet)}
.guild .fields span:first-child {font-weight:700;color:var(--gold)}
.guild p.observation {color:var(--paper)}
.guild .panel,.guild .entry {padding:18px;background:linear-gradient(120deg,#302738,var(--panel));border:1px solid var(--rail);border-radius:12px}
.guild .entry {padding:12px 14px;overflow-wrap:anywhere}
.guild .entry p {margin:4px 0;font-size:16px}
.guild .entry .hint {border-left:2px solid var(--gold);padding-left:8px}
.guild .scores {display:flex;gap:8px;align-items:flex-end}
.guild .person {flex:1;min-width:0;display:grid;text-align:center;gap:3px;font-size:14px}
.guild .person b {font-size:18px;font-variant-numeric:tabular-nums;color:var(--id)}
.guild .track {height:7px;background:repeating-linear-gradient(to right,transparent 0 calc(10% - 2px),var(--panel) calc(10% - 2px) 10%),linear-gradient(to right,var(--id) var(--score),#514a5c var(--score))}
.guild .choices {display:grid;grid-auto-columns:minmax(0,1fr);grid-auto-flow:column;gap:6px}
.guild .folio button,.guild textarea {font:inherit;color:inherit;border:1px solid #77647a;border-radius:8px;background:#30293b;padding:10px;min-height:46px;margin:0}
.guild .folio button {cursor:pointer;line-height:1.35;font-weight:650}
.guild .folio .back {width:36px;height:36px;min-height:0;padding:0;border-color:color-mix(in srgb,currentColor 35%,transparent);border-radius:10px;background:none;color:var(--gold)}
.guild .folio button:hover,.guild .folio button[aria-pressed=true] {box-shadow:inset 0 0 0 1px var(--gold);border-color:var(--gold);background:#493443}
.guild .folio button.strong {background:var(--gold);color:#2e1825;border-color:#ffdfa6;font-size:16px}
.guild .folio button.strong:hover {background:#ffe2a8}
.guild .choices button {font-size:14px;padding:6px 2px}
.guild .folio button:disabled {cursor:default;opacity:.55}
.guild :focus-visible {outline:2px solid #fff;outline-offset:2px}
.guild textarea {width:100%;resize:vertical;field-sizing:content;min-height:72px;max-height:9em;font-size:16px;background:#151421}
.guild textarea::placeholder {color:#b6acbd}
.guild .danger {color:#ff9995}
.guild .charges {font-size:13px;overflow-wrap:anywhere;color:var(--quiet)}
.guild .notice {color:#ffdfac;white-space:pre-line}
.guild:lang(en) .charges p:has(.term) {display:grid;grid-template-columns:minmax(0,1fr) max-content;gap:8px;align-items:baseline}
.guild summary {cursor:pointer;min-height:44px;line-height:1.5;padding:10px 0}
.guild .spread.stale {display:block}
.guild .spread.stale .board,.guild .spread.stale .log,.guild .spread.meeting .board {display:none}
.guild .spread:not(.meeting) .log {display:none}
.guild .legend {border-top:1px solid var(--rail);padding-top:12px}
@container (max-width:760px) {
  .guild .folio {padding:12px 14px 24px;gap:12px}
  .guild .spread {grid-template-columns:1fr;gap:16px}
  .guild .head {padding-bottom:8px}
  .guild .mark {height:34px;width:34px;font-size:24px}
  .guild .board {width:min(100%,440px);justify-self:center}
  .guild .panel {padding:12px}
  .guild .side {gap:10px}
  .guild .timer {font-size:19px}
  .guild .folio .sub {font-size:12px;letter-spacing:0}
  .guild .entry {padding:9px 12px}
  .guild .spread.meeting .log {max-height:36dvh;overflow:auto;overscroll-behavior:contain;padding-bottom:8px}
  .guild .log.more-below {mask-image:linear-gradient(#000 calc(100% - 32px),transparent)}
  .guild .person,.guild .choices button {font-size:13px}
}
`;
