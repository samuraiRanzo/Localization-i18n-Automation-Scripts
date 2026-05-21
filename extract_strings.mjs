import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SRC_DIR = path.resolve(__dirname, '..', 'src');
const OUTPUT_FILE = path.resolve(__dirname, '..', 'hardcoded_map.json');

const results = {};

function walkDir(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      walkDir(fullPath);
    } else if (fullPath.endsWith('.vue')) {
      extractStrings(fullPath);
    }
  }
}

function extractStrings(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const fileLines = content.split('\n');

  const templateData = {};
  const scriptData = {};

  const isCodeOrTechnical = (str) => {
    const s = str.trim();
    if (s.length <= 1) return true;
    if (!/[a-zA-Zа-яА-ЯөӨүҮ]/.test(s)) return true;

    // Reject pure lowercase single words (often internal keys, severity levels, variable names like 'text', 'tel', 'badge', 'error', 'name')
    // Also rejects snake_case like 'is_use_ai'
    if (/^[a-z0-9_]+$/.test(s)) return true;

    // Reject kebab-case (often CSS classes, vue events like 'p-button-danger', 'user-updated')
    if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(s)) return true;

    // Reject CSS variables starting with '--'
    if (s.startsWith('--')) return true;

    // Technical patterns (file paths, classes, code fragments, styles)
    const patterns = [
      /^import\s+/,
      /^export\s+/,
      /^interface\s+/,
      /^const\s+/,
      /^let\s+/,
      /^var\s+/,
      /^type\s+/,
      /console\.(log|warn|error|info)/,
      /\(\)\s*=>/,
      /=>\s*\{/,
      /^;\s*$/,
      /\.vue$/,
      /\.js$/,
      /\.ts$/,
      /\.json$/,
      /\.scss$/,
      /\.css$/,
      /^[a-z0-9_-]+\.[a-z0-9]+$/i, // likely a filename
      /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, // hex color
      /^(\.|\.\.\/)/, // relative paths
      /\//, // likely a path if it contains slashes and isn't a sentence
      /^(pi pi-|far fa-|fas fa-)/, // PrimeIcons and FontAwesome
      /^(width|min-width|max-width|height|margin|padding|color|background):\s*/i, // Inline CSS
      /^[a-z]+-\d+(rem|px|em)/i, // Tailwind classes like w-1rem
    ];

    // If it's short and contains a slash, it's likely a path, not a sentence.
    if (s.length < 30 && s.includes('/')) return true;

    return patterns.some((regex) => regex.test(s));
  };

  const getLineContext = (str) => {
    // Simple search for the exact string in the file lines to provide context
    for (let i = 0; i < fileLines.length; i++) {
      if (fileLines[i].includes(str)) {
        return `Line ${i + 1}: ${fileLines[i].trim()}`;
      }
    }
    return 'Line ?: ' + str;
  };

  // 1. Template Extraction
  const templateMatch = content.match(/<template>([\s\S]*?)<\/template>/i);
  if (templateMatch) {
    let template = templateMatch[1];
    template = template.replace(/<!--[\s\S]*?-->/g, '');
    const parts = template.split(/(<[^>]+>)/);
    for (let part of parts) {
      if (!part.startsWith('<')) {
        let text = part
          .replace(/\{\{.*?\}\}/g, '')
          .replace(/[\r\n]+/g, ' ') // Replace newlines with space BEFORE trimming
          .replace(/\s+/g, ' ') // Collapse multiple spaces
          .trim();
        
        if (text && !isCodeOrTechnical(text)) {
          templateData[text] = getLineContext(text);
        }
      } else {
        const attrMatches = part.match(/\b(placeholder|title|label|tooltip|header)="([^"]*[a-zA-Zа-яА-ЯөӨүҮ][^"]*)"/g);
        if (attrMatches) {
          for (const match of attrMatches) {
            const val = match.split('=')[1].replace(/"/g, '').trim();
            if (!val.includes('t(') && !val.includes('$t(') && !isCodeOrTechnical(val)) {
              templateData[val] = getLineContext(val);
            }
          }
        }
      }
    }
  }

  // 2. Script Extraction
  const scriptMatch = content.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
  if (scriptMatch) {
    const script = scriptMatch[1];

    // Find the starting line of the <script> block to calculate absolute line numbers
    let scriptStartLine = 0;
    for (let i = 0; i < fileLines.length; i++) {
      if (/<script/i.test(fileLines[i])) {
        scriptStartLine = i;
        break;
      }
    }

    const lines = script.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const absoluteLineNum = scriptStartLine + i + 2;

      // Avoid lines that look like imports, definitions, or console logs
      if (/^\s*(import|export|interface|type|const|let|var)\s+/.test(line)) continue;
      if (/console\.(log|error|warn|info)/.test(line)) continue;

      // STRIP OUT existing t('...') and $t('...') calls completely from this line
      // so we don't accidentally extract keys that are already translated
      const cleanLine = line.replace(/\$?t\s*\(\s*(['"`]).*?\1.*?\)/g, '');

      // Extract quoted strings that contain spaces
      // Using non-greedy .*? inside the capture group to prevent capturing across quotes
      const stringMatches = cleanLine.match(/(['"`])(.*?)\1/g);
      if (stringMatches) {
        for (let match of stringMatches) {
          const text = match.slice(1, -1).trim();

          // Require at least one letter to be considered text
          if (!/[a-zA-Zа-яА-ЯөӨүҮ]/.test(text)) continue;

          if (!isCodeOrTechnical(text)) {
            scriptData[text] = `Line ${absoluteLineNum}: ${line.trim()}`;
          }
        }
      }

      // Catch PrimeVue service keys using non-greedy match on the ORIGINAL line
      // but ensure we don't capture if it's a t() call
      const primeVueRegex = /(?:summary|detail|message|header|acceptLabel|rejectLabel)\s*:\s*(['"`])(.*?)\1/g;
      let pMatch;
      while ((pMatch = primeVueRegex.exec(line)) !== null) {
        const fullMatch = pMatch[0];
        const text = pMatch[2].trim();
        const isTCall = fullMatch.includes('t(') || fullMatch.includes('$t(') || text.startsWith('$t(');

        // Check text validity
        if (!/[a-zA-Zа-яА-ЯөӨүҮ]/.test(text)) continue;

        if (!isTCall && !isCodeOrTechnical(text)) {
          scriptData[text] = `Line ${absoluteLineNum}: ${line.trim()}`;
        }
      }
    }
  }

  // Only add if we found something
  if (Object.keys(templateData).length > 0 || Object.keys(scriptData).length > 0) {
    const relativePath = path.relative(__dirname, filePath).replace(/\\/g, '/');
    const folderPath = path.dirname(relativePath);
    const fileName = path.basename(relativePath);

    if (!results[folderPath]) results[folderPath] = {};
    results[folderPath][fileName] = {};

    if (Object.keys(templateData).length > 0) {
      results[folderPath][fileName].template = templateData;
    }
    if (Object.keys(scriptData).length > 0) {
      results[folderPath][fileName].script = scriptData;
    }
  }
}

console.log('Scanning Vue files for hard-coded strings...');
walkDir(SRC_DIR);
fs.writeFileSync(OUTPUT_FILE, JSON.stringify(results, null, 2), 'utf-8');
console.log(`\nExtraction complete! Found hard-coded strings in ${Object.keys(results).length} directories.`);
console.log(`Results saved to: ${OUTPUT_FILE}`);