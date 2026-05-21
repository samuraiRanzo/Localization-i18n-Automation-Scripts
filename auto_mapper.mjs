import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCALES_DIR = path.resolve(__dirname, '..', 'src/locales/en');
const MAP_FILE = path.resolve(__dirname, '..', 'hardcoded_map.json');
const PREVIEW_FILE = path.resolve(__dirname, '..', 'preview_map.json');

// 1. Build the Reverse Lookup Dictionary
const reverseLocaleMap = {};

function loadLocales(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      // Recurse into subfolders but do NOT add the folder name to the prefix
      loadLocales(fullPath);
    } else if (file.endsWith('.json')) {
      const content = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      const fileName = path.basename(file, '.json');
      
      // If filename is _root or common, start flattening from global root.
      // Otherwise, the filename itself is the root key (e.g. task.json -> task.xxx)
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

console.log('Building reverse locale index...');
loadLocales(LOCALES_DIR);

// 2. Main Auto-Mapping Execution
if (!fs.existsSync(MAP_FILE)) {
  console.error('hardcoded_map.json not found!');
  process.exit(1);
}

const targetMap = JSON.parse(fs.readFileSync(MAP_FILE, 'utf-8'));

for (const folder in targetMap) {
  for (const fileName in targetMap[folder]) {
    const filePath = path.join(__dirname, folder, fileName);
    if (fs.existsSync(filePath)) {
      applyMapping(filePath, targetMap[folder][fileName]);
    }
  }
}

function getLocaleKey(rawString, mapValue) {
  if (mapValue && typeof mapValue === 'string' && !mapValue.startsWith('Line ') && !mapValue.includes('⚠️') && mapValue.trim() !== "") {
    return mapValue.trim(); 
  }
  return reverseLocaleMap[rawString.trim().replace(/\s+/g, ' ')]; 
}

function applyMapping(filePath, fileMap) {
  let content = fs.readFileSync(filePath, 'utf-8');
  let originalContent = content;
  
  console.log(`Processing ${filePath}...`);

  if (fileMap.template) {
    for (const [rawString, mapValue] of Object.entries(fileMap.template)) {
      const key = getLocaleKey(rawString, mapValue);
      if (key) {
        const attrRegex = new RegExp(`(\\b(placeholder|title|label|tooltip|header))=([\'"])${escapeRegExp(rawString)}\\3`, 'g');
        content = content.replace(attrRegex, (match, attr) => `:${attr}="$t('${key}')"`);

        const textNodeRegex = new RegExp(`>(\\s*)${escapeRegExp(rawString)}(\\s*)<`, 'g');
        content = content.replace(textNodeRegex, (match, spaceBefore, spaceAfter) => `>${spaceBefore}{{ $t('${key}') }}${spaceAfter}<`);
      } else {
        console.warn(`  [!] No locale key found for template string: "${rawString}"`);
      }
    }
  }

  if (fileMap.script) {
    for (const [rawString, mapValue] of Object.entries(fileMap.script)) {
      const key = getLocaleKey(rawString, mapValue);
      if (key) {
        const scriptStrRegex = new RegExp(`(['"\`])${escapeRegExp(rawString)}\\1`, 'g');
        content = content.replace(scriptStrRegex, `t('${key}')`);
      } else {
        console.warn(`  [!] No locale key found for script string: "${rawString}"`);
      }
    }
  }

  if (content !== originalContent) {
    // Check if we need to inject useI18n
    const hasScriptTag = /<script\b[^>]*>/i.test(content);
    if (hasScriptTag) {
      const hasImport = /import\s+[^;]*\buseI18n\b[^;]*from\s+['"]vue-i18n['"]/i.test(content);
      const hasInit = /const\s+\{[^}]*\bt\b[^}]*\}\s*=\s*useI18n\(\)/i.test(content);

      if (!hasImport || !hasInit) {
        let injection = '\n';
        if (!hasImport) injection += "import { useI18n } from 'vue-i18n';\n";
        if (!hasInit) injection += "const { t } = useI18n();\n";
        
        // Inject right after the <script ...> opening tag
        content = content.replace(/(<script\b[^>]*>)/i, `$1${injection}`);
      }
    }

    fs.writeFileSync(filePath, content, 'utf-8');
    console.log(`  [✓] Updated successfully.`);
  } else {
    console.log(`  [~] No changes made (already mapped or matches failed).`);
  }
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

console.log('\nMapping complete!');

// 3. Final Step: Run Preview Mapper logic for a post-run summary
console.log('Generating post-run summary (preview_map.json)...');
const previewMap = {};

for (const folder in targetMap) {
  previewMap[folder] = {};
  for (const fileName in targetMap[folder]) {
    previewMap[folder][fileName] = { template: {}, script: {} };
    const fileMap = targetMap[folder][fileName];

    if (fileMap.template) {
      for (const [rawString, mapValue] of Object.entries(fileMap.template)) {
        const key = getLocaleKey(rawString, mapValue);
        previewMap[folder][fileName].template[rawString] = key ? key : "⚠️ NO MATCH FOUND";
      }
    }
    if (fileMap.script) {
      for (const [rawString, mapValue] of Object.entries(fileMap.script)) {
        const key = getLocaleKey(rawString, mapValue);
        previewMap[folder][fileName].script[rawString] = key ? key : "⚠️ NO MATCH FOUND";
      }
    }
  }
}

fs.writeFileSync(PREVIEW_FILE, JSON.stringify(previewMap, null, 2), 'utf-8');
console.log(`Summary saved to: ${PREVIEW_FILE}`);