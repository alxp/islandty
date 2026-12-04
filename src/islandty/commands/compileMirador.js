import dotenv from 'dotenv';
dotenv.config();
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const USE_LOCAL_MIRADOR = process.env.compile_mirador === 'true';
if (!USE_LOCAL_MIRADOR) {
  console.log('Skipping Mirador compilation as compile_mirador is not true.');
  process.exit(0);
}

const OUTPUT_DIR = path.join(process.env.outputDir || 'web', 'js');
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

console.log('Building Mirador bundle with Vite...');
execSync('npx vite build --config vite.mirador.config.js', {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});
