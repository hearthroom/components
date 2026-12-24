const manifest = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const engine = /*hr:engine*/'dom'/*/hr:engine*/;
void import(new URL(manifest.assets.app.url, location.href).href).then((m) => m.play(engine));
