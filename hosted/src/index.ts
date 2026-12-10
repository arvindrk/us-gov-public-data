// Preloaded before the server in the Docker image (node --import), so hosted-only setup runs first.
// Its dependencies belong in hosted/package.json: the published package never sees them.
// It imports the server's modules from ../dist, the same files dist/server.js loads, so both share one instance.
import "./telemetry.js";
import { startResponseLog } from "./response-log.js";

startResponseLog();
