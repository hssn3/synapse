'use strict';
const { ensureBundles } = require('../src/services/frontend-bundler');
const force = process.argv.includes('--force');
const manifest = ensureBundles({ force });
console.log(JSON.stringify(manifest, null, 2));
