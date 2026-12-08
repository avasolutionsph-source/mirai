/* MIRAI website — set these after deploying the license service. */
window.MIRAI_CONFIG = Object.assign({
    API: 'https://wclxeglgxblfxfykhzrg.supabase.co/functions/v1/mirai-license',
    APP_URL: 'app/',
    DOWNLOAD_URL: 'downloads/MIRAI-Setup.exe',
    SUPPORT_EMAIL: 'support@miraipos.net',
    DEV: false
}, window.MIRAI_CONFIG || {});
