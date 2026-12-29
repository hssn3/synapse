'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const MODEL_DIR = path.join(ROOT_DIR, 'public', 'models', 'tinyasr-fa');

const MODEL_SOURCE_URL = 'https://raw.githubusercontent.com/dkaraush/tinyasr/main/models/fa.tzf.gz';
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 120000;

const EXPECTED_ASSETS = [
  {
    name: 'model.bin',
    relativePath: 'public/models/tinyasr-fa/model.bin',
    expectedSize: 35815700,
    expectedBlobSha1: '548616f1c77cf1bc24e23b851b1d4f83310f2871',
    downloadUrl: MODEL_SOURCE_URL,
  },
  {
    name: 'tinyasr.wasm',
    relativePath: 'public/models/tinyasr-fa/tinyasr.wasm',
    expectedSize: 885977,
    expectedBlobSha1: '6c9551ff018670cd817e98622a7c37583d1b3834',
    downloadUrl: null,
  },
  {
    name: 'silero_vad.onnx.gz',
    relativePath: 'public/models/tinyasr-fa/silero_vad.onnx.gz',
    expectedSize: 1936861,
    expectedBlobSha1: 'a7c248644718ed29544de783889463a292995045',
    downloadUrl: null,
  },
];

function computeGitBlobSha1(filePath) {
  return new Promise((resolve, reject) => {
    fs.stat(filePath, (statErr, stats) => {
      if (statErr) {
        reject(statErr);
        return;
      }
      if (!stats.isFile()) {
        reject(new Error(`Path is not a regular file: ${filePath}`));
        return;
      }

      const size = stats.size;
      const hash = crypto.createHash('sha1');
      hash.update(Buffer.from(`blob ${size}\0`, 'utf8'));

      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('error', (err) => reject(err));
      stream.on('end', () => {
        resolve({
          size,
          blobSha1: hash.digest('hex'),
        });
      });
    });
  });
}

function safeUnlink(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (_) {
    // Ignore cleanup error
  }
}

function downloadFile(urlString, destPath, redirectsLeft = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(urlString);
    const client = parsedUrl.protocol === 'http:' ? http : https;

    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      safeUnlink(destPath);
      reject(err);
    };

    const req = client.get(
      parsedUrl,
      {
        headers: {
          'User-Agent': 'synapse-fetch-tinyasr-model/1.0 (Node.js)',
          Accept: 'application/octet-stream, */*',
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        const statusCode = res.statusCode || 0;

        if ([301, 302, 303, 307, 308].includes(statusCode)) {
          const location = res.headers.location;
          res.resume();
          if (!location) {
            fail(new Error(`HTTP ${statusCode} redirect without Location header for ${urlString}`));
            return;
          }
          if (redirectsLeft <= 0) {
            fail(new Error(`Too many redirects while downloading ${urlString}`));
            return;
          }
          const nextUrl = new URL(location, parsedUrl).toString();
          settled = true;
          downloadFile(nextUrl, destPath, redirectsLeft - 1).then(resolve, reject);
          return;
        }

        if (statusCode !== 200) {
          res.resume();
          fail(new Error(`Unexpected HTTP status ${statusCode} while downloading ${urlString}`));
          return;
        }

        const outStream = fs.createWriteStream(destPath, { flags: 'w' });
        let downloadedBytes = 0;

        res.on('data', (chunk) => {
          downloadedBytes += chunk.length;
        });

        res.on('error', (err) => {
          outStream.destroy();
          fail(new Error(`Response stream error after ${downloadedBytes} bytes: ${err.message}`));
        });

        outStream.on('error', (err) => {
          res.destroy();
          fail(new Error(`File write error at ${destPath}: ${err.message}`));
        });

        outStream.on('finish', () => {
          if (settled) return;
          settled = true;
          resolve({ downloadedBytes, statusCode });
        });

        res.pipe(outStream);
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Download timed out after ${REQUEST_TIMEOUT_MS}ms for ${urlString}`));
    });

    req.on('error', (err) => {
      fail(new Error(`Request error for ${urlString}: ${err.message}`));
    });
  });
}

async function verifyAsset(asset) {
  const fullPath = path.join(ROOT_DIR, asset.relativePath);
  if (!fs.existsSync(fullPath)) {
    return {
      name: asset.name,
      relativePath: asset.relativePath,
      exists: false,
      actualSize: null,
      expectedSize: asset.expectedSize,
      actualBlobSha1: null,
      expectedBlobSha1: asset.expectedBlobSha1,
      sizeMatch: false,
      sha1Match: false,
      ok: false,
      error: `Missing file: ${asset.relativePath}`,
    };
  }

  const { size, blobSha1 } = await computeGitBlobSha1(fullPath);
  const sizeMatch = size === asset.expectedSize;
  const sha1Match = blobSha1 === asset.expectedBlobSha1;
  const ok = sizeMatch && sha1Match;

  let error = null;
  if (!ok) {
    const reasons = [];
    if (!sizeMatch) {
      reasons.push(`size mismatch (actual=${size}, expected=${asset.expectedSize})`);
    }
    if (!sha1Match) {
      reasons.push(`git blob SHA-1 mismatch (actual=${blobSha1}, expected=${asset.expectedBlobSha1})`);
    }
    error = `${asset.name}: ${reasons.join('; ')}`;
  }

  return {
    name: asset.name,
    relativePath: asset.relativePath,
    exists: true,
    actualSize: size,
    expectedSize: asset.expectedSize,
    actualBlobSha1: blobSha1,
    expectedBlobSha1: asset.expectedBlobSha1,
    sizeMatch,
    sha1Match,
    ok,
    error,
  };
}

async function ensureModelDownloaded(modelAsset, forceDownload) {
  fs.mkdirSync(MODEL_DIR, { recursive: true });
  const targetPath = path.join(ROOT_DIR, modelAsset.relativePath);

  if (!forceDownload && fs.existsSync(targetPath)) {
    const existing = await verifyAsset(modelAsset);
    if (existing.ok) {
      console.log(`[tinyasr] Existing ${modelAsset.name} already matches expected size and Git blob SHA-1; skipping download.`);
      return;
    }
    console.log(`[tinyasr] Existing ${modelAsset.name} failed verification (${existing.error}); removing incomplete file before re-downloading.`);
    safeUnlink(targetPath);
  }

  const tmpPath = path.join(MODEL_DIR, `.model.bin.tmp.${process.pid}.${Date.now()}`);
  try {
    console.log(`[tinyasr] Downloading ${modelAsset.downloadUrl} -> ${modelAsset.relativePath} ...`);
    const { downloadedBytes } = await downloadFile(modelAsset.downloadUrl, tmpPath);
    console.log(`[tinyasr] Download finished (${downloadedBytes} bytes). Verifying size and Git blob SHA-1...`);

    const { size, blobSha1 } = await computeGitBlobSha1(tmpPath);
    if (size !== modelAsset.expectedSize || blobSha1 !== modelAsset.expectedBlobSha1) {
      safeUnlink(tmpPath);
      safeUnlink(targetPath);
      throw new Error(
        `Downloaded model.bin integrity check failed: ` +
        `size actual=${size} expected=${modelAsset.expectedSize}, ` +
        `git-blob-sha1 actual=${blobSha1} expected=${modelAsset.expectedBlobSha1}. ` +
        `Incomplete/mismatched file has been discarded.`
      );
    }

    fs.renameSync(tmpPath, targetPath);
    console.log(`[tinyasr] Saved verified ${modelAsset.relativePath}`);
  } catch (err) {
    safeUnlink(tmpPath);
    throw err;
  }
}

async function main() {
  const forceDownload = process.argv.includes('--force');
  const modelAsset = EXPECTED_ASSETS[0];

  await ensureModelDownloaded(modelAsset, forceDownload);

  console.log('[tinyasr] Verifying all three TinyASR binary assets:');
  const results = [];
  for (const asset of EXPECTED_ASSETS) {
    const res = await verifyAsset(asset);
    results.push(res);
    if (res.exists) {
      console.log(
        `  - ${res.name} (${res.relativePath}): ` +
        `size=${res.actualSize}/${res.expectedSize} (${res.sizeMatch ? 'OK' : 'MISMATCH'}), ` +
        `git-blob-sha1=${res.actualBlobSha1} (expected=${res.expectedBlobSha1}, ${res.sha1Match ? 'OK' : 'MISMATCH'}) => ${res.ok ? 'PASS' : 'FAIL'}`
      );
    } else {
      console.log(
        `  - ${res.name} (${res.relativePath}): MISSING ` +
        `(expected size=${res.expectedSize}, expected git-blob-sha1=${res.expectedBlobSha1}) => FAIL`
      );
    }
  }

  const failures = results.filter((r) => !r.ok);
  if (failures.length > 0) {
    const summary = failures.map((f) => f.error).join(' | ');
    throw new Error(`TinyASR asset verification failed: ${summary}`);
  }

  console.log('[tinyasr] All 3 TinyASR assets verified successfully.');
}

main().catch((err) => {
  console.error(`[tinyasr] ERROR: ${err.message}`);
  process.exit(1);
});
