// REC-12F: CMake hashes long object paths before Ninja reaches the Windows MAX_PATH limit.
// https://cmake.org/cmake/help/latest/variable/CMAKE_OBJECT_PATH_MAX.html
const { withAppBuildGradle } = require("expo/config-plugins");
function shortenObjectPaths(contents, ninjaPath) {
  contents = contents.replace(/\n\s*\/\/ REC12F_SHORT_NATIVE_PATHS[^\n]*\n\s*externalNativeBuild \{ cmake \{ arguments [^\n]*\n/g, "\n");
  if (ninjaPath && /["\r\n]/.test(ninjaPath)) throw new Error("Invalid Ninja executable path.");
  const ninjaArgument = ninjaPath ? `, "-DCMAKE_MAKE_PROGRAM=${ninjaPath.replaceAll('\\', '/')}"` : "";
  if (!/defaultConfig\s*\{/.test(contents)) throw new Error("Android defaultConfig was not found; short-path setup was not applied.");
  return contents.replace(/defaultConfig\s*\{/, match => match + `
        // REC12F_SHORT_NATIVE_PATHS (portable, no Windows security/policy change)
        externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=250"${ninjaArgument} } }
`);
}
module.exports = (config, options = {}) => withAppBuildGradle(config, c => {
  c.modResults.contents = shortenObjectPaths(c.modResults.contents, options.ninjaPath); return c;
});
module.exports.shortenObjectPaths = shortenObjectPaths;
