// Fixture launch rule: a relative import the build must bundle.
import { greet, title } from './lib/greet.mjs';
const MANIFEST = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const ENGINE = /*hr:engine*/'phaser'/*/hr:engine*/;
window.__fixture = { text: greet(ENGINE), title, keys: Object.keys(MANIFEST.assets) };
