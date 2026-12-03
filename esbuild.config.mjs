import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const isProduction = process.argv.includes('--production');
const isWatch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const extensionBuildOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  minify: isProduction,
  sourcemap: !isProduction,
  logLevel: 'info'
};

async function buildBrowserBridge(entryPoint) {
  const result = await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    minify: isProduction,
    sourcemap: false,
    logLevel: 'info'
  });
  const output = result.outputFiles?.[0];
  if (!output) {
    throw new Error(`Expected esbuild output for ${entryPoint}`);
  }
  return output.text;
}

if (isWatch) {
  const ctx = await esbuild.context(extensionBuildOptions);
  await ctx.watch();
  console.log('[esbuild] Watching extension for changes...');
} else {
  const [mcpAppBridgeCode, webBridgeCode] = await Promise.all([
    buildBrowserBridge('surfaces/mcp/appBridge.ts'),
    buildBrowserBridge('surfaces/web/webBridge.ts')
  ]);

  await Promise.all([
    esbuild.build(extensionBuildOptions),
    esbuild.build({
      entryPoints: ['surfaces/cli/cli.ts'],
      bundle: true,
      outfile: 'dist/cli.cjs',
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      banner: { js: '#!/usr/bin/env node' },
      define: {
        __WEB_BRIDGE_CODE__: JSON.stringify(webBridgeCode)
      },
      minify: isProduction,
      sourcemap: !isProduction,
      logLevel: 'info'
    }),
    esbuild.build({
      entryPoints: ['surfaces/mcp/server.ts'],
      bundle: true,
      outfile: 'dist/mcp-server.cjs',
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      define: {
        __MCP_APP_BRIDGE_CODE__: JSON.stringify(mcpAppBridgeCode)
      },
      minify: isProduction,
      sourcemap: !isProduction,
      logLevel: 'info'
    })
  ]);

  const pluginBinDir = path.resolve('plugin', 'bin');
  fs.mkdirSync(pluginBinDir, { recursive: true });
  fs.copyFileSync(
    path.resolve('dist', 'mcp-server.cjs'),
    path.join(pluginBinDir, 'mcp-server.cjs')
  );
  console.log('[esbuild] Copied dist/mcp-server.cjs -> plugin/bin/mcp-server.cjs');
}
