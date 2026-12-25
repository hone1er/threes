const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
const { writeArtifact } = require('./compile');

const ARTIFACT_PATH = path.join(__dirname, '..', 'src', 'components', 'DiceGame.json');
const DEFAULT_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';
const DEFAULT_TIMEOUT = 3600; // 1 hour

async function main() {
  const deployerKey = process.env.DEPLOYER_PRIVATE_KEY || process.env.PRIVATE_KEY;
  if (!deployerKey) {
    console.error('Set DEPLOYER_PRIVATE_KEY (hex private key with Sepolia ETH for gas).');
    process.exit(1);
  }

  const rpcUrl = process.env.RPC_URL || DEFAULT_RPC;
  const provider = new ethers.providers.JsonRpcProvider(rpcUrl);
  const deployer = new ethers.Wallet(deployerKey, provider);

  const refereeAddress =
    process.env.REFEREE_ADDRESS ||
    (process.env.REFEREE_PRIVATE_KEY
      ? new ethers.Wallet(process.env.REFEREE_PRIVATE_KEY).address
      : deployer.address);
  const roundTimeout = Number(process.env.ROUND_TIMEOUT || DEFAULT_TIMEOUT);

  const artifact = writeArtifact();
  const network = await provider.getNetwork();
  console.log(`Deploying DiceGame on chain ${network.chainId} from ${deployer.address}`);
  console.log(`  referee:      ${refereeAddress}`);
  console.log(`  roundTimeout: ${roundTimeout}s`);

  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const contract = await factory.deploy(refereeAddress, roundTimeout);
  console.log(`Transaction sent: ${contract.deployTransaction.hash}`);
  await contract.deployed();

  const updated = { ...artifact, address: contract.address };
  fs.writeFileSync(ARTIFACT_PATH, `${JSON.stringify(updated, null, 2)}\n`);
  console.log(`Deployed DiceGame at ${contract.address}`);
  console.log('Saved address and ABI to src/components/DiceGame.json');
  console.log('Make sure the server runs with REFEREE_PRIVATE_KEY matching:', refereeAddress);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
