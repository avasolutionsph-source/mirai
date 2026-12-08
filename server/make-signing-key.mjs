// One-time: create the ECDSA P-256 key that signs MIRAI activations.
// Private half -> secrets/mirai-signing-key.json (never commit; set it as the MIRAI_SIGNING_JWK secret).
// Public half  -> printed; it lives in app/js/config.js so the app can check activations offline.
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
const out = new URL('../secrets/mirai-signing-key.json', import.meta.url);
if (existsSync(out)) { console.error('secrets/mirai-signing-key.json already exists — refusing to overwrite (every installed app trusts it).'); process.exit(1); }
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
mkdirSync(new URL('../secrets/', import.meta.url), { recursive: true });
writeFileSync(out, JSON.stringify(priv));
console.log(JSON.stringify({ kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }));
