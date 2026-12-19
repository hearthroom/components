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
.hr-wf-btn--primary{border-color:transparent;background:linear-gradient(180deg,color-mix(in srgb,var(--wf-accent,#ff6d97) 86%,#fff),var(--wf-accent,#ff6d97));color:var(--wf-accent-ink,#17171c);box-shadow:0 2px 0 rgba(0,0,0,.22)}
.hr-wf-btn--primary:active:not([aria-disabled="true"]){transform:translateY(1px);box-shadow:0 1px 0 rgba(0,0,0,.22)}
@media (prefers-reduced-motion:reduce){.hr-wf-btn--primary:active:not([aria-disabled="true"]){transform:none}}
.hr-wf-btn--primary[aria-disabled="true"]{background:color-mix(in srgb,var(--chat-text,#f2f2f3) 8%,var(--chat-bg,#17181a));border-color:transparent;color:var(--chat-text-muted,#a9abb2);cursor:default}
.hr-wf-btn[aria-disabled="true"]{cursor:default;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-btn--link{border:0;background:none;color:var(--chat-text,#f2f2f3);text-decoration:underline;text-underline-offset:3px;font-weight:500}
.hr-wf-main-btn{min-height:52px;min-width:112px;flex:1}
.hr-wf-wide{width:100%;min-height:52px}
.hr-card-wolf button:focus-visible,.hr-card-wolf input:focus-visible{outline:2px solid var(--chat-accent,#ff6d97);outline-offset:2px}
/* header: phase and table summary; the step pills and side tabs show only in the wide layout */
.hr-card-wolf{--wf-blue:#6ea8ff;--wf-accent:#ff5c8d;--wf-accent-ink:#14121c;--wf-accent-soft:rgba(255,92,141,.16);--wf-gold:#f2c14e;--wf-card-frame:rgba(216,224,255,.28);--wf-card-shadow:0 4px 12px rgba(6,8,18,.45);--wf-glow-speak:0 0 0 2.5px var(--wf-blue),0 0 14px rgba(110,168,255,.48);--wf-glow-me:0 0 0 2px var(--wf-accent),0 0 12px rgba(255,92,141,.36);--wf-scrim:rgba(34,24,18,.52)}
.hr-card-wolf.is-night{--wf-scrim:rgba(12,16,32,.56)}
[data-theme="light"] .hr-card-wolf,.hr-card-wolf[data-theme="light"]{--wf-blue:#2c6ad8;--wf-accent:#d9386a;--wf-accent-ink:#fff;--wf-accent-soft:rgba(217,56,106,.11);--wf-gold:#c98a12;--wf-card-frame:rgba(42,38,72,.24);--wf-card-shadow:0 3px 10px rgba(30,26,56,.14);--wf-glow-speak:0 0 0 2.5px var(--wf-blue),0 0 12px rgba(44,106,216,.3);--wf-glow-me:0 0 0 2px var(--wf-accent),0 0 10px rgba(217,56,106,.24);--wf-scrim:rgba(250,243,232,.62)}
[data-theme="light"] .hr-card-wolf.is-night,.hr-card-wolf.is-night[data-theme="light"]{--wf-scrim:rgba(220,230,248,.64)}
.hr-wf-main{--sidew:clamp(280px,34cqw,400px)}
.hr-wf-head{flex:none;display:flex;align-items:center;gap:10px;min-height:48px;padding:4px 12px;border-bottom:1px solid var(--chat-border,#33353b)}
.hr-wf-headtext{flex:1 1 0%;min-width:0}
.hr-wf-phase{margin:0;font-size:15px;font-weight:800;letter-spacing:.02em;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-wf-sub{margin:0;font-size:12px;line-height:1.3;color:var(--chat-text-muted,#a9abb2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-wf-sub:empty{display:none}
.hr-wf-advbtn{flex:none;min-height:36px;padding:0 12px;border-radius:18px;border:1px solid var(--wf-blue);background:none;color:var(--wf-blue);font:inherit;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
.hr-wf-advbtn[aria-pressed="true"]{background:var(--wf-blue);color:#0f1522}
.hr-wf-steps{display:none;flex:none;gap:6px;margin:0;padding:0;list-style:none}
.hr-wf-steps li{padding:3px 10px;border-radius:12px;background:var(--chat-surface,#1e1f24);font-size:12px;color:var(--chat-text-muted,#a9abb2);white-space:nowrap}
.hr-wf-steps li.now{background:var(--chat-accent,#ff6d97);color:#17171c;font-weight:700}
/* board: table, speaker strip, side (log or advisor), actions; stacked by default */
.hr-wf-board{position:relative;flex:1 1 0%;min-height:0;min-width:0;width:100%;display:flex;flex-direction:column;overflow:hidden;container:wf-board/size}
.hr-wf-table{--tbl:#3a3022;--tbl-line:rgba(255,220,160,.35);position:relative;flex:none;height:248px;padding:8px 6px 4px;overflow:hidden;background:linear-gradient(var(--wf-scrim),var(--wf-scrim)),var(--wf-bg-day,none) center/cover no-repeat,radial-gradient(ellipse at 50% 55%,color-mix(in srgb,var(--tbl) 75%,var(--chat-bg,#17181a)) 0,var(--chat-bg,#17181a) 72%);transition:background .6s}
.is-night .hr-wf-table{--tbl:#1b2747;--tbl-line:rgba(160,190,255,.35);--wf-bg-day:var(--wf-bg-night)}
[data-theme="light"] .hr-wf-table{--tbl:#f6ecd8;--tbl-line:rgba(150,110,50,.45)}
[data-theme="light"] .is-night .hr-wf-table{--tbl:#dfe8f8;--tbl-line:rgba(70,100,170,.4)}
@media (prefers-reduced-motion:reduce){.hr-wf-table{transition:none}}
.hr-wf-seats{display:grid;grid-template-columns:repeat(var(--cols,10),minmax(0,1fr));grid-template-rows:auto minmax(28px,1fr) auto;gap:2px;height:100%}
.hr-wf-centre{grid-row:2;grid-column:1/-1;align-self:center;justify-self:center;display:flex;align-items:center;justify-content:center;gap:6px;width:70%;min-height:28px;padding:2px 14px;border-radius:50%;border:1px solid var(--tbl-line);font-size:12px;line-height:1.3;text-align:center;white-space:nowrap;overflow:hidden}
.hr-wf-centre span,.hr-wf-centre b{overflow:hidden;text-overflow:ellipsis}
.hr-wf-centre b{flex:none;color:var(--chat-text-muted,#a9abb2);font-weight:600}
.hr-wf-arrows{position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;overflow:visible}
.hr-wf-arrows line{stroke:var(--chat-text,#f2f2f3);stroke-width:2;opacity:.85}
.hr-wf-arrows line.mine{stroke:var(--chat-accent,#ff6d97);stroke-width:3;opacity:1}
.hr-wf-strip{display:none;flex:none;margin:0;padding:3px 10px;font-size:12px;line-height:18px;color:var(--wf-blue);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-bottom:1px solid var(--chat-border,#33353b)}
/* seat cards: --cw and --ch size the card in each layout */
.hr-wf-seat{--cw:min(56px,100%);--ch:62px;grid-row:var(--r);grid-column:var(--c)/span 2;position:relative;z-index:3;display:flex;flex-direction:column;align-items:center;gap:1px;min-width:0}
.hr-wf-avatar{position:relative;display:block;flex:none;width:var(--cw);height:var(--ch);padding:0;border:1.5px solid var(--wf-card-frame);border-radius:12px;overflow:hidden;background:linear-gradient(to top,rgba(14,16,28,.58) 0%,transparent 44%),var(--face,none) var(--pos,50% 18%)/cover no-repeat,var(--char,#454a5c);box-shadow:var(--wf-card-shadow);color:#f2f2f3;font:inherit;cursor:pointer}
.hr-wf-avatar::before{content:"";position:absolute;inset:-4px}
.hr-wf-no{position:absolute;left:3px;top:3px;min-width:17px;height:17px;padding:0 3px;border-radius:9px;background:rgba(16,18,30,.85);border:1px solid rgba(255,255,255,.22);color:#f2f2f3;font-size:11px;font-weight:800;line-height:15px;text-align:center;pointer-events:none}
.hr-wf-badge{position:absolute;right:3px;top:3px;height:17px;padding:0 4px;border-radius:9px;background:linear-gradient(180deg,#ffe082,#e0a82e);color:#261a04;font-size:10px;font-weight:800;line-height:17px;pointer-events:none}
.hr-wf-mate{position:absolute;left:3px;bottom:3px;width:18px;height:18px;border-radius:50%;background:var(--chat-danger,#e5484d);color:#fff;padding:3px;pointer-events:none}
.hr-wf-mate svg{width:100%;height:100%;fill:currentColor}
.hr-wf-stamp{position:absolute;left:50%;bottom:4px;transform:translateX(-50%) rotate(-8deg);padding:0 4px;border:2px solid #8fd3a8;border-radius:4px;background:#141519;color:#8fd3a8;font-size:10px;font-weight:800;line-height:13px;white-space:nowrap;pointer-events:none}
.hr-wf-stamp.wolf{border-color:#ff8a8a;color:#ff8a8a}
.hr-wf-dead{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(20,21,25,.6);color:#ffb3b3;font-size:11px;font-weight:800;pointer-events:none}
.hr-wf-name{max-width:100%;font-size:11px;font-weight:600;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-wf-status{max-width:100%;min-height:15px;padding:0 6px;border-radius:8px;font-size:10px;font-weight:700;line-height:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-wf-status:empty{visibility:hidden}
.hr-wf-status.mark.wolf{background:#ff9a9a;color:#141519}
.hr-wf-status.mark.good{background:#8fd3a8;color:#141519}
.hr-wf-status.mark.doubt{background:#c9cbd2;color:#141519}
.hr-wf-seat.me .hr-wf-avatar{border-color:transparent;box-shadow:var(--wf-glow-me)}
.hr-wf-seat.me .hr-wf-name{color:var(--chat-accent,#ff6d97)}
.hr-wf-seat.speaking .hr-wf-avatar{border-color:transparent;box-shadow:var(--wf-glow-speak)}
.hr-wf-seat.speaking .hr-wf-status{background:var(--wf-blue);color:#0f1522}
.hr-wf-seat.next .hr-wf-avatar{border:2px dashed var(--wf-blue)}
.hr-wf-seat.next .hr-wf-status{border:1px dashed var(--wf-blue)}
.hr-wf-seat.voted .hr-wf-status,.hr-wf-seat.tally .hr-wf-status{border:1px solid var(--chat-text,#f2f2f3)}
.hr-wf-seat.role .hr-wf-status{border:1px solid var(--chat-border,#33353b)}
.hr-wf-seat.role.wolf .hr-wf-status{border:1.5px solid var(--chat-danger,#e5484d);color:var(--chat-danger,#e5484d)}
.hr-wf-seat.target .hr-wf-avatar{outline:2.5px dashed var(--chat-text,#f2f2f3);outline-offset:2px}
.hr-wf-seat.victim .hr-wf-avatar{outline:2.5px dashed var(--chat-danger,#e5484d);outline-offset:2px}
.hr-wf-seat.out{opacity:.75}
.hr-wf-seat.out .hr-wf-avatar{filter:grayscale(.85) brightness(.65)}
.hr-wf-seat.out .hr-wf-avatar{cursor:pointer}
/* side: tabs (wide only), the log and the advisor */
.hr-wf-side{position:relative;flex:1 1 0%;min-height:0;min-width:0;display:flex;flex-direction:column;border-top:1px solid var(--chat-border,#33353b)}
.hr-wf-sidetabs{display:none;flex:none;gap:4px;padding:0 12px;border-bottom:1px solid var(--chat-border,#33353b);overflow-x:auto;scrollbar-width:none}
.hr-wf-sidetab{flex:none;min-height:44px;padding:0 12px;border:0;border-bottom:2px solid transparent;background:none;color:var(--chat-text-muted,#a9abb2);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
.hr-wf-sidetab[aria-selected="true"]{color:var(--chat-text,#f2f2f3);border-bottom-color:var(--chat-accent,#ff6d97)}
.hr-wf-logbox,.hr-wf-advbox{flex:1 1 0%;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:10px 12px}
/* log: AI talk left in grey, the player right in the accent, decisions dashed, results centred in blue */
.hr-wf-log{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.hr-wf-log li.head{align-self:center;font-size:12px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-log li.head::before{content:"— "}.hr-wf-log li.head::after{content:" —"}
.hr-wf-msg{display:flex;flex-direction:column;gap:2px;min-width:0;max-width:100%;line-height:1.5;overflow-wrap:anywhere}
.hr-wf-who{font-size:12px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-bubble{white-space:pre-line}
.hr-wf-msg.ai{flex-direction:row;align-items:flex-start;gap:8px}
.hr-wf-mini{position:relative;flex:none;width:32px;height:32px;padding:0;border:1.5px solid var(--char,#454a5c);border-radius:50%;background:var(--face,none) var(--mat,50% 20%)/var(--msize,cover) no-repeat,var(--char,#454a5c);color:#f2f2f3;font:inherit;cursor:pointer}
.hr-wf-mininum{position:absolute;right:-4px;bottom:-4px;min-width:15px;height:15px;padding:0 3px;border-radius:8px;background:rgba(16,18,30,.9);font-size:10px;font-weight:800;line-height:15px;text-align:center}
.hr-wf-msgbody{min-width:0;max-width:calc(100% - 40px);display:flex;flex-direction:column;gap:2px}
.hr-wf-msg.ai .hr-wf-bubble{padding:8px 10px;border-radius:4px 14px 14px 14px;background:var(--chat-surface,#1e1f24);border:1px solid var(--chat-border,#33353b);border-left:3px solid var(--char,var(--chat-border,#33353b))}
.hr-wf-msg.me{align-self:flex-end;align-items:flex-end;max-width:82%}
.hr-wf-msg.me .hr-wf-who{color:var(--chat-accent,#ff6d97)}
.hr-wf-msg.me .hr-wf-bubble{padding:8px 10px;border-radius:12px 4px 12px 12px;background:color-mix(in srgb,var(--chat-accent,#ff6d97) 15%,var(--chat-bg,#17181a));border:1px solid var(--chat-accent,#ff6d97)}
.hr-wf-msg.act{align-self:flex-end;flex-direction:row;flex-wrap:wrap;align-items:baseline;gap:6px;max-width:88%;padding:5px 10px;border-radius:10px;border:1.5px dashed var(--chat-accent,#ff6d97);font-size:12px}
.hr-wf-msg.act .hr-wf-who{color:var(--chat-accent,#ff6d97);font-weight:700}
.hr-wf-msg.sys,.hr-wf-msg.secret{align-self:stretch;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--wf-blue) 13%,var(--chat-bg,#17181a));border:1px solid color-mix(in srgb,var(--wf-blue) 45%,var(--chat-bg,#17181a));font-size:13px;text-align:center}
.hr-wf-msg.secret{text-align:left}.hr-wf-msg.secret .hr-wf-who{color:var(--wf-blue);font-weight:700}
.hr-wf-msg.loud{font-weight:700}
.hr-wf-msg.pack{align-self:flex-start;max-width:88%;padding:6px 10px;border-radius:10px;border:1px dashed var(--chat-danger,#e5484d);font-size:13px}
.hr-wf-msg.fallback{flex-direction:row;align-items:center;gap:8px;padding:4px 8px;border-radius:8px;border:1.5px dashed var(--chat-text-muted,#a9abb2);font-size:13px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-fb{flex:none;min-width:22px;padding:1px 6px;border-radius:999px;background:var(--chat-text-muted,#a9abb2);color:var(--chat-bg,#17181a);font-size:11px;font-weight:800;text-align:center;line-height:1.4}
.hr-wf-bubble.typing::after{content:"▍";animation:hr-wf-blink 1s steps(2) infinite}
@keyframes hr-wf-blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.hr-wf-bubble.typing::after{display:none}}
.hr-wf-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:2px}
.hr-wf-ctag{padding:1px 8px;border-radius:999px;font-weight:700;border:1px solid var(--chat-border,#33353b);font-size:11px;line-height:1.5;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-ctag.claim{border-color:#d9a92e;color:color-mix(in srgb,#e8b730 70%,var(--chat-text,#f2f2f3))}
.hr-wf-ctag.wolf{border-color:var(--chat-danger,#e5484d);color:color-mix(in srgb,var(--chat-danger,#e5484d) 75%,var(--chat-text,#f2f2f3))}
.hr-wf-ctag.good{border-color:#3fae6a;color:color-mix(in srgb,#3fae6a 75%,var(--chat-text,#f2f2f3))}
.hr-wf-quote{flex-direction:column;align-items:stretch!important;gap:4px!important;padding:12px 14px;border-radius:14px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);display:flex}
.hr-wf-quote small,.hr-wf-title small{color:var(--chat-text-muted,#a9abb2);font-size:12px}
.hr-wf-quote q{font-size:16px;font-weight:600;line-height:1.5}
.hr-wf-quote cite{font-style:normal;font-size:12px;color:var(--chat-text-muted,#a9abb2);text-align:right}
.hr-wf-quote .hr-wf-btn--link{align-self:flex-start;padding:0;min-height:40px}
.hr-wf-title{display:flex;flex-direction:column;align-items:flex-start!important;gap:4px!important;padding:4px 2px}
.hr-wf-chip{display:inline-block;padding:2px 12px;border-radius:999px;border:1.5px solid var(--chat-accent,#ff6d97);font-weight:700}
/* the person panel: a bottom sheet over the board, or a column over the side in the wide layout */
.hr-wf-pwrap{position:absolute;inset:0;z-index:15;display:flex;flex-direction:column;justify-content:flex-end;background:rgba(0,0,0,.45)}
.hr-wf-person{position:relative;display:flex;flex-direction:column;min-height:0;max-height:88%;border-radius:20px 20px 0 0;border-top:1px solid var(--chat-border,#33353b);background:var(--chat-modal-bg,var(--chat-bg,#17181a));color:var(--chat-modal-text,var(--chat-text,#f2f2f3));overflow:hidden}
.hr-wf-ptop{flex:none;display:flex;gap:12px;padding:14px 8px 10px 16px}
.hr-wf-part{flex:none;width:68px;height:80px;border-radius:14px;overflow:hidden;background:var(--face,none) var(--pos,50% 18%)/cover no-repeat,var(--char,#454a5c);box-shadow:var(--wf-card-shadow)}
.hr-wf-pinfo{flex:1 1 0%;min-width:0;display:flex;flex-direction:column;gap:4px}
.hr-wf-pinfo h3{margin:0;font-size:17px;line-height:1.3}
.hr-wf-pline{margin:0;font-size:12px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-ptop .hr-wf-close{position:static;flex:none}
.hr-wf-pbody{flex:1 1 0%;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:8px;padding:0 16px calc(14px + env(safe-area-inset-bottom))}
.hr-wf-marks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.hr-wf-markbtn{min-height:44px;padding:0 4px;border-radius:10px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.hr-wf-markbtn.on{border-width:2px;border-color:var(--chat-text,#f2f2f3)}
.hr-wf-markbtn.on.wolf{border-color:var(--chat-danger,#e5484d);color:var(--chat-danger,#e5484d)}
.hr-wf-markbtn.on.good{border-color:#3fae6a}
.hr-wf-plabel{font-size:12px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-input.hr-wf-noteinput{flex:none;height:44px;padding:0 10px;border-radius:10px;border:1px solid var(--chat-border,#33353b);background:var(--chat-bg,#17181a)}
.hr-wf-input.hr-wf-noteinput:focus-visible{border-color:var(--chat-accent,#ff6d97)}
.hr-wf-ptabs{flex:none;display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--chat-border,#33353b)}
.hr-wf-prows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.hr-wf-prows li{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:10px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.hr-wf-prows li.vote{background:color-mix(in srgb,var(--wf-blue) 12%,var(--chat-bg,#17181a));border-color:color-mix(in srgb,var(--wf-blue) 40%,var(--chat-bg,#17181a))}
.hr-wf-prows li.empty{border:0;background:none;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-prows small{font-size:11px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-advisor h3{margin:0 0 6px;font-size:14px}
.hr-wf-advfail{color:var(--chat-text-muted,#a9abb2)}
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
.hr-wf-field{display:flex;align-items:flex-end;gap:8px;min-height:48px;padding:0 12px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);min-width:0}
.hr-wf-input{flex:1;min-width:0;box-sizing:border-box;min-height:46px;max-height:132px;padding:12px 0;border:0;background:none;color:inherit;font:inherit;font-size:16px;line-height:22px;resize:none;overflow-y:auto}
.hr-wf-input:focus-visible{outline:none}
.hr-wf-field:focus-within{border-color:var(--chat-accent,#ff6d97)}
.hr-wf-count{flex:none;padding-bottom:15px;font-size:12px;line-height:16px;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-count.over{color:var(--chat-danger,#e5484d);font-weight:700}
.hr-wf-field.over,.hr-wf-field.over:focus-within{border-color:var(--chat-danger,#e5484d)}
.hr-wf-actions,.hr-wf-row{display:flex;gap:8px;flex-wrap:wrap;min-width:0}
.hr-wf-actions>.hr-wf-btn:not(.hr-wf-main-btn):not(.hr-wf-wide){flex:0 1 auto}
.hr-wf-row{flex:1 1 100%}.hr-wf-row>.hr-wf-btn{flex:1}
.hr-wf-advisor{font-size:13px;line-height:1.5}
.hr-wf-advisor p{margin:4px 0}
.hr-wf-advsus{display:flex;gap:6px}.hr-wf-advsus b{flex:none}
.hr-wf-advtip{font-weight:600}
.hr-wf-advisor .hr-wf-btn--link{min-height:36px;padding:0}
.hr-wf-danger{border-color:var(--chat-danger,#e5484d);color:var(--chat-danger,#e5484d)}
/* status row: what to do or whose turn is coming, and the player's role and powers */
.hr-wf-statusrow{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0}
.hr-wf-statusrow .hr-wf-hint{flex:1 1 0%;min-width:0;font-size:12px;text-align:left}
.hr-wf-myrole{flex:none;max-width:58%;font-size:12px;font-weight:600;color:var(--chat-accent,#ff6d97);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-wf-myrole:empty{display:none}
/* wide (landscape phone, unfolded foldable, desktop): table and actions left, a side column right */
@container wf-main (min-width:600px) and (min-aspect-ratio:9/10){
  .hr-wf-steps{display:flex}
  .hr-wf-advbtn{display:none}
  .hr-wf-board{display:grid;grid-template-columns:minmax(0,1fr) var(--sidew);grid-template-rows:minmax(0,1fr) auto}
  .hr-wf-table{grid-column:1;grid-row:1;height:auto;min-height:0;padding:0;container:wf-table/size;background:linear-gradient(var(--wf-scrim),var(--wf-scrim)),var(--wf-bg-day,none) center/cover no-repeat,radial-gradient(ellipse at 50% 50%,color-mix(in srgb,var(--tbl) 75%,var(--chat-bg,#17181a)) 0,var(--chat-bg,#17181a) 74%)}
  .hr-wf-seats{position:absolute;inset:0;display:block}
  .hr-wf-seat{--cw:clamp(34px,min(10.5cqw,15cqh),84px);--ch:calc(var(--cw) * 1.14);position:absolute;left:var(--x);top:var(--y);width:calc(var(--cw) + 24px);transform:translate(-50%,-50%)}
  .hr-wf-name{font-size:12px}
  .hr-wf-table[data-n="10"] .hr-wf-seat,.hr-wf-table[data-n="11"] .hr-wf-seat,.hr-wf-table[data-n="12"] .hr-wf-seat{--cw:clamp(30px,min(8.5cqw,12cqh),70px)}
  .hr-wf-centre{position:absolute;left:25%;right:25%;top:31%;bottom:31%;width:auto;flex-direction:column;gap:2px;white-space:normal;font-size:14px}
  .hr-wf-centre b{font-size:12px}
  .hr-wf-side{grid-column:2;grid-row:1/3;border-top:0;border-left:1px solid var(--chat-border,#33353b)}
  .hr-wf-sidetabs{display:flex}
  .hr-wf-ops{grid-column:1;grid-row:2}
  .hr-wf-pwrap{left:auto;width:var(--sidew);background:none;justify-content:stretch}
  .hr-wf-person{flex:1 1 0%;max-height:none;border-radius:0;border-top:0;border-left:1px solid var(--chat-border,#33353b)}
}
/* short (height < 520, not wide): one scrolling row of small cards, the speaker line under it */
@container wf-main (max-height:519.98px) and ((max-width:599.98px) or (max-aspect-ratio:8999/10000)){
  .hr-wf-card__art{display:none}
  .hr-wf-head{min-height:40px;padding:2px 8px}
  .hr-wf-phase{font-size:14px}
  .hr-wf-sub{display:none}
  .hr-wf-advbtn{min-height:32px;padding:0 10px;font-size:12px}
  .hr-wf-table{height:auto;padding:5px 8px}
  .hr-wf-seats{display:flex;gap:6px;height:auto;overflow-x:auto;scrollbar-width:none}
  .hr-wf-seat{--cw:44px;--ch:46px;order:var(--o);flex:none;width:46px}
  .hr-wf-name,.hr-wf-centre{display:none}
  .hr-wf-avatar{border-radius:10px}
  .hr-wf-no{min-width:15px;height:15px;font-size:10px;line-height:15px;left:2px;top:2px}
  .hr-wf-badge{height:15px;font-size:9px;line-height:15px;right:2px;top:2px;padding:0 3px}
  .hr-wf-stamp{font-size:9px;line-height:11px;bottom:2px}
  .hr-wf-strip{display:block}
  .hr-wf-side{border-top:0}
  .hr-wf-logbox,.hr-wf-advbox{padding:8px}
  .hr-wf-log{gap:8px}
  .hr-wf-msg.ai .hr-wf-bubble,.hr-wf-msg.me .hr-wf-bubble{padding:6px 9px}
  .hr-wf-mini{width:28px;height:28px}
  .hr-wf-ops .hr-wf-chips{display:none}
  .hr-wf-statusrow .hr-wf-hint{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px}
  .hr-wf-myrole{font-size:11px}
  .hr-wf-person{max-height:100%;border-radius:14px 14px 0 0}
  .hr-wf-ptop{padding:8px 6px 6px 10px;gap:8px}
  .hr-wf-part{width:40px;height:46px;border-radius:10px}
  .hr-wf-pinfo h3{font-size:15px}
  .hr-wf-pline{display:none}
  .hr-wf-pbody{padding:0 10px 8px;gap:6px}
  .hr-wf-markbtn{min-height:40px}
}
/* height tier: mid (420 <= H < 700) */
@container wf-root (max-height:699.98px) and (min-height:420px){
  .hr-wf-ops{gap:6px;padding:6px 12px calc(8px + env(safe-area-inset-bottom))}
  .hr-wf-opstop,.hr-wf-opsbottom{gap:6px}
  .hr-wf-main-btn,.hr-wf-wide{min-height:44px}
  .hr-wf-field{min-height:44px}
  .hr-wf-input{min-height:42px;padding:10px 0}
  .hr-wf-count{padding-bottom:13px}
  .hr-wf-hint{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
  .hr-wf-ops .hr-wf-chips{padding-bottom:0}
  .hr-wf-ops .hr-wf-chipbtn{min-height:40px;height:40px;padding:0 12px;display:inline-flex;align-items:center;white-space:nowrap;-webkit-line-clamp:unset;max-width:220px}
}
/* keep field + primary send button on one row when H < 600 so 360x560 / 600x480 / 830x590 preserve board height */
@container wf-root (max-height:599.98px){
  .hr-wf-ops.has-field-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:8px}
  .hr-wf-ops.has-field-row .hr-wf-opstop{grid-column:1/-1}
  .hr-wf-ops.has-field-row .hr-wf-field{grid-column:1;min-height:44px;max-width:none;margin-left:0;margin-right:0}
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
  .hr-wf-field{min-height:44px}
  .hr-wf-input{min-height:42px;padding:10px 0}
  .hr-wf-count{padding-bottom:13px}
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
.hr-wf-seatmodels{display:flex;flex-direction:column;gap:8px;width:100%;max-width:340px;min-width:0}
.hr-wf-seatmodels__head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.hr-wf-seatmodels__count{font-size:13px;font-variant-numeric:tabular-nums;color:var(--chat-text-muted,#a9abb2)}
.hr-wf-seatmodels__all{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.hr-wf-seatmodels__btn{font-size:13px;font-weight:600;white-space:normal;line-height:1.25;padding:4px 10px}
.hr-wf-seatmodels__btn[aria-disabled="true"],.hr-wf-seatmodel[aria-disabled="true"]{opacity:.6;cursor:default}
.hr-wf-seatmodels__fail{margin:0;color:var(--chat-danger,#e5484d)}
.hr-wf-seatmodels__list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.hr-wf-seatmodel{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:6px 10px;border-radius:12px;border:1px solid var(--chat-border,#33353b);background:var(--chat-surface,#1e1f24);color:var(--chat-text,#f2f2f3);font:inherit;text-align:left;cursor:pointer}
.hr-wf-seatmodel__no{flex:none;min-width:44px;padding:3px 8px;border-radius:999px;background:color-mix(in srgb,var(--chat-text,#f2f2f3) 12%,transparent);font-size:12px;font-weight:700;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
.hr-wf-seatmodel__text{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.hr-wf-seatmodel__name{display:flex;align-items:center;gap:6px;min-width:0}
.hr-wf-seatmodel__model{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}
.hr-wf-seatmodel__lane{flex:none;padding:0 6px;border:1px solid var(--chat-border,#33353b);border-radius:999px;font-size:12px;line-height:18px}
.hr-wf-seatmodel__sub{font-size:12px;color:var(--chat-text-muted,#a9abb2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hr-wf-model{max-width:100%;font-size:10px;line-height:12px;color:var(--chat-text-muted,#a9abb2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* Short screens pack the seats too tight for a third line; the avatar label and the person panel still name the model. */
@container wf-main (max-height:519.98px){.hr-wf-model{display:none}}
.hr-wf-cast li{display:flex;gap:8px;align-items:baseline;font-size:13px}.hr-wf-cast b{flex:none;min-width:5.5em}.hr-wf-cast span{color:var(--chat-text-muted,#a9abb2);min-width:0;overflow-wrap:anywhere}
.hr-wf-card{flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;height:clamp(160px,52cqh,300px);aspect-ratio:232/300;width:auto;max-width:min(232px,calc(100cqw - 32px));padding:clamp(10px,3cqh,20px);border-radius:18px;border:2px solid var(--chat-text,#f2f2f3);background:var(--wf-role-back,none) center/cover no-repeat,repeating-linear-gradient(135deg,var(--chat-surface,#1e1f24) 0 10px,var(--chat-bg,#17181a) 10px 20px);cursor:pointer;text-align:center}
.hr-wf-card:not(.face){container:wf-card/size}
.hr-wf-card.face{height:auto;aspect-ratio:auto;min-height:clamp(160px,40cqh,220px);width:min(280px,calc(100cqw - 32px));max-width:340px;background:var(--chat-surface,#1e1f24);cursor:default;animation:hr-wf-flip .6s ease-out}
@keyframes hr-wf-flip{from{transform:rotateY(90deg)}to{transform:none}}
@media (prefers-reduced-motion:reduce){.hr-wf-card.face{animation:hr-wf-fade .3s}}
@keyframes hr-wf-fade{from{opacity:0}}
.hr-wf-card__art{flex:none;width:100%;aspect-ratio:464/280;border-radius:12px;background:var(--art,none) center 38%/cover no-repeat}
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
.hr-wf-sheet.hr-wf-saves{padding:0 0 env(safe-area-inset-bottom);overflow:hidden}
.hr-wf-saves>.hr-slots{max-width:none;flex:1 1 auto;min-height:0;border-radius:inherit}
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
