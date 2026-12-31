const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch workspace packages (e.g. @lemon/shared) in pnpm Monorepo
config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];
config.resolver.sourceExts.push('cjs');
config.resolver.unstable_enableSymlinks = true;
// Keep packageExports disabled so Firebase v11 Auth RN entry resolves cleanly under Expo SDK 53
config.resolver.unstable_enablePackageExports = false;

module.exports = config;
