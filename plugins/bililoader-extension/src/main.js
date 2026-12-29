const customCdn = require("./modules/custom-cdn/main.js");
const sleep = require("./modules/sleep/main.js");
const stealth = require("./modules/stealth/main.js");

exports.onActivate = ctx => {
  require("./modules/live-cleanup/inject.js").register(ctx);
  customCdn.register(ctx);
  stealth.onActivate(ctx);
};

exports.onBiliAppReady = sleep.onBiliAppReady;
exports.onBrowserWindowCreated = stealth.onBrowserWindowCreated;
