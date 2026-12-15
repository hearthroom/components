export default `.trpg {
  --night:#16252e; --jade:#75efce; --edge:#a4754c; --paper:#fff2cf; --ink:#352420;
  position:relative; box-sizing:border-box; height:100%; width:100%; overflow:auto; overscroll-behavior:contain;
  color:var(--paper);background:radial-gradient(ellipse at center,#50403b,#17222b 80%);
  font:15px/1.42 system-ui,sans-serif; color-scheme:dark;
  padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
}
.trpg * {box-sizing:border-box;overflow-wrap:anywhere}
.trpg :lang(ko) {word-break:keep-all}
.trpg :lang(ja) {word-break:auto-phrase}
.trpg:lang(ko) header b {display:block}
.trpg:lang(ko) header b,.trpg:lang(ko) .say,.trpg:lang(ja) .say {text-wrap:balance}
.trpg .hearts,.trpg .rules {flex:none;white-space:nowrap}
.trpg header .back {width:44px;padding:0}
.trpg:lang(ja) header b {line-break:strict;word-break:auto-phrase}
.trpg .strip button {white-space:nowrap}
.trpg [hidden],.trpg:has(.hr-game-barrier--site) .sheet {display:none}
.trpg :focus-visible {outline:3px solid #32bfa8; outline-offset:-3px}
.trpg button,.trpg textarea {font:inherit;border-radius:9px;min-height:44px;border:1px solid #ad895a;padding:6px 9px;color:inherit;background:transparent}
.trpg button {font-weight:650;cursor:pointer}
.trpg button:disabled {cursor:default}
.trpg button:not(:disabled):active {transform:translateY(1px)}
.trpg .sheet {height:100%;min-height:595px;margin:auto;max-width:665px;display:grid;grid-template-rows:auto minmax(258px,1fr) auto auto}
.trpg[data-game-strip="shown"] header {margin-bottom:var(--hr-game-strip-h)}
.trpg .hr-game-resume--hint {max-width:665px;margin-inline:auto}
.trpg header {display:flex;align-items:center;gap:12px;padding:10px 14px;background:var(--night);border-bottom:2px solid var(--edge)}
.trpg header b {color:#ffda90;font: bold 19px/1.4 Georgia,serif;letter-spacing:1px}
.trpg header small {display:block;font-size:13px}
.trpg .hearts {color:#ff9188;font-size:20px;margin-left:auto;letter-spacing:2px}
.trpg .view {position:relative;isolation:isolate;overflow:hidden;background:#502e32}
.trpg .playfield {position:absolute;inset:0}
.trpg .hint {padding:8px 10px;text-align:center;font-size:14px;color:var(--jade);background:var(--night);border-top:1px solid var(--edge)}
.trpg .panel {position:relative;color:var(--ink);padding:12px 16px;background:linear-gradient(115deg,#eed29e,var(--paper) 47%,#f4dbad);border-top:3px double #916434}
.trpg .voice {display:flex;align-items:center;gap:10px;min-height:62px;margin-bottom:6px}
.trpg .summary {display:flex;flex-wrap:wrap;gap:2px 14px}
.trpg .summary span {white-space:nowrap}
.trpg .voice svg {flex:none;width:60px;height:60px}
.trpg .voice b {display:block;letter-spacing:2px;color:#82402e;font-size:13px}
.trpg .say {font-size:16px;font-family:serif;font-weight:700;overflow-wrap:anywhere}
.trpg .strip {display:flex;align-items:center;gap:6px;margin:7px 0;font-size:14px;flex-wrap:wrap}
.trpg .strip button {flex:1 1 auto;background:#fff4d6;box-shadow:0 2px #c79466}
.trpg button[aria-pressed=true] {background:#126257;color:white;border-color:#126257;box-shadow:0 2px #003931}
.trpg textarea {display:block;resize:none;field-sizing:content;max-height:110px;width:100%;background:#fffbeb;min-height:44px;font-size:16px}
.trpg textarea::placeholder {color:#74604e}
.trpg .primary {width:100%;margin-top:9px;min-height:46px;background:#126257;color:white;box-shadow:0 3px #103d39;border-color:#103d39;font-weight:bold;font-size:16px}
.trpg .primary:disabled,.trpg .abandon:disabled {color:#f6f1dd;background:#55534a;border-color:#454437;box-shadow:none}
.trpg .secondary,.trpg .finish,.trpg .abandon {font-size:14px;min-height:44px}
.trpg .finish,.trpg .abandon {margin-top:8px;width:100%}
.trpg .pricing {font-size:13px;color:#674325}
.trpg .ledger,.trpg .peek {white-space:pre-line;overflow-wrap:anywhere;font-size:14px;margin-top:7px}
.trpg .ledger:empty,.trpg .peek:empty {display:none}
.trpg .ledger,.trpg .checkHint {margin-top:7px;font-size:13px;color:#674325}
.trpg .help {padding:14px;background:var(--night);line-height:1.65}
.trpg .help p {margin:0 0 8px}
.trpg .busy svg {animation:trpg-worry .5s alternate infinite}
@keyframes trpg-worry {to{transform:rotate(-7deg) translateY(-2px)}}
@media (min-width:860px) and (min-height:530px) {
  .trpg {display:grid;place-items:center;padding:20px}
  .trpg .sheet {width:100%;height:min(100%,850px);max-width:1320px;min-height:480px;
    grid-template-columns:minmax(0,1.7fr) minmax(335px,1fr);grid-template-rows:auto minmax(0,1fr) auto;
    border:2px solid var(--edge);border-radius:18px;overflow:hidden;box-shadow:0 16px 36px #08050780}
  .trpg header {grid-column:1/3}
  .trpg .hr-game-resume--hint {max-width:min(1316px,100% - 44px)}
  .trpg .panel {grid-area:2/2/4/3;overflow:auto;display:flex;flex-direction:column;justify-content:safe center;padding:clamp(15px,2vw,36px);border:0}
  .trpg .hint {grid-area:3/1;padding:14px}
  .trpg .voice {align-items:start;flex-direction:column;margin-bottom:18px}
  .trpg .voice svg {width:100px;height:100px}
  .trpg .say {font-size:21px;line-height:1.6}
  .trpg .strip {margin:14px 0}
  .trpg .primary {min-height:52px;margin-top:16px}
  .trpg .help {grid-column:1/3;max-height:180px;overflow:auto}
}
@media(max-width:480px) {
  /* Phone: the hearts join the status line so the title keeps the width the back button took. */
  .trpg header {display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;column-gap:10px;row-gap:2px}
  .trpg header>div {display:contents}
  .trpg header .back {grid-row:1/3}
  .trpg header b {grid-column:2/4;grid-row:1}
  .trpg header small {grid-column:2;grid-row:2;align-self:center}
  .trpg header .hearts {grid-column:3;grid-row:2;align-self:center}
  .trpg header .rules {grid-column:4;grid-row:1/3}
  .trpg:lang(en) header b {display:block;font-size:16px;letter-spacing:normal;text-wrap:balance}
}
@media(max-width:375px),(max-height:720px) {
  .trpg header {padding:5px 8px;gap:5px}
  .trpg header b {font-size:16px}
  .trpg .panel {padding:8px 10px 11px}
  .trpg .voice svg {width:46px;height:46px}
  .trpg .voice {min-height:48px}
  .trpg .say {font-size:14px}
  .trpg .strip {gap:4px;font-size:13px}
  .trpg .strip button {padding:5px}
}
@media(prefers-reduced-motion:reduce){.trpg .busy svg {animation:none}}
`;
