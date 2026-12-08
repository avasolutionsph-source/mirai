/* MIRAI — where the license service lives and the PUBLIC key that signs activations.
 * The public key is safe to ship: it can only CHECK a signature, never make one. */
window.MIRAI_CONFIG = Object.assign({
    API: 'https://wclxeglgxblfxfykhzrg.supabase.co/functions/v1/mirai-license',
    SITE: 'https://miraipos.netlify.app/',
    PUBLIC_JWK: {"kty":"EC","crv":"P-256","x":"tnTPW_9VLJz4h5zagJ0IvKWtv_0jF3kdAzzFQWT6-Oc","y":"BdgmCwsHjETnYlGonZi2I62g7yAhht4fqX8UgfQbQeI"}
}, window.MIRAI_CONFIG || {});
