const fs = require('fs');
const path = require('path');
const solc = require('solc');

const ROOT = path.resolve(__dirname, '..');
const ARTIFACT_PATH = path.join(ROOT, 'src', 'components', 'DiceGame.json');

function findImport(importPath) {
  const candidates = [
    path.join(__dirname, importPath),
    path.join(ROOT, 'node_modules', importPath),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return { contents: fs.readFileSync(file, 'utf8') };
  }
  return { error: `File not found: ${importPath}` };
}

function compile(files = ['DiceGame.sol']) {
  const sources = {};
  for (const rel of files) {
    const full = path.join(__dirname, rel);
    sources[rel] = { content: fs.readFileSync(full, 'utf8') };
  }
  const input = {
    language: 'Solidity',
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'paris',
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'],
        },
      },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImport }));
  const errors = (output.errors || []).filter((e) => e.severity === 'error');
  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  }
  const warnings = (output.errors || []).filter((e) => e.severity !== 'error');
  for (const w of warnings) console.warn(w.formattedMessage);
  return output.contracts;
}

function writeArtifact() {
  const compiled = compile(['DiceGame.sol']);
  const contract = compiled['DiceGame.sol'].DiceGame;
  let existing = {};
  try {
    existing = JSON.parse(fs.readFileSync(ARTIFACT_PATH, 'utf8'));
  } catch (error) {
    existing = {};
  }
  // Never keep the broken legacy Sepolia deployment address with the new ABI
  const legacyAddress = '0x6948a4a01bE823356F563f64ce3CA43Ea3499583';
  const address =
    existing.address && existing.address.toLowerCase() !== legacyAddress.toLowerCase()
      ? existing.address
      : '';
  const artifact = {
    address,
    abi: contract.abi,
    bytecode: `0x${contract.evm.bytecode.object}`,
  };
  fs.writeFileSync(ARTIFACT_PATH, `${JSON.stringify(artifact, null, 2)}\n`);
  return artifact;
}

if (require.main === module) {
  const artifact = writeArtifact();
  console.log(
    `Compiled DiceGame.sol (${artifact.abi.length} ABI entries, ${
      (artifact.bytecode.length - 2) / 2
    } bytes) -> src/components/DiceGame.json`
  );
}

module.exports = { compile, writeArtifact };
