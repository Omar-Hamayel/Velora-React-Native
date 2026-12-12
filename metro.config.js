const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  /[\\/]\.qa[\\/]/,
  /[\\/]android[\\/](app[\\/]build|build|\.gradle|\.cxx)[\\/]/,
];
module.exports = config;
