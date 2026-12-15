export default `.salvage {
  --night:#0a2036;--ink:#142a40;--paper:#fff2d7;--gold:#ffd074;--mist:#b8d4de;--mint:#80f2d8;
  --hr-game-strip-top:calc(max(10px,env(safe-area-inset-top)) + var(--salvage-mast-h,44px));
  position:relative;height:100%;width:100%;overflow:auto;color:#fff9ec;background:
  radial-gradient(ellipse at 14% 25%,#1b5361,transparent 50%),radial-gradient(ellipse at 93% 92%,#16475c,transparent 54%),var(--night);
  font:500 16px/1.45 system-ui,sans-serif;overflow-wrap:anywhere;
  padding: max(10px,env(safe-area-inset-top)) 14px max(14px,env(safe-area-inset-bottom));
}
.salvage,.salvage *{box-sizing:border-box}
.salvage :where(.sheet) :is(button,textarea){font:inherit;border-radius:14px;border:1px solid #6998a9;background:#153c51;color:#fff;padding:10px 14px;min-height:46px}
.salvage :where(.sheet) button{cursor:pointer;font-weight:750;touch-action:manipulation}
.salvage :where(.sheet) button:active{transform:translateY(2px)}
.salvage :where(.sheet) button:disabled{opacity:.64;cursor:default}
.salvage :where(.sheet) button[aria-pressed=true]{color:var(--mint);background:#154c51;border-color:var(--mint)}
.salvage :where(.sheet) button.main{color:var(--ink);font-size:18px;background:var(--gold);border-color:#ffe6ae;box-shadow:0 4px 0 #b76b35}
.salvage :where(.sheet) :focus-visible{outline:3px solid white;outline-offset:3px}
.salvage .sheet{margin:auto;display:grid;max-width:514px;gap:12px;align-content:center;min-height:100%}
.salvage .mast,.salvage .row,.salvage .talk{display:flex;align-items:center;gap:10px;justify-content:space-between}
.salvage .mast{min-height:44px;font-size:13px;color:var(--mist);font-weight:700;letter-spacing:.06em}
/* Let the restore strip wrap without obscuring the case or the hero's dialogue. */
.salvage:has(> [data-barrier="restore-hint"]){display:flex;flex-direction:column;padding-top:0}
.salvage > [data-barrier="restore-hint"]{position:relative;order:-1;margin-inline:-14px}
.salvage:has(> [data-barrier="restore-hint"]) .sheet{min-height:0;flex:1 0 auto;width:100%;margin-top:calc(var(--hr-game-strip-top) + 12px)}
.salvage:has(> [data-barrier="restore-hint"]) .mast{position:absolute;top:max(10px,env(safe-area-inset-top));left:14px;right:14px;max-width:970px;margin:auto}
.salvage .mast>:last-child{white-space:nowrap;letter-spacing:normal}
.salvage .mast .brand{flex:1 1 auto;min-width:0}
.salvage :where(.sheet) .mast .back{width:36px;min-height:36px;height:36px;padding:0;border-radius:10px;border-color:color-mix(in srgb,currentColor 35%,transparent);background:none;color:var(--gold)}
.salvage:is(:lang(en),:lang(ja)) .brand{font-size:clamp(15px,4vw,19px);letter-spacing:normal;text-wrap:balance}
.salvage:lang(ja) .brand{line-break:strict;word-break:auto-phrase}
.salvage .brand{font-size:19px;font-weight:950;color:var(--gold);letter-spacing:.05em}
.salvage .talk{background:linear-gradient(105deg,#123547,#235167);border-radius:20px;overflow:hidden;position:relative;padding:12px 12px 12px 0;min-height:124px}
.salvage .face{width:34%;max-width:190px;flex:none;align-self:end;margin:0 -5px -13px -3px}
.salvage svg{display:block;width:100%}
.salvage .bubble{text-wrap:balance;position:relative;background:var(--paper);color:var(--ink);border-radius:15px 15px 15px 3px;font-weight:700;padding:11px 13px;flex:1}
.salvage .bubble:before{content:'';position:absolute;bottom:0;left:-10px;border:6px solid transparent;border-right-color:var(--paper);border-bottom-color:var(--paper)}
.salvage .who{display:block;font-size:12px;color:#914527;margin-bottom:3px;font-weight:850;letter-spacing:.09em}
.salvage .sea{position:relative;overflow:hidden;aspect-ratio:400/340;border-radius:20px;border:2px solid #51b5b6;box-shadow:0 5px 0 #052033;touch-action:none}
.salvage .sea canvas{display:block;width:100%;height:100%}
.salvage .loading{position:absolute;inset:0;display:grid;place-items:center;color:var(--mint);background:#103348}
.salvage .floor{position:absolute;inset:0}
.salvage .clock,.salvage .turn{position:absolute;top:10px;left:10px;padding:4px 11px;border-radius:14px;background:#052841e6;font-weight:800;font-size:14px;font-variant-numeric:tabular-nums;pointer-events:none}
.salvage .clock{left:auto;right:10px;color:var(--gold)}
.salvage .stack{display:grid;gap:12px;align-content:center}
.salvage .row>*{flex:1}
.salvage .row>.evidence{flex:none;max-width:100%;border:1px solid var(--mint);border-radius:1em;color:var(--mint);padding:2px 12px;font-weight:700}
.salvage .note{font-size:14px;color:var(--mist)}
.salvage .sheet > .note[role=status]{text-wrap:balance}
.salvage .saving{color:var(--gold);font-weight:700}
.salvage .bag,.salvage .kicker{color:var(--mint);font-weight:750;font-size:14px}
.salvage .panel{background:#103348;padding:16px;border-radius:18px;display:grid;gap:12px}
.salvage .title{font-weight:900;font-size:23px;line-height:1.26}
.salvage :where(.sheet) textarea{width:100%;resize:vertical;background:#092238;min-height:82px}
.salvage :where(.sheet) textarea::placeholder{color:var(--mist)}
.salvage .verdict{display:grid;gap:12px;padding:20px;color:var(--ink);background:var(--paper);border-radius:18px;box-shadow:0 6px #d19755}
.salvage .stamp{transform:rotate(-5deg);border:3px double currentColor;color:#a23828;border-radius:9px;font-size:19px;padding:4px 6px;font-weight:900;white-space:nowrap;flex:none}
.salvage .marks{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center}
.salvage .marks div{background:#f8dfb9;border-radius:10px;font-weight:800;padding:10px 3px;font-size:14px}
.salvage .marks b{display:block;font-size:12px;color:#744028}
.salvage .truth{font-size:18px;font-weight:800;padding-top:12px;border-top:1px dashed #af8453}
.salvage [hidden]{display:none}
@media(min-width:860px){
 .salvage .sheet.fishing{grid-template-columns: minmax(300px,360px) minmax(416px,580px);max-width:970px;gap:20px 26px}
 .salvage .fishing .mast{grid-column:1/-1}
 .salvage .fishing .saving{grid-column:1/-1}
 .salvage .fishing .sea{grid-column:2;grid-row:2/4;align-self:center}
 .salvage .fishing:has(.saving:not([hidden])) .sea{grid-row:3/5}
 .salvage .fishing .talk{min-height:184px;align-self:end}
 .salvage .fishing .stack{align-self:start}
 .salvage .fishing .face{width:44%}
}
@media(max-height:730px) and (max-width:859px){
 .salvage .sheet,.salvage .stack{gap:8px}
 .salvage .sheet.fishing{max-width:min(100%,max(300px,54dvh))}
 .salvage .talk{min-height:95px;padding:8px 8px 8px 0;font-size:14px}
 .salvage .face{max-width:108px}
 .salvage .bubble{padding:8px}
}
.salvage .row>*{min-width:0}
.salvage .stamp{white-space:normal;max-width:40%;text-align:center}
.salvage:lang(ko){word-break:keep-all}
.salvage:lang(ja){word-break:auto-phrase}
.salvage:lang(en) .bubble{font-size:15px}
.salvage .sheet,.salvage .panel,.salvage .stack{grid-template-columns:minmax(0,1fr)}
@media(prefers-reduced-motion:reduce){.salvage :where(.sheet) button:active{transform:none}}

`;
