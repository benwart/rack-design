import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PORT_STANDARDS, PORT_STANDARDS_SCHEMA_VERSION } from "../dist/port-standards.js";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(scriptDir, "../standards/ports.json");

const sortedConnectors = Object.fromEntries(
  Object.keys(PORT_STANDARDS)
    .sort()
    .map((key) => [key, PORT_STANDARDS[key]]),
);

const payload = {
  schemaVersion: PORT_STANDARDS_SCHEMA_VERSION,
  unit: "mm",
  connectors: sortedConnectors,
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
