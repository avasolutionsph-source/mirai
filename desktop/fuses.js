// electron-builder afterPack: switch off Electron features MIRAI never uses, so the installed MIRAI.exe
// cannot be run as a plain Node.js program, take NODE_OPTIONS, open a Node inspector, or load code from
// outside its own app.asar.
const path = require('path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
exports.default = async function (ctx) {
    const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
    await flipFuses(exe, {
        version: FuseVersion.V1,
        [FuseV1Options.RunAsNode]: false,
        [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
        [FuseV1Options.EnableNodeCliInspectArguments]: false,
        [FuseV1Options.OnlyLoadAppFromAsar]: true,
    });
    console.log('  • fuses set on', path.basename(exe));
};
