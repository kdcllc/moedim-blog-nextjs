#!/usr/bin/env node

/**
 * PWA Icon Generator
 * 
 * This script generates placeholder PWA icons if they don't exist.
 * For production, replace these with properly designed icons.
 * 
 * Requirements:
 * - Install sharp: npm install --save-dev sharp
 * - Have a source icon (logo.png or favicon.ico) in /public/images/
 * 
 * Usage: node scripts/generate-pwa-icons.js
 */

const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const IMAGES_DIR = path.join(PUBLIC_DIR, 'images');

// Check if icons already exist
const icon192 = path.join(IMAGES_DIR, 'icon-192.png');
const icon512 = path.join(IMAGES_DIR, 'icon-512.png');

if (fs.existsSync(icon192) && fs.existsSync(icon512)) {
  console.log('✓ PWA icons already exist');
  process.exit(0);
}

console.log('PWA icons not found. Attempting to generate...');

// Try to use sharp for image conversion
try {
  const sharp = require('sharp');
  
  // Find source image
  let sourceImage = null;
  const possibleSources = [
    path.join(IMAGES_DIR, 'logo.png'),
    path.join(IMAGES_DIR, 'logo.jpg'),
    path.join(PUBLIC_DIR, 'favicon.ico')
  ];
  
  for (const src of possibleSources) {
    if (fs.existsSync(src)) {
      sourceImage = src;
      console.log(`Found source image: ${path.basename(src)}`);
      break;
    }
  }
  
  if (!sourceImage) {
    throw new Error('No source image found. Please add logo.png or favicon.ico to /public/images/');
  }
  
  // Generate 192x192 icon
  if (!fs.existsSync(icon192)) {
    sharp(sourceImage)
      .resize(192, 192, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 1 }
      })
      .png()
      .toFile(icon192)
      .then(() => console.log('✓ Generated icon-192.png'))
      .catch(err => console.error('Error generating 192x192 icon:', err));
  }
  
  // Generate 512x512 icon
  if (!fs.existsSync(icon512)) {
    sharp(sourceImage)
      .resize(512, 512, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 1 }
      })
      .png()
      .toFile(icon512)
      .then(() => console.log('✓ Generated icon-512.png'))
      .catch(err => console.error('Error generating 512x512 icon:', err));
  }
  
} catch (err) {
  if (err.code === 'MODULE_NOT_FOUND') {
    console.log('\n⚠️  Sharp not installed. To auto-generate icons, run:');
    console.log('   npm install --save-dev sharp\n');
    console.log('Or manually create these files:');
    console.log('  - /public/images/icon-192.png (192x192px)');
    console.log('  - /public/images/icon-512.png (512x512px)\n');
  } else {
    console.error('Error:', err.message);
  }
  process.exit(1);
}
