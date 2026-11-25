const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const interfaces = Object.entries(os.networkInterfaces())
  .filter(([name]) => !/docker|veth|vmware|virtual|wsl|loopback/i.test(name));
const addresses = interfaces.flatMap(([, values]) => values ?? []);
const address = process.env.VELORA_LAN_IP ?? addresses.find(item => item.family === "IPv4" && !item.internal &&
  /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(item.address))?.address;
if (!address) throw new Error("Connect to the same private network as your phone or set VELORA_LAN_IP.");
const origin = process.env.VELORA_BACKEND_ORIGIN ?? `http://${address}:5218`;
const cli = path.join(path.dirname(require.resolve("expo/package.json")), "bin/cli");
console.log(`VeLora local API ${origin}. Open http://localhost:8081 or scan the Expo Go QR code.`);
const child = spawn(process.execPath, [cli, "start", "--go", "--lan", "--port", "8081", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, EXPO_PUBLIC_API_BASE_URL: origin, REACT_NATIVE_PACKAGER_HOSTNAME: address,
    EXPO_PUBLIC_EXERCISE_SCREENING: "true" },
});
child.on("error", error => { console.error(error.message); process.exitCode = 1; });
child.on("exit", code => { process.exitCode = code ?? 1; });
