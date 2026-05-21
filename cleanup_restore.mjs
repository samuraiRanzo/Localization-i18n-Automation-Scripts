import fs from 'fs';
import path from 'path';

const localesDir = 'C:/Users/ranzo/Desktop/TUSS-IO/frontend/src/locales';

const enDir = path.join(localesDir, 'en');
const mnDir = path.join(localesDir, 'mn');

// 1. Delete the generated directories
if (fs.existsSync(enDir)) {
  fs.rmSync(enDir, { recursive: true, force: true });
  console.log('Deleted en/ folder');
}
if (fs.existsSync(mnDir)) {
  fs.rmSync(mnDir, { recursive: true, force: true });
  console.log('Deleted mn/ folder');
}

// 2. Restore .bak to .json
function restoreBak(baseName) {
  const bakPath1 = path.join(localesDir, `${baseName}.json.bak`);
  const bakPath2 = path.join(localesDir, `${baseName}.json.back`);
  const targetPath = path.join(localesDir, `${baseName}.json`);

  if (fs.existsSync(bakPath1)) {
    fs.renameSync(bakPath1, targetPath);
    console.log(`Restored ${baseName}.json.bak to ${baseName}.json`);
  } else if (fs.existsSync(bakPath2)) {
    fs.renameSync(bakPath2, targetPath);
    console.log(`Restored ${baseName}.json.back to ${baseName}.json`);
  } else if (fs.existsSync(targetPath)) {
    console.log(`${baseName}.json already exists.`);
  } else {
    console.log(`Could not find backup for ${baseName}.json`);
  }
}

restoreBak('en');
restoreBak('mn');
