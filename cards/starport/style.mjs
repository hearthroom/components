// Starport Arena page styles. Colours come from the host's --chat-* tokens so the card
// follows the chat page in both modes; the field itself is drawn by Phaser.
export default `
.hr-card-starport{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;background:var(--chat-bg,#17181a);color:var(--chat-text,#fff);font:14px/1.45 system-ui,-apple-system,"PingFang TC","Noto Sans TC",sans-serif;-webkit-tap-highlight-color:transparent}
.hr-card-starport *{box-sizing:border-box}
.hr-card-stage{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none}
.hr-card-play{position:absolute;inset:0}
.hr-card-starport.monitor .hr-card-play{top:28px}
.hr-card-host{position:absolute;inset:0}
.hr-card-host canvas{display:block}
.hr-card-readout{position:absolute;left:50%;top:10px;z-index:12;transform:translateX(-50%);display:flex;align-items:center;gap:12px;height:40px;padding:0 6px 0 16px;border-radius:999px;border:1px solid var(--chat-border,#333);background:color-mix(in srgb,var(--chat-bg,#17181a) 78%,transparent);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;transition:opacity .2s}
.hr-card-readout.paused{opacity:.55}
.hr-card-readout__time{font-size:20px;font-weight:700}
.hr-card-readout__score{font-size:18px;font-weight:700}
.hr-card-readout__combo{padding:3px 10px;border-radius:999px;background:var(--chat-accent,#ff6d97);color:#17171c;font-size:13px;font-weight:700}
.hr-card-readout__combo[hidden]{display:none}
.hr-card-readout:not(:has(.hr-card-readout__combo:not([hidden]))){padding-right:16px}
.hr-card-shade{position:absolute;inset:0;z-index:25;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb,var(--chat-bg,#17181a) 62%,transparent)}
.hr-card-shade[hidden]{display:none}
.hr-card-result{width:100%;max-width:380px;padding:20px;border-radius:16px;border:1px solid var(--chat-border,#333);background:var(--chat-surface,#1e1f24);box-shadow:0 12px 40px rgba(0,0,0,.35);text-align:center}
.hr-card-result h2{margin:0;font-size:16px;font-weight:600;color:var(--chat-text-muted,#c5c5c5)}
.hr-card-result__score{margin:6px 0 2px;font-size:44px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}
.hr-card-result__label{margin:0 0 14px;font-size:13px;color:var(--chat-text-muted,#c5c5c5)}
.hr-card-result dl{display:grid;grid-template-columns:1fr auto;gap:8px 12px;margin:0 0 18px;padding:12px 14px;border-radius:12px;background:var(--chat-bg,#17181a);text-align:start}
.hr-card-result dt{color:var(--chat-text-muted,#c5c5c5)}
.hr-card-result dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;text-align:end}
.hr-card-btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;margin-top:10px;padding:0 16px;border-radius:999px;border:1px solid var(--chat-border,#333);background:var(--chat-bg,#17181a);color:var(--chat-text,#fff);font:inherit;font-size:15px;font-weight:600;cursor:pointer}
.hr-card-btn--primary{min-height:52px;border:0;background:var(--chat-accent,#ff6d97);color:#17171c}
.hr-card-btn--link{min-height:44px;border:0;background:none;color:var(--chat-accent,#ff6d97)}
.hr-card-btn:focus-visible{outline:2px solid var(--chat-accent,#ff6d97);outline-offset:2px}
.hr-card-replay{position:absolute;left:50%;top:10px;z-index:24;transform:translateX(-50%);display:flex;align-items:center;gap:10px;height:40px;padding:0 4px 0 14px;border-radius:999px;border:1px solid var(--chat-border,#333);background:color-mix(in srgb,var(--chat-bg,#17181a) 86%,transparent);white-space:nowrap}
.hr-card-replay[hidden]{display:none}
.hr-card-replay::before{content:'';width:8px;height:8px;border-radius:50%;background:var(--chat-accent,#ff6d97)}
.hr-card-replay button{position:relative;height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--chat-border,#333);background:var(--chat-surface,#1e1f24);color:inherit;font:inherit;font-weight:600;cursor:pointer}
.hr-card-replay button::before{content:'';position:absolute;inset:-4px 0}
.hr-card-starport.replaying .hr-vi{display:none}
.hr-card-starport.replaying .hr-card-readout{display:none}
.hr-card-loading[hidden]{display:none}
.hr-card-loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--chat-text-muted,#c5c5c5)}
.hr-card-starport:lang(ja) .hr-card-result{word-break:auto-phrase;line-break:strict}
.hr-card-starport:lang(ko) .hr-card-result{word-break:keep-all}
@media (prefers-reduced-motion:reduce){.hr-card-readout{transition:none}}
`;
