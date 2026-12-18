// Six-seat werewolf page styles. Colours come from the host's --chat-* tokens so the card
// follows the chat page in both modes; the table alone is tinted night blue or day amber, and
// every word on it sits on its own chip or card. Shape and text carry each seat state
// (outline style, stamp, chip label), never colour alone. Primary buttons always use dark text.
// All responsive decisions use container queries on the card's own containers (never vw/vh).
export default `
.hr-card-wolf{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;container:wf-root/size;background:var(--chat-bg,#17181a);color:var(--chat-text,#f2f2f3);font:14px/1.45 system-ui,-apple-system,"PingFang TC","Noto Sans TC","Hiragino Sans","Apple SD Gothic Neo",sans-serif}
.hr-card-wolf *{box-sizing:border-box}
.hr-card-wolf [hidden]{display:none!important}
.hr-card-wolf:lang(ja){line-break:strict;word-break:auto-phrase}
.hr-card-wolf:lang(ko){word-break:keep-all}
.hr-wf-main{position:relative;flex:1 1 0%;min-height:0;min-width:0;width:100%;display:flex;flex-direction:column;overflow:hidden;container:wf-main/size}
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
.hr-wf-steps li{position:relative;display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;color:var(--chat-text-muted,#a9abb2);white-space:nowrap;min-width:0}
.hr-wf-steps li::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;border:1.5px solid currentColor}
.hr-wf-steps li.done::before{background:currentColor}
.hr-wf-steps li.now{color:var(--chat-text,#f2f2f3);font-weight:700}
.hr-wf-steps li.now::before{background:var(--chat-accent,#ff6d97);border-color:var(--chat-accent,#ff6d97)}
.hr-wf-steps li.now::after{content:"";position:absolute;left:18%;right:18%;bottom:0;height:2px;background:var(--chat-accent,#ff6d97)}
/* board: stacked by default (rule 3); side by side in rules 1 and 2 */
.hr-wf-board{flex:1 1 0%;min-height:0;min-width:0;width:100%;display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;container:wf-board/size}
.hr-wf-table{--tbl:#3a3022;--tbl-line:rgba(255,220,160,.35);--av:clamp(32px,16cqh,60px);position:relative;flex:none;width:100%;max-width:min(100%,460px);height:min(clamp(180px,42cqh,360px),max(140px,calc(100cqh - 140px)));margin:0 auto;padding:0;overflow:hidden;container:wf-table/size;border-bottom:1px solid var(--chat-border,#33353b);background:radial-gradient(ellipse at center,color-mix(in srgb,var(--tbl) 70%,var(--chat-bg,#17181a)) 0,var(--chat-bg,#17181a) 75%);transition:background .6s}
.is-night .hr-wf-table{--tbl:#1b2747;--tbl-line:rgba(160,190,255,.3)}
[data-theme="light"] .hr-wf-table{--tbl:#f6ecd8;--tbl-line:rgba(150,110,50,.45);background:radial-gradient(ellipse at center,color-mix(in srgb,var(--tbl) 60%,var(--chat-bg,#fff)) 0,var(--chat-bg,#fff) 75%)}
[data-theme="light"] .is-night .hr-wf-table{--tbl:#dfe8f8;--tbl-line:rgba(70,100,170,.4)}
@media (prefers-reduced-motion:reduce){.hr-wf-table{transition:none}}
.hr-wf-table::before{content:"";position:absolute;left:50%;top:50%;width:min(54cqw,54cqh);height:min(54cqw,54cqh);transform:translate(-50%,-50%);border-radius:50%;border:1px solid var(--tbl-line);pointer-events:none}
.hr-wf-arrows{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;overflow:visible}
.hr-wf-arrows line{stroke:var(--chat-text,#f2f2f3);stroke-width:2;opacity:.85}
.hr-wf-arrows line.mine{stroke:var(--chat-accent,#ff6d97);stroke-width:3;opacity:1}
.hr-wf-centre{position:absolute;left:50%;top:50%;z-index:2;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:2px;max-width:44%;padding:6px 10px;border-radius:12px;background:color-mix(in srgb,var(--chat-bg,#17181a) 92%,transparent);text-align:center;font-size:13px;line-height:1.3}
.hr-wf-centre b{font-size:12px;color:var(--chat-text-muted,#a9abb2);font-weight:600}
/* seats: 1 bottom (you), then clockwise */
.hr-wf-seat{position:absolute;z-index:3;width:clamp(64px,20cqw,100px);transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;text-align:center}
.hr-wf-table.many{--av:clamp(26px,11cqh,44px);height:clamp(240px,60cqh,400px)}
.hr-wf-table.many .hr-wf-seat{width:clamp(52px,15cqw,84px)}
.hr-wf-table.many .hr-wf-name{font-size:11px;margin-top:2px}
.hr-wf-table.many .hr-wf-status{font-size:10px;min-height:13px;line-height:12px}
.hr-wf-table.many .hr-wf-tag{width:20px;height:20px;padding:2px;right:calc(50% - var(--av)/2 - 10px)}
.hr-wf-table.many .hr-wf-centre{max-width:36%}
.hr-wf-badge{position:absolute;top:calc(var(--av) - 14px);right:calc(50% - var(--av)/2 - 6px);min-width:16px;height:16px;padding:0 3px;border-radius:8px;background:#f5c542;color:#17171c;font-size:10px;font-weight:800;line-height:16px;text-align:center;pointer-events:none}
.hr-wf-avatar{position:relative;width:var(--av);height:var(--av);border-radius:50%;border:1.5px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);color:var(--chat-text,#f2f2f3);font:700 clamp(13px,6cqh,17px)/1 inherit;cursor:pointer;padding:0;flex:none}
.hr-wf-avatar::before{content:"";position:absolute;inset:-6px;border-radius:50%}
.hr-wf-seat.me .hr-wf-avatar{border:2px solid var(--chat-accent,#ff6d97);box-shadow:0 0 0 2px var(--chat-bg,#17181a);font-size:clamp(12px,5cqh,14px)}
.hr-wf-seat.target .hr-wf-avatar{border:2.5px dashed var(--chat-text,#f2f2f3)}
.hr-wf-seat.victim .hr-wf-avatar{border:2.5px dashed var(--chat-danger,#e5484d)}
.hr-wf-seat.victim .hr-wf-avatar::after{content:"";position:absolute;bottom:-2px;right:-2px;width:10px;height:10px;border-radius:50%;background:var(--chat-danger,#e5484d)}
.hr-wf-seat.speaking .hr-wf-avatar{box-shadow:0 0 0 3px var(--chat-accent,#ff6d97)}
.hr-wf-seat.next .hr-wf-avatar{border:2px dashed var(--chat-accent,#ff6d97)}
.hr-wf-seat.out .hr-wf-avatar{border:2px dashed var(--chat-text-muted,#a9abb2);background:color-mix(in srgb,var(--chat-bg,#17181a) 70%,transparent);color:var(--chat-text-muted,#a9abb2);cursor:default}
.hr-wf-name{position:relative;margin-top:clamp(2px,1.5cqh,7px);font:inherit;font-size:12px;font-weight:600;line-height:1.2;max-width:100%;padding:0 4px;border:0;border-radius:6px;background:color-mix(in srgb,var(--chat-bg,#17181a) 80%,transparent);color:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button.hr-wf-name{cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
button.hr-wf-name::after{content:"";position:absolute;inset:-10px -4px}
.hr-wf-no{position:absolute;top:-3px;left:calc(50% - var(--av)/2 - 4px);min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:var(--chat-text,#f2f2f3);color:var(--chat-bg,#17181a);font-size:11px;font-weight:800;line-height:17px;text-align:center;pointer-events:none}
.hr-wf-bubble{white-space:pre-line;position:absolute;top:100%;left:50%;z-index:6;width:min(220px,60cqw);max-width:calc(100cqw - 16px);transform:translateX(-50%);margin-top:4px;padding:8px 10px;border-radius:10px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);font-size:12px;line-height:1.45;text-align:left;box-shadow:0 6px 18px rgba(0,0,0,.25)}
.hr-wf-seat[data-side="l"] .hr-wf-bubble{left:0;transform:none}
.hr-wf-seat[data-side="r"] .hr-wf-bubble{left:auto;right:0;transform:none}
.hr-wf-seat[data-side="b"] .hr-wf-bubble{top:auto;bottom:100%}
.hr-wf-seat.out .hr-wf-name{text-decoration:line-through;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-status{min-height:15px;margin-top:2px;font-size:11px;line-height:14px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-wf-status:empty{visibility:hidden}
.hr-wf-seat .hr-wf-status:not(:empty){padding:0 5px;border-radius:999px;border:1px solid var(--chat-border,#33353b);background:var(--chat-bg,#17181a)}
.hr-wf-seat.speaking .hr-wf-status{background:var(--chat-accent,#ff6d97);border-color:transparent;color:#17171c;font-weight:700}
.hr-wf-seat.next .hr-wf-status::before{content:"··· "}
.hr-wf-seat.suspect .hr-wf-status,.hr-wf-seat.voted .hr-wf-status{border-color:var(--chat-accent,#ff6d97)}
.hr-wf-seat.role.wolf .hr-wf-status{border:1.5px solid var(--chat-danger,#e5484d);font-weight:700}
.hr-wf-seat.tally .hr-wf-status{border-color:var(--chat-text,#f2f2f3);font-weight:700}
.hr-wf-seat.out .hr-wf-status{border-style:dashed}
.hr-wf-seat.out.gone .hr-wf-status{border-style:solid;color:var(--chat-text,#f2f2f3);font-weight:700}
.hr-wf-tag{position:absolute;top:-6px;right:calc(50% - var(--av)/2 - 12px);width:clamp(22px,9cqh,28px);height:clamp(22px,9cqh,28px);border-radius:50%;border:1px solid var(--chat-border,#33353b);background:color-mix(in srgb,var(--chat-bg,#17181a) 78%,transparent);color:var(--chat-text,#f2f2f3);padding:3px;cursor:pointer}
.hr-wf-tag::after{content:"";position:absolute;inset:-6px -6px -4px -4px}
.hr-wf-tag svg{width:100%;height:100%;fill:currentColor;stroke-width:2}
.hr-wf-tag.on{border-width:1.5px;border-color:var(--chat-text,#f2f2f3)}
.hr-wf-tag.on.wolf{background:color-mix(in srgb,var(--chat-danger,#e5484d) 12%,var(--chat-bg,#17181a));border:1.5px solid var(--chat-danger,#e5484d);color:var(--chat-danger,#e5484d)}
.hr-wf-tag.on.good{background:var(--chat-text,#f2f2f3);color:var(--chat-bg,#17181a)}
.hr-wf-mate{position:absolute;top:calc(var(--av) - 16px);left:calc(50% - var(--av)/2 - 4px);width:20px;height:20px;border-radius:50%;background:var(--chat-danger,#e5484d);color:#fff;padding:3px;pointer-events:none}
.hr-wf-mate svg{width:100%;height:100%;fill:currentColor}
.hr-wf-stamp{position:absolute;top:calc(var(--av) - 14px);left:50%;transform:translateX(-50%) rotate(-10deg);padding:0 5px;border:2px solid currentColor;border-radius:4px;background:var(--chat-bg,#17181a);font-size:11px;font-weight:800;line-height:15px;white-space:nowrap;pointer-events:none}
.hr-wf-stamp.wolf{color:var(--chat-danger,#e5484d)}
/* compact table internals when table height < 260px */
@container wf-table (max-height:259.98px){
  .hr-wf-seat{width:clamp(66px,30cqw,100px)}
  .hr-wf-name{font-size:11px;margin-top:3px}
  .hr-wf-stamp{top:calc(var(--av) - 16px);font-size:10px;line-height:13px;padding:0 4px}
  .hr-wf-status{margin-top:1px;min-height:14px;line-height:13px}
  .hr-wf-centre{flex-direction:row;gap:4px;padding:3px 8px;font-size:12px;line-height:1.2;max-width:44%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hr-wf-centre b,.hr-wf-centre span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .hr-wf-no{min-width:15px;height:15px;line-height:15px;font-size:10px}
}
/* log: top to bottom, kept scrolled to the newest line */
.hr-wf-logbox{flex:1 1 0%;min-height:0;min-width:0;overflow-y:auto;overscroll-behavior:contain;padding:8px 12px}
.hr-wf-loghead{position:sticky;top:-8px;z-index:1;margin:-8px -12px 6px;padding:6px 12px;font-size:12px;font-weight:700;color:var(--chat-text-muted,#a9abb2);background:var(--chat-bg,#17181a);border-bottom:1px solid var(--chat-border,#33353b)}
.hr-wf-loghead:empty{display:none}
.hr-wf-log{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.hr-wf-log li{display:flex;gap:8px;align-items:baseline;line-height:1.5;overflow-wrap:anywhere}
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
.hr-wf-ops{flex:none;display:flex;flex-direction:column;gap:8px;max-height:min(40cqh,300px);overflow-y:auto;overscroll-behavior:contain;padding:8px 12px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--chat-border,#33353b);background:var(--chat-bg,#17181a)}
.hr-wf-opstop,.hr-wf-opsbottom{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0}
.hr-wf-opstop:empty,.hr-wf-opsbottom:empty{display:none}
.hr-wf-hint{margin:0;font-size:13px;color:var(--chat-text-muted,#a9abb2);text-align:center}
.hr-wf-chips{display:flex;align-items:stretch;gap:8px;overflow-x:auto;padding-bottom:2px;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}
.hr-wf-chips>:last-child{margin-right:28px}
.hr-wf-intro .hr-wf-chips{-webkit-mask-image:none;mask-image:none}.hr-wf-intro .hr-wf-chips>:last-child{margin-right:0}
.hr-wf-chipbtn{flex:none;max-width:236px;min-height:44px;padding:4px 12px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);color:var(--chat-text,#f2f2f3);font:inherit;font-size:13px;line-height:1.3;text-align:left;cursor:pointer;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.hr-wf-chipbtn.on{border-color:var(--chat-accent,#ff6d97);border-width:1.5px;font-weight:700}
.hr-wf-field{display:flex;align-items:center;gap:8px;height:48px;padding:0 12px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);min-width:0}
.hr-wf-input{flex:1;min-width:0;height:100%;border:0;background:none;color:inherit;font:inherit;font-size:16px}
.hr-wf-input:focus-visible{outline:none}
.hr-wf-field:focus-within{border-color:var(--chat-accent,#ff6d97)}
.hr-wf-count{flex:none;font-size:12px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-actions,.hr-wf-row{display:flex;gap:8px;flex-wrap:wrap;min-width:0}
.hr-wf-actions>.hr-wf-btn:not(.hr-wf-main-btn):not(.hr-wf-wide){flex:0 1 auto}
.hr-wf-row{flex:1 1 100%}.hr-wf-row>.hr-wf-btn{flex:1}
.hr-wf-advisor{padding:6px 10px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);font-size:13px;line-height:1.45}
.hr-wf-advisor summary{cursor:pointer;font-weight:700;min-height:28px;display:flex;align-items:center}
.hr-wf-advisor p{margin:4px 0}
.hr-wf-advsus{display:flex;gap:6px}.hr-wf-advsus b{flex:none}
.hr-wf-advtip{font-weight:600}
.hr-wf-advisor .hr-wf-btn--link{min-height:36px;padding:0}
.hr-wf-modelrow{width:100%;justify-content:flex-start;text-align:left}
.hr-wf-modelrow.on{border-color:var(--chat-accent,#ff6d97);border-width:1.5px}
.hr-wf-danger{border-color:var(--chat-danger,#e5484d);color:var(--chat-danger,#e5484d)}
.hr-wf-ltag{flex:none;padding:0 6px;border-radius:999px;border:1px solid var(--chat-border,#33353b);font-size:11px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-log li.loud{color:var(--chat-text,#f2f2f3);font-weight:700}
/* board layout rules 1 & 2 (side-by-side) and stacked B<320 fallback */
@container wf-root (max-width:559.98px){
  @container wf-board (max-height:319.98px){
    .hr-wf-table{height:180px;flex:none}
    .hr-wf-table.many{height:220px}
    .hr-wf-logbox{flex:none;min-height:140px}
  }
}
@container wf-root (min-width:560px) and (max-height:639.98px){
  .hr-wf-board{flex-direction:row;overflow:hidden}
  .hr-wf-table{flex:none;width:min(100cqh,55cqw,calc(100cqw - 300px));max-width:none;height:100%;margin:0;border-bottom:0;border-right:1px solid var(--chat-border,#33353b)}
  .hr-wf-table.many{height:100%}
  .hr-wf-logbox{flex:1 1 0%;min-width:300px;min-height:0;height:100%;overflow-y:auto}
}
@container wf-root (min-width:900px) and (min-aspect-ratio:13/10){
  .hr-wf-board{flex-direction:row;overflow:hidden}
  .hr-wf-table{flex:none;width:min(100cqh,55cqw,calc(100cqw - 320px));max-width:none;height:100%;margin:0;border-bottom:0;border-right:1px solid var(--chat-border,#33353b)}
  .hr-wf-table.many{height:100%}
  .hr-wf-logbox{flex:1 1 0%;min-width:320px;min-height:0;height:100%;overflow-y:auto}
  .hr-wf-ops>*{width:100%;max-width:820px;margin-left:auto;margin-right:auto}
}
/* height tier: mid (420 <= H < 700) */
@container wf-root (max-height:699.98px) and (min-height:420px){
  .hr-wf-ops{gap:6px;padding:6px 12px calc(8px + env(safe-area-inset-bottom))}
  .hr-wf-opstop,.hr-wf-opsbottom{gap:6px}
  .hr-wf-main-btn,.hr-wf-wide{min-height:44px}
  .hr-wf-field{height:44px}
  .hr-wf-hint{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
  .hr-wf-ops .hr-wf-chips{padding-bottom:0}
  .hr-wf-ops .hr-wf-chipbtn{min-height:40px;height:40px;padding:0 12px;display:inline-flex;align-items:center;white-space:nowrap;-webkit-line-clamp:unset;max-width:220px}
}
/* keep field + primary send button on one row when H < 600 so 360x560 / 600x480 / 830x590 preserve board height */
@container wf-root (max-height:599.98px){
  .hr-wf-ops.has-field-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:8px}
  .hr-wf-ops.has-field-row .hr-wf-opstop{grid-column:1/-1}
  .hr-wf-ops.has-field-row .hr-wf-field{grid-column:1;height:44px;max-width:none;margin-left:0;margin-right:0}
  .hr-wf-ops.has-field-row .hr-wf-opsbottom{grid-column:2;width:auto;max-width:none;margin-left:0;margin-right:0}
  .hr-wf-ops.has-field-row .hr-wf-main-btn{min-height:44px;min-width:0;padding:0 14px;white-space:nowrap;flex:none}
}
/* height tier: short (H < 420) */
@container wf-root (max-height:419.98px){
  .hr-wf-steps{height:32px}
  .hr-wf-steps li{font-size:12px}
  .hr-wf-ops{gap:4px;padding:4px 12px calc(6px + env(safe-area-inset-bottom))}
  .hr-wf-opstop,.hr-wf-opsbottom{gap:4px}
  .hr-wf-hint{font-size:12px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hr-wf-ops .hr-wf-chips{display:none}
  .hr-wf-field{height:44px}
  .hr-wf-main-btn,.hr-wf-wide{min-height:44px}
  .hr-wf-actions{flex-wrap:nowrap;gap:6px}
  .hr-wf-actions>.hr-wf-wide{width:auto;flex:1 1 0%;min-width:0;padding:0 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hr-wf-row{flex:1 1 auto;flex-wrap:nowrap;gap:6px}
  .hr-wf-row>.hr-wf-btn{min-height:44px;min-width:0;padding:0 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
}
/* opening card overlay */
.hr-wf-intro{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;overflow:hidden;background:color-mix(in srgb,var(--chat-bg,#17181a) 90%,transparent);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)}
.hr-wf-intro__body{flex:1 1 0%;min-height:0;width:100%;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;padding:12px 16px}
.hr-wf-intro__stage{margin:auto;display:flex;flex-direction:column;align-items:center;gap:10px;width:100%;max-width:340px}
.hr-wf-intro__info{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:340px;min-width:0}
.hr-wf-intro__foot{flex:none;position:sticky;bottom:0;width:100%;display:flex;justify-content:center;padding:8px 16px calc(10px + env(safe-area-inset-bottom));background:var(--chat-bg,#17181a);border-top:1px solid var(--chat-border,#33353b)}
.hr-wf-intro__foot>.hr-wf-main-btn{flex:none;width:min(260px,100%);min-height:44px}
.hr-wf-lineup,.hr-wf-rule,.hr-wf-castlabel{margin:0;max-width:340px;text-align:center;font-size:13px}
.hr-wf-lineup{font-weight:700}.hr-wf-rule,.hr-wf-castlabel{color:var(--chat-text-muted,#a9abb2)}
.hr-wf-cast{list-style:none;margin:0;padding:0;width:100%;max-width:340px;display:flex;flex-direction:column;gap:4px}
.hr-wf-cast li{display:flex;gap:8px;align-items:baseline;font-size:13px}.hr-wf-cast b{flex:none;min-width:5.5em}.hr-wf-cast span{color:var(--chat-text-muted,#a9abb2);min-width:0;overflow-wrap:anywhere}
.hr-wf-card{flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;height:clamp(160px,52cqh,300px);aspect-ratio:232/300;width:auto;max-width:min(232px,calc(100cqw - 32px));padding:clamp(10px,3cqh,20px);border-radius:18px;border:2px solid var(--chat-text,#f2f2f3);background:repeating-linear-gradient(135deg,var(--chat-surface,#1e1f24) 0 10px,var(--chat-bg,#17181a) 10px 20px);cursor:pointer;text-align:center}
.hr-wf-card:not(.face){container:wf-card/size}
.hr-wf-card__q{font-size:clamp(36px,20cqh,64px);font-weight:800;opacity:.8;line-height:1}
.hr-wf-card.face{height:auto;aspect-ratio:auto;min-height:clamp(160px,40cqh,220px);width:min(280px,calc(100cqw - 32px));max-width:340px;background:var(--chat-surface,#1e1f24);cursor:default;animation:hr-wf-flip .6s ease-out}
@keyframes hr-wf-flip{from{transform:rotateY(90deg)}to{transform:none}}
@media (prefers-reduced-motion:reduce){.hr-wf-card.face{animation:hr-wf-fade .3s}}
@keyframes hr-wf-fade{from{opacity:0}}
.hr-wf-card small{color:var(--chat-text-muted,#a9abb2)}
.hr-wf-card strong{font-size:clamp(20px,5cqh,26px);line-height:1.2}
.hr-wf-card strong.wolf{color:var(--chat-danger,#e5484d)}
.hr-wf-card p{margin:0;font-size:13px;line-height:1.4}
.hr-wf-card p.youplay{margin-top:4px;padding-top:6px;border-top:1px dashed var(--chat-border,#33353b);font-weight:700}
.hr-wf-card p.goal{color:var(--chat-text-muted,#a9abb2);font-size:12px}
.hr-wf-intro .hr-wf-chips{flex-wrap:wrap;justify-content:center;max-width:340px}
@container wf-root (min-width:560px) and (max-height:719.98px){
  .hr-wf-intro__stage{flex-direction:row;align-items:center;justify-content:center;gap:20px;max-width:680px}
  .hr-wf-intro__info{align-items:flex-start;text-align:left;max-width:340px;flex:1 1 0%}
  .hr-wf-lineup,.hr-wf-rule,.hr-wf-castlabel{text-align:left}
  .hr-wf-intro .hr-wf-chips{justify-content:flex-start}
  .hr-wf-card.face{width:clamp(210px,40cqw,280px)}
}
@container wf-root (max-height:419.98px){
  .hr-wf-intro__body{padding:8px 16px}
  .hr-wf-intro__stage{gap:14px}
  .hr-wf-intro__info{gap:4px}
  .hr-wf-cast{gap:2px}
  .hr-wf-cast li{font-size:12px}
  .hr-wf-intro__foot{padding:6px 16px calc(6px + env(safe-area-inset-bottom))}
  .hr-wf-card{height:clamp(140px,58cqh,210px)}
  .hr-wf-card.face{min-height:0;padding:10px 14px;gap:4px}
}
/* minds & role drawer */
.hr-wf-minebody{flex:1 1 0%;min-height:0;display:flex;flex-direction:column;gap:6px;padding:28px 20px 8px;overflow-y:auto}
.hr-wf-minebody h2{margin:0 0 4px;font-size:15px}.hr-wf-minebody strong{font-size:22px}.hr-wf-minebody strong.wolf{color:var(--chat-danger,#e5484d)}
.hr-wf-minebody p{margin:0}.hr-wf-minebody p.goal{color:var(--chat-text-muted,#a9abb2);font-size:13px}
.hr-wf-shade{position:absolute;inset:0;z-index:20;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.5)}
.hr-wf-sheet{position:relative;display:flex;flex-direction:column;width:100%;max-width:520px;max-height:90%;min-height:0;padding:14px 0 calc(10px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:var(--chat-modal-bg,var(--chat-bg,#17181a));color:var(--chat-modal-text,var(--chat-text,#f2f2f3));overflow:hidden}
@container wf-root (min-width:600px){.hr-wf-shade{align-items:center;padding:12px}.hr-wf-sheet{border-radius:20px;max-height:90%}}
.hr-wf-sheettitle{flex:none;margin:0 56px 8px 20px;font-size:15px;line-height:32px}
.hr-wf-peekbtn{align-self:flex-start;min-height:44px;font-size:13px}
.hr-wf-quote{min-height:96px}
.hr-wf-close{position:absolute;top:6px;right:8px;z-index:2;width:44px;height:44px;border:0;border-radius:12px;background:none;color:inherit;font-size:22px;cursor:pointer}
.hr-wf-tabs{flex:none;display:flex;gap:6px;overflow-x:auto;padding:4px 16px 8px;scrollbar-width:none}
.hr-wf-tab{flex:none;min-height:40px;padding:0 12px;border-radius:999px;border:1px solid var(--chat-border,#33353b);background:none;color:inherit;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.hr-wf-tab[aria-selected="true"]{background:var(--chat-accent,#ff6d97);border-color:transparent;color:#17171c;font-weight:700}
.hr-wf-peek{flex:1 1 0%;min-height:0;list-style:none;margin:0;padding:4px 16px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:8px}
.hr-wf-peek li{display:flex;flex-direction:column;gap:2px}
.hr-wf-peek li.head{margin-top:6px;font-size:12px;font-weight:700;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-peek li small{font-size:11px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-peek li.empty{color:var(--chat-text-muted,#a9abb2)}
`;
