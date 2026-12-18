// Six-seat werewolf page styles. Colours come from the host's --chat-* tokens so the card
// follows the chat page in both modes; the table alone is tinted night blue or day amber, and
// every word on it sits on its own chip or card. Shape and text carry each seat state
// (outline style, stamp, chip label), never colour alone. Primary buttons always use dark text.
export default `
.hr-card-wolf{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;background:var(--chat-bg,#17181a);color:var(--chat-text,#f2f2f3);font:14px/1.45 system-ui,-apple-system,"PingFang TC","Noto Sans TC","Hiragino Sans","Apple SD Gothic Neo",sans-serif}
.hr-card-wolf *{box-sizing:border-box}
.hr-card-wolf [hidden]{display:none!important}
.hr-card-wolf:lang(ja){line-break:strict;word-break:auto-phrase}
.hr-card-wolf:lang(ko){word-break:keep-all}
.hr-wf-main{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;container-type:inline-size}
.hr-wf-loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--chat-text-muted,#a9abb2)}
/* buttons */
.hr-wf-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);color:var(--chat-text,#f2f2f3);font:inherit;font-weight:600;cursor:pointer;text-align:center}
.hr-wf-btn--primary{border-color:transparent;background:var(--chat-accent,#ff6d97);color:#17171c}
.hr-wf-btn--primary[aria-disabled="true"]{background:color-mix(in srgb,var(--chat-text,#f2f2f3) 8%,var(--chat-bg,#17181a));border-color:transparent;color:var(--chat-text-muted,#a9abb2);cursor:default}
.hr-wf-btn[aria-disabled="true"]{cursor:default;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-btn--link{border:0;background:none;color:var(--chat-text,#f2f2f3);text-decoration:underline;text-underline-offset:3px;font-weight:500}
.hr-wf-main-btn{min-height:52px;min-width:112px;flex:1}
.hr-wf-wide{width:100%;min-height:52px}
.hr-card-wolf button:focus-visible,.hr-card-wolf input:focus-visible{outline:2px solid var(--chat-accent,#ff6d97);outline-offset:2px}
/* progress */
.hr-wf-steps{flex:none;display:grid;grid-template-columns:repeat(4,1fr);height:36px;margin:0;padding:0 12px;list-style:none;border-bottom:1px solid var(--chat-border,#33353b)}
.hr-wf-steps li{position:relative;display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;color:var(--chat-text-muted,#a9abb2);white-space:nowrap}
.hr-wf-steps li::before{content:"";width:7px;height:7px;border-radius:50%;border:1.5px solid currentColor}
.hr-wf-steps li.done::before{background:currentColor}
.hr-wf-steps li.now{color:var(--chat-text,#f2f2f3);font-weight:700}
.hr-wf-steps li.now::before{background:var(--chat-accent,#ff6d97);border-color:var(--chat-accent,#ff6d97)}
.hr-wf-steps li.now::after{content:"";position:absolute;left:18%;right:18%;bottom:0;height:2px;background:var(--chat-accent,#ff6d97)}
/* board: table above the log on a phone, side by side when there is room */
.hr-wf-board{flex:1;min-height:0;display:flex;flex-direction:column}
@container (min-width:600px){
  .hr-wf-board{display:grid;grid-template-columns:minmax(0,620px) minmax(0,1fr);gap:0}
  .hr-wf-table{height:auto!important;min-height:380px;max-width:none!important;border-right:1px solid var(--chat-border,#33353b)}
  .hr-wf-seat{width:100px!important}
  .hr-wf-avatar{width:60px!important;height:60px!important}
  .hr-wf-ops>*{width:100%;box-sizing:border-box;max-width:820px;margin-left:auto;margin-right:auto}
}
.hr-wf-table{--tbl:#3a3022;--tbl-line:rgba(255,220,160,.35);position:relative;flex:none;width:100%;max-width:366px;height:340px;margin:0 auto;padding:10px 0;background:radial-gradient(ellipse at center,color-mix(in srgb,var(--tbl) 70%,var(--chat-bg,#17181a)) 0,var(--chat-bg,#17181a) 75%);transition:background .6s}
.is-night .hr-wf-table{--tbl:#1b2747;--tbl-line:rgba(160,190,255,.3)}
[data-theme="light"] .hr-wf-table{--tbl:#f6ecd8;--tbl-line:rgba(150,110,50,.45);background:radial-gradient(ellipse at center,color-mix(in srgb,var(--tbl) 60%,var(--chat-bg,#fff)) 0,var(--chat-bg,#fff) 75%)}
[data-theme="light"] .is-night .hr-wf-table{--tbl:#dfe8f8;--tbl-line:rgba(70,100,170,.4)}
@media (prefers-reduced-motion:reduce){.hr-wf-table{transition:none}}
.hr-wf-table::before{content:"";position:absolute;left:25%;right:25%;top:36%;bottom:30%;border-radius:50%;border:1px solid var(--tbl-line);pointer-events:none}
.hr-wf-arrows{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;overflow:visible}
.hr-wf-arrows line{stroke:var(--chat-text,#f2f2f3);stroke-width:2;opacity:.85}
.hr-wf-arrows line.mine{stroke:var(--chat-accent,#ff6d97);stroke-width:3;opacity:1}
.hr-wf-centre{position:absolute;left:50%;top:53%;z-index:2;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:2px;max-width:46%;padding:8px 12px;border-radius:12px;background:color-mix(in srgb,var(--chat-bg,#17181a) 92%,transparent);text-align:center;font-size:13px;line-height:1.35}
.hr-wf-centre b{font-size:12px;color:var(--chat-text-muted,#a9abb2);font-weight:600}
/* seats: 1 bottom (you), then clockwise */
.hr-wf-seat{position:absolute;z-index:3;width:84px;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;text-align:center}
.hr-wf-seat.p1{left:50%;top:84%}.hr-wf-seat.p2{left:15%;top:66%}.hr-wf-seat.p3{left:15%;top:26%}
.hr-wf-seat.p4{left:50%;top:17%}.hr-wf-seat.p5{left:85%;top:26%}.hr-wf-seat.p6{left:85%;top:66%}
.hr-wf-avatar{position:relative;width:52px;height:52px;border-radius:50%;border:1.5px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);color:var(--chat-text,#f2f2f3);font:700 17px/1 inherit;cursor:pointer;padding:0}
.hr-wf-seat.me .hr-wf-avatar{border:2px solid var(--chat-accent,#ff6d97);box-shadow:0 0 0 2px var(--chat-bg,#17181a);font-size:14px}
.hr-wf-seat.target .hr-wf-avatar{border:2.5px dashed var(--chat-text,#f2f2f3)}
.hr-wf-seat.victim .hr-wf-avatar{border:2.5px dashed var(--chat-danger,#e5484d)}
.hr-wf-seat.victim .hr-wf-avatar::after{content:"";position:absolute;bottom:-2px;right:-2px;width:10px;height:10px;border-radius:50%;background:var(--chat-danger,#e5484d)}
.hr-wf-seat.speaking .hr-wf-avatar{box-shadow:0 0 0 3px var(--chat-accent,#ff6d97)}
.hr-wf-seat.next .hr-wf-avatar{border:2px dashed var(--chat-accent,#ff6d97)}
.hr-wf-seat.out .hr-wf-avatar{border:2px dashed var(--chat-text-muted,#a9abb2);background:color-mix(in srgb,var(--chat-bg,#17181a) 70%,transparent);color:var(--chat-text-muted,#a9abb2);cursor:default}
.hr-wf-name{position:relative;margin-top:8px;font:inherit;font-size:12px;font-weight:600;line-height:1.25;max-width:100%;padding:0 4px;border:0;border-radius:6px;background:color-mix(in srgb,var(--chat-bg,#17181a) 80%,transparent);color:inherit;overflow-wrap:anywhere}
button.hr-wf-name{cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
button.hr-wf-name::after{content:"";position:absolute;inset:-10px -4px}
.hr-wf-no{position:absolute;top:-4px;left:12px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:var(--chat-text,#f2f2f3);color:var(--chat-bg,#17181a);font-size:11px;font-weight:800;line-height:18px;text-align:center;pointer-events:none}
.hr-wf-bubble{position:absolute;top:100%;left:50%;z-index:6;width:220px;transform:translateX(-50%);margin-top:4px;padding:8px 10px;border-radius:10px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);font-size:12px;line-height:1.45;text-align:left;box-shadow:0 6px 18px rgba(0,0,0,.25)}
.hr-wf-seat.p2 .hr-wf-bubble,.hr-wf-seat.p3 .hr-wf-bubble{left:0;transform:none}
.hr-wf-seat.p5 .hr-wf-bubble,.hr-wf-seat.p6 .hr-wf-bubble{left:auto;right:0;transform:none}
.hr-wf-seat.p1 .hr-wf-bubble{top:auto;bottom:100%}
.hr-wf-seat.out .hr-wf-name{text-decoration:line-through;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-status{min-height:17px;margin-top:2px;font-size:11px;line-height:15px;max-width:100%}
.hr-wf-status:empty{visibility:hidden}
.hr-wf-seat .hr-wf-status:not(:empty){padding:0 6px;border-radius:999px;border:1px solid var(--chat-border,#33353b);background:var(--chat-bg,#17181a)}
.hr-wf-seat.speaking .hr-wf-status{background:var(--chat-accent,#ff6d97);border-color:transparent;color:#17171c;font-weight:700}
.hr-wf-seat.next .hr-wf-status::before{content:"··· "}
.hr-wf-seat.suspect .hr-wf-status,.hr-wf-seat.voted .hr-wf-status{border-color:var(--chat-accent,#ff6d97)}
.hr-wf-seat.role.wolf .hr-wf-status{border:1.5px solid var(--chat-danger,#e5484d);font-weight:700}
.hr-wf-seat.tally .hr-wf-status{border-color:var(--chat-text,#f2f2f3);font-weight:700}
.hr-wf-seat.out .hr-wf-status{border-style:dashed}
.hr-wf-seat.out.gone .hr-wf-status{border-style:solid;color:var(--chat-text,#f2f2f3);font-weight:700}
.hr-wf-tag{position:absolute;top:-6px;right:6px;width:28px;height:28px;border-radius:50%;border:1px solid var(--chat-border,#33353b);background:color-mix(in srgb,var(--chat-bg,#17181a) 78%,transparent);color:var(--chat-text,#f2f2f3);padding:4px;cursor:pointer}
.hr-wf-tag::after{content:"";position:absolute;inset:-8px}
.hr-wf-tag svg{width:100%;height:100%;fill:currentColor;stroke-width:2}
.hr-wf-tag.on{border-width:1.5px;border-color:var(--chat-text,#f2f2f3)}
.hr-wf-tag.on.wolf{background:color-mix(in srgb,var(--chat-danger,#e5484d) 12%,var(--chat-bg,#17181a));border:1.5px solid var(--chat-danger,#e5484d);color:var(--chat-danger,#e5484d)}
.hr-wf-tag.on.good{background:var(--chat-text,#f2f2f3);color:var(--chat-bg,#17181a)}
.hr-wf-mate{position:absolute;top:34px;left:6px;width:22px;height:22px;border-radius:50%;background:var(--chat-danger,#e5484d);color:#fff;padding:3px}
.hr-wf-mate svg{width:100%;height:100%;fill:currentColor}
.hr-wf-stamp{position:absolute;top:36px;left:50%;transform:translateX(-50%) rotate(-10deg);padding:0 5px;border:2px solid currentColor;border-radius:4px;background:var(--chat-bg,#17181a);font-size:11px;font-weight:800;line-height:16px;white-space:nowrap}
.hr-wf-stamp.wolf{color:var(--chat-danger,#e5484d)}
/* log: top to bottom, kept scrolled to the newest line */
.hr-wf-logbox{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:8px 12px}
.hr-wf-loghead{position:sticky;top:-8px;z-index:1;margin:-8px -12px 6px;padding:8px 12px;font-size:12px;font-weight:700;color:var(--chat-text-muted,#a9abb2);background:var(--chat-bg,#17181a);border-bottom:1px solid var(--chat-border,#33353b)}
.hr-wf-loghead:empty{display:none}
.hr-wf-log{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.hr-wf-log li{display:flex;gap:8px;align-items:baseline;line-height:1.5}
.hr-wf-log li b{flex:none;font-size:12px;color:var(--chat-text-muted,#a9abb2);min-width:3.2em}
.hr-wf-log li.head{justify-content:center;margin-top:4px;font-size:11px;font-weight:700;color:var(--chat-text-muted,#a9abb2);letter-spacing:.04em}
.hr-wf-log li.sys{justify-content:center;font-size:12px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-log li.secret,.hr-wf-log li.pack{padding:4px 8px;border-radius:8px;border:1px dashed var(--chat-border,#33353b);font-size:13px}
.hr-wf-log li.pack{border-color:var(--chat-danger,#e5484d)}
.hr-wf-log li.fallback{align-items:center;padding:4px 8px;border-radius:8px;border:1.5px dashed var(--chat-text-muted,#a9abb2);font-size:13px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-fb{flex:none;min-width:22px;padding:1px 6px;border-radius:999px;background:var(--chat-text-muted,#a9abb2);color:var(--chat-bg,#17181a);font-size:11px;font-weight:800;text-align:center;line-height:1.4}
.hr-wf-log .typing::after{content:"▍";animation:hr-wf-blink 1s steps(2) infinite}
@keyframes hr-wf-blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.hr-wf-log .typing::after{display:none}}
.hr-wf-quote{flex-direction:column;align-items:stretch!important;gap:4px!important;padding:12px 14px;border-radius:14px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24)}
.hr-wf-quote small,.hr-wf-title small{color:var(--chat-text-muted,#a9abb2);font-size:12px}
.hr-wf-quote q{font-size:16px;font-weight:600;line-height:1.5}
.hr-wf-quote cite{font-style:normal;font-size:12px;color:var(--chat-text-muted,#a9abb2);text-align:right}
.hr-wf-quote .hr-wf-btn--link{align-self:flex-start;padding:0;min-height:40px}
.hr-wf-title{flex-direction:column;align-items:flex-start!important;gap:4px!important;padding:4px 2px}
.hr-wf-chip{display:inline-block;padding:2px 12px;border-radius:999px;border:1.5px solid var(--chat-accent,#ff6d97);font-weight:700}
/* actions */
.hr-wf-ops{flex:none;display:flex;flex-direction:column;gap:8px;padding:8px 12px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--chat-border,#33353b);background:var(--chat-bg,#17181a)}
.hr-wf-opstop,.hr-wf-opsbottom{display:flex;flex-direction:column;gap:8px;width:100%}
.hr-wf-opstop:empty,.hr-wf-opsbottom:empty{display:none}
.hr-wf-hint{margin:0;font-size:13px;color:var(--chat-text-muted,#a9abb2);text-align:center}
.hr-wf-chips{display:flex;align-items:stretch;gap:8px;overflow-x:auto;padding-bottom:2px;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}
.hr-wf-chips>:last-child{margin-right:28px}
.hr-wf-intro .hr-wf-chips{-webkit-mask-image:none;mask-image:none}.hr-wf-intro .hr-wf-chips>:last-child{margin-right:0}
.hr-wf-chipbtn{flex:none;max-width:236px;min-height:44px;padding:4px 12px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);color:var(--chat-text,#f2f2f3);font:inherit;font-size:13px;line-height:1.3;text-align:left;cursor:pointer;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.hr-wf-chipbtn.on{border-color:var(--chat-accent,#ff6d97);border-width:1.5px;font-weight:700}
.hr-wf-field{display:flex;align-items:center;gap:8px;height:48px;padding:0 12px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24)}
.hr-wf-input{flex:1;min-width:0;height:100%;border:0;background:none;color:inherit;font:inherit;font-size:16px}
.hr-wf-input:focus-visible{outline:none}
.hr-wf-field:focus-within{border-color:var(--chat-accent,#ff6d97)}
.hr-wf-count{flex:none;font-size:12px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-actions,.hr-wf-row{display:flex;gap:8px;flex-wrap:wrap}
.hr-wf-actions>.hr-wf-btn:not(.hr-wf-main-btn):not(.hr-wf-wide){flex:0 1 auto}
.hr-wf-row{flex:1 1 100%}.hr-wf-row>.hr-wf-btn{flex:1}
/* opening card */
.hr-wf-intro{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;overflow-y:auto;background:color-mix(in srgb,var(--chat-bg,#17181a) 82%,transparent);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)}
.hr-wf-lineup,.hr-wf-rule,.hr-wf-castlabel{margin:0;max-width:320px;text-align:center;font-size:13px}
.hr-wf-lineup{font-weight:700}.hr-wf-rule,.hr-wf-castlabel{color:var(--chat-text-muted,#a9abb2)}
.hr-wf-cast{list-style:none;margin:0;padding:0;width:100%;max-width:340px;display:flex;flex-direction:column;gap:4px}
.hr-wf-cast li{display:flex;gap:8px;align-items:baseline;font-size:13px}.hr-wf-cast b{flex:none;min-width:5.5em}.hr-wf-cast span{color:var(--chat-text-muted,#a9abb2)}
.hr-wf-card.face{min-height:220px}
.hr-wf-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:232px;min-height:300px;padding:20px;border-radius:18px;border:2px solid var(--chat-text,#f2f2f3);background:repeating-linear-gradient(135deg,var(--chat-surface,#1e1f24) 0 10px,var(--chat-bg,#17181a) 10px 20px);cursor:pointer;text-align:center}
.hr-wf-card__q{font-size:64px;font-weight:800;opacity:.8}
.hr-wf-card.face{background:var(--chat-surface,#1e1f24);cursor:default;animation:hr-wf-flip .6s ease-out}
@keyframes hr-wf-flip{from{transform:rotateY(90deg)}to{transform:none}}
@media (prefers-reduced-motion:reduce){.hr-wf-card.face{animation:hr-wf-fade .3s}}
@keyframes hr-wf-fade{from{opacity:0}}
.hr-wf-card small{color:var(--chat-text-muted,#a9abb2)}
.hr-wf-card strong{font-size:26px}
.hr-wf-card strong.wolf{color:var(--chat-danger,#e5484d)}
.hr-wf-card p{margin:0;font-size:14px}
.hr-wf-card p.youplay{margin-top:6px;padding-top:8px;border-top:1px dashed var(--chat-border,#33353b);font-weight:700}
.hr-wf-card p.goal{color:var(--chat-text-muted,#a9abb2);font-size:13px}
.hr-wf-intro>.hr-wf-main-btn{flex:none;width:232px}
.hr-wf-intro .hr-wf-chips{flex-wrap:wrap;justify-content:center;max-width:360px}
/* minds drawer */
.hr-wf-minebody{display:flex;flex-direction:column;gap:6px;padding:28px 20px 8px;overflow-y:auto}
.hr-wf-minebody h2{margin:0 0 4px;font-size:15px}.hr-wf-minebody strong{font-size:22px}.hr-wf-minebody strong.wolf{color:var(--chat-danger,#e5484d)}
.hr-wf-minebody p{margin:0}.hr-wf-minebody p.goal{color:var(--chat-text-muted,#a9abb2);font-size:13px}
.hr-wf-shade{position:absolute;inset:0;z-index:20;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.5)}
@container (min-width:600px){.hr-wf-shade{align-items:center}.hr-wf-sheet{border-radius:20px!important;max-height:80%!important}}
.hr-wf-sheet{position:relative;display:flex;flex-direction:column;width:100%;max-width:520px;max-height:86%;padding:16px 0 calc(12px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:var(--chat-modal-bg,var(--chat-bg,#17181a));color:var(--chat-modal-text,var(--chat-text,#f2f2f3))}
.hr-wf-sheettitle{margin:0 56px 10px 20px;font-size:15px;line-height:32px}
.hr-wf-sheet{min-height:55%}
.hr-wf-peekbtn{align-self:flex-start;min-height:40px;font-size:13px}
.hr-wf-quote{min-height:96px}
.hr-wf-close{position:absolute;top:6px;right:8px;width:44px;height:44px;border:0;border-radius:12px;background:none;color:inherit;font-size:22px;cursor:pointer}
.hr-wf-tabs{display:flex;gap:6px;overflow-x:auto;padding:4px 16px 8px;scrollbar-width:none}
.hr-wf-tab{flex:none;min-height:40px;padding:0 12px;border-radius:999px;border:1px solid var(--chat-border,#33353b);background:none;color:inherit;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.hr-wf-tab[aria-selected="true"]{background:var(--chat-accent,#ff6d97);border-color:transparent;color:#17171c;font-weight:700}
.hr-wf-peek{list-style:none;margin:0;padding:4px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:8px}
.hr-wf-peek li{display:flex;flex-direction:column;gap:2px}
.hr-wf-peek li.head{margin-top:6px;font-size:12px;font-weight:700;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-peek li small{font-size:11px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-peek li.empty{color:var(--chat-text-muted,#a9abb2)}
`;
