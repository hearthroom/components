export const css = `
#inversion{display:flex;flex-direction:column;--ink:#1d1636;--paper:#fff1cd;--gold:#ffcf78;--mint:#8bffe0;position:relative;isolation:isolate;width:100%;height:100%;overflow:hidden;background:radial-gradient(ellipse at 48% 42%,#563983 0%,#342150 34%,#19142f 69%,#100e21);color:var(--paper);font:15px/1.45 system-ui,sans-serif;outline:none;color-scheme:dark;container-type:size}
#inversion *{box-sizing:border-box}
#inversion [hidden]{display:none!important}
#inversion :where(.world,.overlay) button,#inversion textarea,.inv-return{font:inherit;color:inherit;touch-action:manipulation}
#inversion :where(.world,.overlay) button,.inv-return{cursor:pointer;border:1px solid #ac92db61;background:#34284e;border-radius:12px;min-height:44px;padding:6px 10px;font-weight:650}
#inversion :where(.world,.overlay) button:hover{background:#513e70}
#inversion :where(.world,.overlay) button:active{transform:translateY(1px)}
#inversion :where(.world,.overlay) button:disabled{opacity:.57;cursor:default}
#inversion :not(.hr-game-barrier *):focus-visible{outline:3px solid var(--mint);outline-offset:2px}
/* Keep the strip in flow so wrapping, rotation and the failure notice resize the room. */
#inversion [data-barrier="restore-hint"]{position:relative;order:-1}
#inversion:has(.overlay:not([hidden])) [data-barrier="restore-hint"]{display:none}
#inversion .world{position:relative;flex:1;min-height:0;width:100%;display:flex;flex-direction:column;margin:auto;max-width:820px;padding:clamp(8px,2cqh,24px) clamp(10px,3.5cqw,26px);gap:9px;overflow:auto}
#inversion .sky{position:absolute;inset:19% 0 25%;overflow:hidden;pointer-events:none}
#inversion .sky i{position:absolute;background:#ffe0a6;border-radius:50%;box-shadow:0 0 9px #f1c779;opacity:.55}
#inversion .sky .star{clip-path:polygon(50% 0,62% 39%,100% 50%,62% 60%,50% 100%,38% 60%,0 50%,38% 39%);opacity:.8}
#inversion header,#inversion .row{display:flex;align-items:center;gap:7px}
#inversion header{justify-content:space-between}
#inversion header .row{flex:none}
#inversion .end{font-size:14px;min-width:44px;padding:5px 7px;color:var(--gold)}
#inversion header b{text-wrap:balance;font:900 clamp(17px,4.5cqw,25px)/1.35 Georgia,serif;letter-spacing:.04em}
#inversion .label{font-size:13px;color:var(--gold);font-weight:700;letter-spacing:.05em}
#inversion .ico{width:44px;padding:4px;border-radius:50%;color:#ffe2aa;background:#211b36b0}
#inversion header b{flex:1 1 auto;min-width:0}
#inversion:lang(ja) header b{line-break:strict;word-break:auto-phrase}
#inversion .overlay>.back{position:absolute;top:14px;left:14px;z-index:1}
#inversion .overlay:has(>.back){padding-top:66px}
#inversion svg{vertical-align:middle;max-width:100%}
#inversion .info{justify-content:space-between;font-size:13px;color:#e1d6ff;flex-wrap:wrap}
#inversion .info strong{color:var(--gold)}
#inversion .view{position:relative;flex:1;min-height:160px}
#inversion .host{position:absolute;inset:0}
#inversion canvas:focus{outline:none}
#inversion .voice{display:flex;align-items:center;gap:12px;border-radius:18px;background:linear-gradient(118deg,#422d54,#2b2143);border:1px solid #aa7ea478;box-shadow:0 5px 0 #100d2455;padding:10px 13px;min-height:92px;overflow-wrap:anywhere}
#inversion .face{width:62px;flex:none}
#inversion .ribbon>span,#inversion .words{text-wrap:balance;word-break:normal}
#inversion:lang(ko) :is(.words,.ribbon>span,.line,.record){word-break:keep-all;overflow-wrap:anywhere}
#inversion:lang(ja){line-break:strict}
#inversion:is(:lang(ja),:lang(ko)) :is(header b,h2,.label,.hint){letter-spacing:0}
#inversion .voice .words{font-size:clamp(15px,2cqh,18px);line-height:1.45}
#inversion .voice.hit .words{font-size:14px;color:#edc5de}
#inversion .ribbon{display:flex;align-items:center;justify-content:space-between;gap:12px;overflow-wrap:anywhere;font-size:14px}
#inversion :is(.ribbon>span,.sheet .line):has(.fact){display:flex;flex-wrap:wrap;align-items:baseline;min-width:0}
#inversion .fact{max-width:100%;text-wrap:wrap}
#inversion .fact.broken{color:#ffb18d;font-weight:700}
#inversion .quoted{display:inline-block;max-width:100%;word-break:keep-all;overflow-wrap:anywhere;text-wrap:balance}
#inversion:lang(ja) .quoted{word-break:auto-phrase}
#inversion .seal span{text-wrap:balance}
#inversion .seal{color:#ffd39c;display:flex;gap:7px;align-items:center;flex:none;max-width:50%;font-size:13px}
#inversion .seal svg{flex:none}
#inversion .hint{text-align:center;color:var(--mint);font-size:14px;font-weight:650;letter-spacing:.03em}
#inversion .controls{display:grid;grid-template-columns:1fr 1fr 1.34fr 1fr 1fr;gap:6px}
#inversion .controls button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:14px;padding:6px 1px;box-shadow:inset 0 -3px 0 #130f244d}
#inversion .primary{background:linear-gradient(#ffdc86,#ffad49);color:#30192c;border-color:#ffe9aa;box-shadow:inset 0 -3px 0 #bc652b55;font-weight:800}
#inversion .primary:hover{background:#ffe4a1}
#inversion .help{position:absolute;right:0;bottom:0;color:var(--gold);background:#332343f5}
#inversion .overlay{position:absolute;inset:0;display:flex;overflow:auto;padding:14px;background:#130c25cc;backdrop-filter:blur(6px)}
#inversion .sheet{margin:auto;display:grid;gap:13px;background:linear-gradient(145deg,#412e59,#221931);border:1px solid #ce98a6;border-radius:22px;padding:clamp(15px,4cqw,28px);width:min(100%,510px);overflow-wrap:anywhere;box-shadow:0 18px 80px #08051699}
#inversion .sheet h2{margin:0;font-size:23px;letter-spacing:.02em}
#inversion .sheet .line{white-space:pre-line;color:#f1e5ff}
#inversion .sheet textarea{resize:vertical;width:100%;font-size:16px;padding:12px;border-radius:12px;background:#171328;border:1px solid #9381b5}
#inversion .sheet .choices{display:flex;flex-wrap:wrap;gap:6px}
#inversion .sheet .choices button{font-size:13px}
#inversion .receipt{color:var(--mint);font-size:14px;text-align:center;overflow-wrap:anywhere}
#inversion .sheet .record{padding-top:9px;border-top:1px dashed #a48cad96;display:grid;gap:4px;font-size:14px}
#inversion .alert{text-wrap:pretty;color:var(--gold);font-size:14px;text-align:center}
@container (height < 700px){
 #inversion .world{gap:5px;padding-block:7px}
 #inversion .voice{min-height:70px;padding:6px 10px}
 #inversion .face{width:45px}
 #inversion .controls button{padding:4px 0;gap:0;font-size:13px}
}
@container (min-aspect-ratio: 6/5) and (max-height: 690px){
 #inversion .sky{right:51%}
 #inversion:lang(en) header b{font-size:17px}
 #inversion .world{max-width:none;padding:8px 12px;display:grid;grid-template-columns:1fr min(390px,49%);grid-template-rows:auto auto auto 1fr auto auto auto;overflow:auto}
 #inversion .view{grid-row:1/-1;grid-column:1;min-height:300px}
 #inversion .world>:not(.view){grid-column:2}
 #inversion .voice{align-self:center}
}
@container (max-width: 340px){
 #inversion .world{padding-inline:7px}
 #inversion .info,#inversion .ribbon,#inversion .seal{font-size:12px}
 #inversion .face{width:38px}
}
`;
