// AI Roulette page styles. Colours come from the host's --chat-* tokens so the card follows
// the chat page in both modes. Live shells are filled danger circles, blanks are hollow and
// unknown chambers are dashed: shape and text carry the meaning, never colour alone.
export default `
.hr-card-roulette{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;background:var(--chat-bg,#17181a);color:var(--chat-text,#fff);font:14px/1.45 system-ui,-apple-system,"PingFang TC","Noto Sans TC",sans-serif;-webkit-tap-highlight-color:transparent}
.hr-card-roulette *{box-sizing:border-box}
.hr-card-roulette [hidden]{display:none!important}
.hr-card-roulette:lang(ja){line-break:strict;word-break:auto-phrase}
.hr-card-roulette:lang(ko){word-break:keep-all}
.hr-rl-main{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}
.hr-rl-loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--chat-text-muted,#c5c5c5)}
.hr-rl-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:12px;border:1px solid var(--chat-border,#333);background:var(--chat-surface,#1e1f24);color:inherit;font:inherit;font-weight:600;cursor:pointer}
.hr-rl-btn--primary{border-color:transparent;background:var(--chat-accent,#ff6d97);color:#17171c}
.hr-rl-btn--link{border:0;background:none;color:var(--chat-accent,#ff6d97);min-height:44px}
.hr-rl-btn:focus-visible,.hr-rl-seat:focus-visible{outline:2px solid var(--chat-accent,#ff6d97);outline-offset:2px}
.hr-rl-btn[aria-disabled="true"],.hr-rl-btn--primary[aria-disabled="true"]{background:var(--chat-surface,#1e1f24);border-color:var(--chat-border,#333);color:var(--chat-text-muted,#c5c5c5);cursor:default}
.hr-rl-key{position:absolute;top:6px;right:8px;min-width:20px;padding:0 5px;border-radius:5px;border:1px solid currentColor;font:600 11px/16px ui-monospace,SFMono-Regular,Menlo,monospace;opacity:.7}
@media (pointer:coarse){.hr-rl-key{display:none}}
/* table */
.hr-rl-table{flex:1;min-height:0;display:flex;flex-direction:column;width:100%;max-width:760px;margin:0 auto}
.hr-rl-seats{flex:none;display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:8px;padding:12px 12px 0;margin-top:auto}
.hr-rl-seats.four{grid-template-columns:repeat(2,minmax(0,1fr))}
@media (min-width:700px){.hr-rl-seats.four{grid-template-columns:repeat(4,minmax(0,1fr))}}
.hr-rl-seat{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-height:128px;min-width:0;padding:10px;border-radius:14px;border:2px solid var(--chat-border,#333);background:var(--chat-surface,#1e1f24);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:border-color .3s}
.hr-rl-seat[aria-disabled="true"]{cursor:default}
.hr-rl-seat__top{display:flex;align-items:center;justify-content:space-between;width:100%;gap:4px;min-height:24px}
.hr-rl-num{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:var(--chat-bg,#17181a);font-size:12px;font-weight:700}
.hr-rl-badge{font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;white-space:nowrap}
.hr-rl-model{font-size:13px;font-weight:600;line-height:1.3;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.hr-rl-style{font-size:12px;color:var(--chat-text-muted,#c5c5c5)}
.hr-rl-hearts{display:inline-flex;gap:2px;color:var(--chat-danger,#e5484d)}
.hr-rl-hearts svg{width:20px;height:20px}
.hr-rl-dots{display:inline-flex;gap:3px}
.hr-rl-dots i{width:5px;height:5px;border-radius:50%;background:currentColor;animation:hr-rl-dot 1s infinite}
.hr-rl-dots i:nth-child(2){animation-delay:.15s}.hr-rl-dots i:nth-child(3){animation-delay:.3s}
@keyframes hr-rl-dot{0%,100%{opacity:.25}50%{opacity:1}}
.hr-rl-seat.turn{border:2px solid var(--chat-accent,#ff6d97)}
.hr-rl-seat.turn .hr-rl-num{background:var(--chat-accent,#ff6d97);color:#17171c}
.hr-rl-seat.target{border:2px dashed var(--chat-text,#fff)}
.hr-rl-seat.target .hr-rl-badge{border:1px solid currentColor}
.hr-rl-seat.hit{border:2px solid var(--chat-danger,#e5484d)}
.hr-rl-seat.hit .hr-rl-badge{background:var(--chat-danger,#e5484d);color:#fff}
.hr-rl-seat.blank .hr-rl-badge{background:var(--chat-text,#fff);color:var(--chat-bg,#17181a)}
.hr-rl-seat.out{border-style:dashed;opacity:.62}
.hr-rl-seat.out .hr-rl-model{text-decoration:line-through}
/* centre */
.hr-rl-centre{flex:none;min-height:0;display:flex;flex-direction:column;gap:12px;padding:16px 12px 12px;overflow:auto;margin-bottom:auto}
.hr-rl-bubble{display:flex;align-items:center;gap:8px;min-height:56px;padding:8px 12px;border-radius:14px;background:var(--chat-surface,#1e1f24);font-size:14px}
.hr-rl-bubble__who{flex:none;max-width:45%;padding:2px 8px;border-radius:999px;border:1px solid var(--chat-border,#333);font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-rl-bubble__text{min-width:0;overflow-wrap:anywhere}
.hr-rl-mag{display:flex;align-items:center;gap:14px;padding:12px;border-radius:14px;border:1px solid var(--chat-border,#333)}
.hr-rl-mag svg.drum{flex:none;width:120px;height:120px}
.hr-rl-mag svg.drum g.spin{transition:transform .45s ease}
.hr-rl-mag__lines{display:flex;flex-direction:column;gap:6px;min-width:0;font-size:13px}
.hr-rl-mag__lines b{font-size:15px}
.hr-rl-shells{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;vertical-align:middle}
.hr-rl-shells svg{width:14px;height:14px}
.live{color:var(--chat-danger,#e5484d)}
/* action bar */
.hr-rl-actions{flex:none;display:flex;flex-direction:column;justify-content:flex-end;min-height:130px;box-sizing:border-box;gap:8px;padding:12px;border-top:1px solid var(--chat-border,#333);background:var(--chat-bg,#17181a)}
.hr-rl-shoot{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.hr-rl-shoot .hr-rl-btn{flex-direction:column;gap:2px;min-height:58px;border-radius:16px;padding:6px 12px}
.hr-rl-shoot .hr-rl-btn small{font-weight:400;font-size:12px;opacity:.8;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hr-rl-shoot .self{border-color:var(--chat-text,#fff)}
/* overlays */
.hr-rl-shade{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb,#000 55%,transparent);overflow:auto}
.hr-rl-load{width:100%;max-width:420px;padding:20px;border-radius:16px;background:var(--chat-modal-surface,var(--chat-surface,#2c2e32));text-align:center}
.hr-rl-load h2{margin:4px 0 12px;font-size:20px}
.hr-rl-load .hr-rl-shells svg{width:22px;height:22px}
.hr-rl-result{width:100%;max-width:820px;max-height:100%;overflow:auto;padding:20px;border-radius:16px;background:var(--chat-modal-surface,var(--chat-surface,#2c2e32))}
.hr-rl-result h2{margin:6px 0 14px;font-size:22px;overflow-wrap:anywhere}
.hr-rl-champ{display:inline-block;padding:2px 10px;border-radius:999px;background:var(--chat-accent,#ff6d97);color:#17171c;font-size:12px;font-weight:700}
.hr-rl-cards{display:grid;grid-template-columns:1fr;gap:10px}
@media (min-width:700px){.hr-rl-cards{grid-template-columns:repeat(3,minmax(0,1fr))}}
.hr-rl-card{padding:12px;border-radius:14px;border:1px solid var(--chat-border,#333)}
.hr-rl-card.win{border:2px solid var(--chat-accent,#ff6d97)}
.hr-rl-card dl{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;margin:8px 0 0;font-size:13px}
.hr-rl-card dt{color:var(--chat-text-muted,#c5c5c5)}
.hr-rl-card dd{margin:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.hr-rl-result__actions{position:sticky;bottom:-20px;display:grid;grid-template-columns:1fr;gap:8px;margin:16px -20px -20px;padding:12px 20px calc(20px + env(safe-area-inset-bottom));background:var(--chat-modal-surface,var(--chat-surface,#2c2e32));border-top:1px solid var(--chat-border,#333)}
.hr-rl-result__actions>.hr-rl-btn--primary{grid-column:1/-1;min-height:52px}
@media (min-width:600px){.hr-rl-result__actions{grid-template-columns:auto auto;justify-content:start}.hr-rl-result__actions>.hr-rl-btn--primary{grid-column:auto}}
/* table setup panel, keeps the roster mounted while hidden */
.hr-rl-sheet{display:flex;flex-direction:column;gap:12px;width:100%;max-width:560px;max-height:100%;padding:16px;border-radius:16px;background:var(--chat-modal-surface,var(--chat-surface,#2c2e32))}
.hr-rl-roster{min-height:0;overflow:auto}
.hr-rl-sheet>.hr-rl-btn{flex:none;min-height:48px}
/* seats before the first shot */
.hr-rl-seat--add{align-items:center;justify-content:center;border-style:dashed;color:var(--chat-text-muted,#c5c5c5);min-height:96px}
.hr-rl-plus{font-size:24px;line-height:1}
.hr-rl-say-slot{display:flex;align-items:flex-start;width:100%;height:42px;margin-top:4px;overflow:hidden}
.hr-rl-say.empty{visibility:hidden}
.hr-rl-say{position:relative;max-width:100%;padding:4px 8px;border-radius:10px;background:var(--chat-bg,#17181a);font-size:12px;line-height:1.35}
.hr-rl-say__text{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.hr-rl-pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.hr-rl-pair .hr-rl-btn{min-height:46px}
.hr-rl-go{display:flex;width:100%;min-height:54px;font-size:16px}
/* next-shot odds */
.hr-rl-odds{display:flex;flex-direction:column;gap:4px}
.hr-rl-odds__text{font-weight:600;font-variant-numeric:tabular-nums}
.hr-rl-odds__bar{display:block;width:100%;height:6px;border-radius:999px;background:var(--chat-border,#333);overflow:hidden}
.hr-rl-odds__bar i{display:block;height:100%;border-radius:inherit;background:var(--chat-text-muted,#c5c5c5);transition:width .3s}
.hr-rl-odds[data-level="high"] .hr-rl-odds__bar i{background:color-mix(in srgb,var(--chat-danger,#e5484d) 70%,#f5a524)}
.hr-rl-odds[data-level="certain"] .hr-rl-odds__bar i{background:var(--chat-danger,#e5484d);animation:hr-rl-blink .8s infinite}
@keyframes hr-rl-blink{50%{opacity:.35}}
/* the drum sways between targets while an AI decides */
.hr-rl-mag svg.drum.sway{animation:hr-rl-sway 1.6s ease-in-out infinite}
@keyframes hr-rl-sway{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}
/* something to do while an AI decides */
.hr-rl-chatter,.hr-rl-guess{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.hr-rl-guess{flex-wrap:nowrap}.hr-rl-guess__label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hr-rl-guess .hr-rl-chip{flex:none}
.hr-rl-chatter+.hr-rl-shoot,.hr-rl-guess+.hr-rl-pair{margin-top:0}
.hr-rl-guess__label{font-weight:600;margin-right:2px}
.hr-rl-chip{display:inline-flex;align-items:center;gap:4px;min-height:44px;padding:0 12px;border-radius:999px;border:1px solid var(--chat-border,#333);background:var(--chat-surface,#1e1f24);color:inherit;font:inherit;font-size:13px;cursor:pointer}
.hr-rl-chip[aria-pressed="true"]{border:2px solid var(--chat-accent,#ff6d97)}
.hr-rl-chip[aria-disabled="true"]{color:var(--chat-text-muted,#c5c5c5);cursor:default}
.hr-rl-chip:focus-visible{outline:2px solid var(--chat-accent,#ff6d97);outline-offset:2px}
/* low hearts or bad odds: the frame warms up */
.hr-card-roulette.danger .hr-rl-table{box-shadow:inset 0 0 0 2px var(--chat-danger,#e5484d)}
.hr-card-roulette.certain .hr-rl-table{animation:hr-rl-warn 1.2s ease-in-out infinite}
@keyframes hr-rl-warn{50%{box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--chat-danger,#e5484d) 35%,transparent)}}
/* result */
.hr-rl-quote{margin:0 0 14px;padding:12px 14px;border-radius:14px;border:1.5px solid var(--chat-accent,#ff6d97)}
.hr-rl-quote figcaption{font-size:12px;color:var(--chat-text-muted,#c5c5c5)}
.hr-rl-quote blockquote{margin:4px 0;font-size:20px;font-weight:700;line-height:1.35;overflow-wrap:anywhere}
.hr-rl-card__head{display:flex;align-items:center;gap:8px;font-weight:600}
.hr-rl-title{display:inline-block;margin-top:8px;padding:2px 10px;border-radius:999px;border:1px solid currentColor;font-size:12px;font-weight:700}
.hr-rl-card.win .hr-rl-title{border-color:transparent;background:var(--chat-accent,#ff6d97);color:#17171c}
@media (prefers-reduced-motion:reduce){.hr-rl-seat,.hr-rl-mag svg.drum g.spin,.hr-rl-odds__bar i{transition:none}.hr-rl-dots i,.hr-rl-mag svg.drum.sway,.hr-card-roulette.certain .hr-rl-table,.hr-rl-odds[data-level="certain"] .hr-rl-odds__bar i{animation:none}.hr-rl-dots i{opacity:.8}}
.hr-rl-unsure{margin:0 0 8px;text-align:center;font-size:13px;color:var(--chat-text-muted,#a9abb2)}
.hr-rl-bubble.fallback{border:1.5px dashed var(--chat-text-muted,#a9abb2);background:var(--chat-bg,#17181a)}
.hr-rl-bubble.fallback .hr-rl-bubble__who{min-width:24px;text-align:center;border-color:transparent;background:var(--chat-text-muted,#a9abb2);color:var(--chat-bg,#17181a);font-weight:800}
`;
