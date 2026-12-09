import { readFile, writeFile } from "node:fs/promises";

const artifactPath = "contracts/out/PledgeVault.sol/PledgeVault.json";
const outputPath = "web/src/lib/pledgevault/bytecode.json";

const artifact = JSON.parse(await readFile(artifactPath, "utf8"));
const rawBytecode = artifact.bytecode?.object;

if (!rawBytecode) {
  throw new Error("PledgeVault deployment bytecode not found. Run forge build first.");
}

const bytecode = rawBytecode.startsWith("0x")
  ? rawBytecode
  : `0x${rawBytecode}`;

await writeFile(
  outputPath,
  JSON.stringify({ bytecode }, null, 2) + "\n"
);

console.log("PledgeVault bytecode exported successfully.");
console.log(`Output: ${outputPath}`);
console.log(`Bytecode length: ${bytecode.length} characters`);
