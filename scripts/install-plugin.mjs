import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const pluginSourceDir = path.join(repoRoot, 'plugin');

function parseArgs(argv) {
  let uninstall = false;
  let targetDir = path.join(
    os.homedir(),
    '.gemini',
    'config',
    'plugins',
    'antigravity-token-meter'
  );

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--uninstall') {
      uninstall = true;
    } else if (arg === '--target' && argv[i + 1]) {
      targetDir = path.resolve(argv[++i]);
    } else if (arg.startsWith('--target=')) {
      targetDir = path.resolve(arg.slice('--target='.length));
    }
  }

  return { uninstall, targetDir };
}

function main() {
  const { uninstall, targetDir } = parseArgs(process.argv.slice(2));

  if (uninstall) {
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
      console.log(`Removed Antigravity plugin from: ${targetDir}`);
    } else {
      console.log(`Plugin not installed at: ${targetDir}`);
    }
    return;
  }

  const serverBundle = path.join(pluginSourceDir, 'bin', 'mcp-server.cjs');
  if (!fs.existsSync(serverBundle)) {
    console.error(
      `Missing ${serverBundle}. Run "npm run build" before installing the plugin.`
    );
    process.exit(1);
  }

  const filesToCopy = [
    'plugin.json',
    'mcp_config.json',
    'README.md',
    path.join('assets', 'logo.svg'),
    path.join('bin', 'mcp-server.cjs')
  ];

  fs.mkdirSync(targetDir, { recursive: true });
  for (const rel of filesToCopy) {
    const src = path.join(pluginSourceDir, rel);
    const dest = path.join(targetDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }

  console.log(`Installed Antigravity Token Meter plugin to:\n  ${targetDir}`);
  console.log('');
  console.log('How to open it in Antigravity (0 agent tokens):');
  console.log('  - Click "Token Meter" in the left sidebar');
  console.log('  - Or open the side pane "+" menu and select "Token Meter"');
}

main();
