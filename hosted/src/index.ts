// Preloaded before the server in the Docker image (node --import), so hosted-only setup runs first.
// Its dependencies belong in hosted/package.json: the published package never sees them.
import "./telemetry.js";
