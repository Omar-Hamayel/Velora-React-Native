// Web and tests: no phone health app.
export function nativeHealthCapability() {
  return "unavailable";
}
export function nativeProvider() {
  throw Error("unavailable");
}
