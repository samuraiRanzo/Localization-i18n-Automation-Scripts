import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SRC_DIR = path.resolve(__dirname, '..', 'src');
const LOCALES_DIR = path.resolve(__dirname, '..', 'src', 'locales');
const EN_MASTER_FILE = path.join(LOCALES_DIR, 'en.json');
const MN_MASTER_FILE = path.join(LOCALES_DIR, 'mn.json');

const EN_OUT_DIR = path.join(LOCALES_DIR, 'en');
const MN_OUT_DIR = path.join(LOCALES_DIR, 'mn');

// Files we want to keep at the root for convenience
const GLOBAL_MODULES = ['common', 'generated', 'common_comps', 'common_fields'];

// 1. Load the Master Translation Data
if (!fs.existsSync(EN_MASTER_FILE) || !fs.existsSync(MN_MASTER_FILE)) {
  console.error('Source master files (en.json or mn.json) not found in src/locales/');
  process.exit(1);
}

const enMaster = JSON.parse(fs.readFileSync(EN_MASTER_FILE, 'utf-8'));
const mnMaster = JSON.parse(fs.readFileSync(MN_MASTER_FILE, 'utf-8'));

// 2. Map Keys to Route Folders
const keyToRouteMap = {};

function scanForKeys(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      scanForKeys(fullPath);
    } else if (file.endsWith('.vue') || file.endsWith('.ts')) {
      const content = fs.readFileSync(fullPath, 'utf-8');
      const normalizedPath = fullPath.replace(/\\/g, '/');

      // Determine route name from folder structure (e.g. src/components/company-builder -> company-builder)
      let routeName = 'common';
      const routeMatch = normalizedPath.match(/src\/components\/([^/]+)/);
      if (routeMatch) {
        routeName = routeMatch[1];
      }

      const tMatches = content.match(/\$?t\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g);
      if (tMatches) {
        for (const tCall of tMatches) {
          const keyMatch = tCall.match(/\$?t\s*\(\s*(['"`])([^'"`]+)\1\s*\)/);
          if (keyMatch && keyMatch[2]) {
            const rootModule = keyMatch[2].split('.')[0];
            if (rootModule && !GLOBAL_MODULES.includes(rootModule)) {
              keyToRouteMap[rootModule] = routeName;
            }
          }
        }
      }
    }
  }
}

console.log('Scanning source code for translation usage...');
scanForKeys(SRC_DIR);

// 3. Split and Save
function saveGroupedLocales(masterData, baseOutDir) {
  // CLEANUP: Completely remove the old directory to ensure no orphaned files remain
  if (fs.existsSync(baseOutDir)) {
    console.log(`  Cleaning up old directory: ${path.basename(baseOutDir)}...`);
    fs.rmSync(baseOutDir, { recursive: true, force: true });
  }
  fs.mkdirSync(baseOutDir, { recursive: true });

  const routeBuckets = {}; // { 'company-builder': { 'company': { ... } } }
  const globalBucket = {};

  for (const rootKey in masterData) {
    if (GLOBAL_MODULES.includes(rootKey)) {
      globalBucket[rootKey] = masterData[rootKey];
      continue;
    }

    const assignedRoute = keyToRouteMap[rootKey] || 'other';
    if (!routeBuckets[assignedRoute]) routeBuckets[assignedRoute] = {};

    routeBuckets[assignedRoute][rootKey] = masterData[rootKey];
  }

  // Write Global Files (flat in /en/ or /mn/)
  for (const rootKey in globalBucket) {
    const filePath = path.join(baseOutDir, `${rootKey}.json`);
    fs.writeFileSync(filePath, JSON.stringify(globalBucket[rootKey], null, 2), 'utf-8');
  }

  // Write Route Folders with _root.json
  for (const routeName in routeBuckets) {
    const routeDir = path.join(baseOutDir, routeName);
    if (!fs.existsSync(routeDir)) fs.mkdirSync(routeDir, { recursive: true });

    const rootPath = path.join(routeDir, '_root.json');
    fs.writeFileSync(rootPath, JSON.stringify(routeBuckets[routeName], null, 2), 'utf-8');
  }
}

console.log('Splitting and organizing English locales...');
saveGroupedLocales(enMaster, EN_OUT_DIR);

console.log('Splitting and organizing Mongolian locales...');
saveGroupedLocales(mnMaster, MN_OUT_DIR);

// 4. Create Backups
console.log('\nCreating backups of master files...');
const EN_BAK = path.join(LOCALES_DIR, 'en.json.bak');
const MN_BAK = path.join(LOCALES_DIR, 'mn.json.bak');

if (fs.existsSync(EN_MASTER_FILE)) {
  fs.renameSync(EN_MASTER_FILE, EN_BAK);
  console.log('  [✓] Renamed en.json -> en.json.bak');
}
if (fs.existsSync(MN_MASTER_FILE)) {
  fs.renameSync(MN_MASTER_FILE, MN_BAK);
  console.log('  [✓] Renamed mn.json -> mn.json.bak');
}

console.log('\nSuccess! Locales organized by route using the _root.json strategy.');
console.log('Your keys like $t(\'company.title\') will still work perfectly.');
