import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PREVIEW_FILE = path.resolve(__dirname, '..', 'preview_map.json');
const MAP_FILE = path.resolve(__dirname, '..', 'hardcoded_map.json');
const EN_LOCALE_DIR = path.resolve(__dirname, '..', 'src', 'locales', 'en');
const MN_LOCALE_DIR = path.resolve(__dirname, '..', 'src', 'locales', 'mn');

// 1. Helper function to generate a snake_case key from a string
function generateKey(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '') // Remove special characters
    .trim()
    .replace(/\s+/g, '_') // Replace spaces with underscores
    .replace(/-+/g, '_') // Replace dashes with underscores
    .substring(0, 50); // Limit length
}

// 2. Read the preview map to find unmapped strings
if (!fs.existsSync(PREVIEW_FILE)) {
  console.error('preview_map.json not found! Run auto_mapper.mjs first to generate the preview.');
  process.exit(1);
}

const previewMap = JSON.parse(fs.readFileSync(PREVIEW_FILE, 'utf-8'));
const targetMap = JSON.parse(fs.readFileSync(MAP_FILE, 'utf-8'));

const unmappedStrings = new Set();

// Extract all unique unmapped strings
for (const folder in previewMap) {
  for (const fileName in previewMap[folder]) {
    const fileMap = previewMap[folder][fileName];
    if (fileMap.template) {
      for (const [rawString, val] of Object.entries(fileMap.template)) {
        if (val === '⚠️ NO MATCH FOUND') {
          unmappedStrings.add(rawString);
        }
      }
    }
    if (fileMap.script) {
      for (const [rawString, val] of Object.entries(fileMap.script)) {
        if (val === '⚠️ NO MATCH FOUND') {
          unmappedStrings.add(rawString);
        }
      }
    }
  }
}

if (unmappedStrings.size === 0) {
  console.log('No unmapped strings found! Everything is mapped.');
  process.exit(0);
}

console.log(`Found ${unmappedStrings.size} unmapped strings. Generating locale entries...`);

// 3. Define the target module for the new keys (e.g., 'generated.json')
const MODULE_NAME = 'generated';
const enFilePath = path.join(EN_LOCALE_DIR, `${MODULE_NAME}.json`);
const mnFilePath = path.join(MN_LOCALE_DIR, `${MODULE_NAME}.json`);

let enData = {};
let mnData = {};

if (fs.existsSync(enFilePath)) {
  enData = JSON.parse(fs.readFileSync(enFilePath, 'utf-8'));
}
if (fs.existsSync(mnFilePath)) {
  mnData = JSON.parse(fs.readFileSync(mnFilePath, 'utf-8'));
}

// Hardcoded translation dictionary for specific examples requested, 
// and placeholders for others.
const mockTranslationService = {
  'Could not load users': 'Хэрэглэгчдийг ачаалж чадсангүй',
  'Consultant': 'Зөвлөх',
};

// 4. Populate the locale objects and update hardcoded_map.json
for (const str of unmappedStrings) {
  const key = generateKey(str);
  
  // Add to EN
  if (!enData[key]) {
    enData[key] = str;
  }

  // Add to MN (using dictionary or fallback)
  if (!mnData[key]) {
    mnData[key] = mockTranslationService[str] || `[MN] ${str}`; 
  }

  // 5. Update hardcoded_map.json so auto_mapper knows what to do next time
  const fullLocaleKey = `${MODULE_NAME}.${key}`;
  for (const folder in targetMap) {
    for (const fileName in targetMap[folder]) {
      const fileMap = targetMap[folder][fileName];
      
      if (fileMap.template && fileMap.template[str]) {
          targetMap[folder][fileName].template[str] = fullLocaleKey;
      }
      
      if (fileMap.script && fileMap.script[str]) {
          targetMap[folder][fileName].script[str] = fullLocaleKey;
      }
    }
  }
}

// 6. Save the new locale files
if (!fs.existsSync(EN_LOCALE_DIR)) fs.mkdirSync(EN_LOCALE_DIR, { recursive: true });
if (!fs.existsSync(MN_LOCALE_DIR)) fs.mkdirSync(MN_LOCALE_DIR, { recursive: true });

fs.writeFileSync(enFilePath, JSON.stringify(enData, null, 2), 'utf-8');
fs.writeFileSync(mnFilePath, JSON.stringify(mnData, null, 2), 'utf-8');
fs.writeFileSync(MAP_FILE, JSON.stringify(targetMap, null, 2), 'utf-8');

console.log(`\nSuccess! Created/updated '${MODULE_NAME}.json' in both EN and MN locales.`);
console.log(`Added ${unmappedStrings.size} keys.`);
console.log(`\nIMPORTANT: hardcoded_map.json has been updated with the new keys.`);
console.log(`Run 'node scripts/auto_mapper.mjs' to apply these new mappings to your Vue components!`);