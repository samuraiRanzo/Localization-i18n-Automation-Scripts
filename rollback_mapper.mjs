import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCALES_DIR = path.resolve(__dirname, '..', 'src/locales/en');
const MAP_FILE = path.resolve(__dirname, '..', 'hardcoded_map.json');
const EN_GENERATED = path.resolve(__dirname, '..', 'src', 'locales', 'en', 'generated.json');
const MN_GENERATED = path.resolve(__dirname, '..', 'src', 'locales', 'mn', 'generated.json');

const reverseLocaleMap = {};

function loadLocales(dir) {
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      // Recurse but do NOT add folder name to prefix
      loadLocales(fullPath);
    } else if (file.endsWith('.json')) {
      const content = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      const fileName = path.basename(file, '.json');
      
      const prefix = (fileName === 'common' || fileName === '_root') ? '' : fileName + '.';
      flattenLocale(content, prefix);
    }
  }
}

function flattenLocale(obj, prefix) {
  for (const key in obj) {
    const val = obj[key];
    const fullKey = prefix + key;
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      flattenLocale(val, fullKey + '.');
    } else if (typeof val === 'string') {
      const normalizedVal = val.trim().replace(/\s+/g, ' ');
      if (!reverseLocaleMap[normalizedVal]) {
        reverseLocaleMap[normalizedVal] = fullKey;
      }
    }
  }
}

console.log('Building reverse locale index for rollback...');
loadLocales(LOCALES_DIR);

if (!fs.existsSync(MAP_FILE)) {
  console.error('hardcoded_map.json not found! Cannot rollback.');
  process.exit(1);
}

const targetMap = JSON.parse(fs.readFileSync(MAP_FILE, 'utf-8'));
const keysToRemove = new Set();

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getLocaleKey(rawString, mapValue) {
  if (mapValue && typeof mapValue === 'string' && !mapValue.startsWith('Line ') && !mapValue.includes('⚠️') && mapValue.trim() !== "") {
    return mapValue.trim(); 
  }
  return reverseLocaleMap[rawString.trim().replace(/\s+/g, ' ')]; 
}

for (const folder in targetMap) {
  for (const fileName in targetMap[folder]) {
    const filePath = path.join(__dirname, folder, fileName);
    if (fs.existsSync(filePath)) {
      rollbackMapping(filePath, targetMap[folder][fileName]);
    }
  }
}

function rollbackMapping(filePath, fileMap) {
  let content = fs.readFileSync(filePath, 'utf-8');
  let originalContent = content;
  
  console.log(`Rolling back ${filePath}...`);

  if (fileMap.template) {
    for (const [rawString, mapValue] of Object.entries(fileMap.template)) {
      const key = getLocaleKey(rawString, mapValue);
      if (key) {
        if (key.startsWith('generated.')) {
          keysToRemove.add(key.replace('generated.', ''));
        }
        // Rollback attributes: :label="$t('key')" -> label="rawString"
        const attrRegex = new RegExp(`:(\\b(placeholder|title|label|tooltip|header))="\\$t\\('${escapeRegExp(key)}'\\)"`, 'g');
        const safeRawStrAttr = rawString.replace(/"/g, '&quot;'); 
        content = content.replace(attrRegex, (match, attr) => `${attr}="${safeRawStrAttr}"`);

        // Rollback text nodes: > {{ $t('key') }} < -> > rawString <
        const textNodeRegex = new RegExp(`>(\\s*)\\{\\{\\s*\\$t\\('${escapeRegExp(key)}'\\)\\s*\\}\\}(\\s*)<`, 'g');
        content = content.replace(textNodeRegex, (match, spaceBefore, spaceAfter) => `>${spaceBefore}${rawString}${spaceAfter}<`);
      }
    }
  }

  if (fileMap.script) {
    for (const [rawString, mapValue] of Object.entries(fileMap.script)) {
      const key = getLocaleKey(rawString, mapValue);
      if (key) {
        if (key.startsWith('generated.')) {
          keysToRemove.add(key.replace('generated.', ''));
        }
        // Rollback script: t('key') -> 'rawString'
        const scriptStrRegex = new RegExp(`t\\('${escapeRegExp(key)}'\\)`, 'g');
        const safeRawStrScript = rawString.replace(/'/g, "\\'"); 
        content = content.replace(scriptStrRegex, `'${safeRawStrScript}'`);
      }
    }
  }

  if (content !== originalContent) {
    // Cleanup useI18n if no translations remain
    const hasTranslations = /\b\$?t\s*\(/i.test(content);
    if (!hasTranslations) {
      content = content.replace(/import\s+\{[^}]*\buseI18n\b[^}]*\}\s*from\s+['"]vue-i18n['"];?\s*\n?/gi, '');
      content = content.replace(/const\s+\{[^}]*\bt\b[^}]*\}\s*=\s*useI18n\(\);?\s*\n?/gi, '');
    }

    fs.writeFileSync(filePath, content, 'utf-8');
    console.log(`  [✓] Rolled back successfully.`);
  } else {
    console.log(`  [~] No changes needed (already original).`);
  }
}

// Clean up generated locales selectively
console.log('\nCleaning up generated keys from locale files...');
function removeGeneratedKeys(filePath, keysSet) {
  if (!fs.existsSync(filePath)) return;
  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  let modified = false;
  
  for (const k of keysSet) {
    if (data.hasOwnProperty(k)) {
      delete data[k];
      modified = true;
    }
  }
  
  if (modified) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    console.log(`  [✓] Removed rolled-back key(s) from ${path.basename(path.dirname(filePath))}/${path.basename(filePath)}`);
  } else {
    console.log(`  [~] No keys needed removal in ${path.basename(path.dirname(filePath))}/${path.basename(filePath)}`);
  }
}

if (keysToRemove.size > 0) {
  removeGeneratedKeys(EN_GENERATED, keysToRemove);
  removeGeneratedKeys(MN_GENERATED, keysToRemove);
} else {
  console.log('  [~] No generated keys were found to remove.');
}

console.log('\nRollback complete!');