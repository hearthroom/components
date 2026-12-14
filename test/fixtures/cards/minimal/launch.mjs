// Fixture launch rule: a relative import the build must bundle.
import { greet } from './lib/greet.mjs';
const MANIFEST = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const ENGINE = /*hr:engine*/'phaser'/*/hr:engine*/;
window.__fixture = { text: greet(ENGINE), keys: Object.keys(MANIFEST.assets) };
