$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$public = Join-Path $project 'public'
$humanDist = Join-Path $project 'node_modules\@vladmandic\human\dist\human.js'
$humanPublicDir = Join-Path $public 'human'
$humanBundle = Join-Path $humanPublicDir 'human.js'
$testPage = Join-Path $public 'face-embedding-test.html'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3c2c-faceres-test-$stamp"

if (-not (Test-Path $project)) {
  throw "SecureVote frontend not found at $project"
}

if (-not (Test-Path $humanDist)) {
  throw "Human browser bundle not found at $humanDist"
}

$requiredModels = @(
  'blazeface.json',
  'blazeface.bin',
  'facemesh.json',
  'facemesh.bin',
  'faceres.json',
  'faceres.bin'
)

foreach ($model in $requiredModels) {
  $modelPath = Join-Path (Join-Path $public 'human-models') $model
  if (-not (Test-Path $modelPath)) {
    throw "Required local Human model missing: $modelPath"
  }
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null

if (Test-Path $testPage) {
  Copy-Item $testPage $backup -Force
}

if (Test-Path $humanBundle) {
  Copy-Item $humanBundle $backup -Force
}

New-Item -ItemType Directory -Path $humanPublicDir -Force | Out-Null
Copy-Item $humanDist $humanBundle -Force

Write-Host "Backup created at: $backup"
Write-Host "Copied Human browser bundle to: $humanBundle"

$html = @'
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>SecureVote FaceRes Local Test</title>
  <style>
    :root {
      font-family: Arial, sans-serif;
      color: #102a43;
      background: #f5f8fd;
    }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; }
    main {
      width: min(760px, 100%);
      margin: 0 auto;
    }
    .card {
      background: #fff;
      border: 1px solid #d8e2ef;
      border-radius: 14px;
      padding: 18px;
      margin-bottom: 14px;
    }
    h1 { margin: 0 0 8px; font-size: 28px; }
    p { line-height: 1.5; color: #62748a; }
    .privacy {
      background: #ecfdf3;
      border: 1px solid #b9e8cd;
    }
    video {
      width: 100%;
      max-height: 460px;
      object-fit: contain;
      background: #0b1118;
      border-radius: 12px;
      transform: scaleX(-1);
    }
    label {
      display: block;
      font-weight: 700;
      margin-bottom: 6px;
    }
    select, button {
      width: 100%;
      min-height: 44px;
      border-radius: 9px;
      font-size: 14px;
    }
    select {
      border: 1px solid #d8e2ef;
      padding: 0 10px;
      background: #fff;
    }
    button {
      border: 0;
      background: #1769e8;
      color: #fff;
      font-weight: 800;
      cursor: pointer;
      margin-top: 12px;
    }
    button:disabled {
      opacity: .55;
      cursor: not-allowed;
    }
    .status {
      white-space: pre-wrap;
      background: #eef5ff;
      border-radius: 10px;
      padding: 12px;
      min-height: 62px;
      color: #284b70;
      font-family: Consolas, monospace;
      font-size: 13px;
    }
    .ok {
      background: #ecfdf3;
      border: 1px solid #b9e8cd;
      color: #16834b;
    }
    .bad {
      background: #fff1f0;
      border: 1px solid #ffd1cc;
      color: #b42318;
    }
    .small {
      font-size: 12px;
      color: #7a8da3;
    }
  </style>
</head>
<body>
<main>
  <div class="card">
    <h1>SecureVote FaceRes local test</h1>
    <p>
      This page verifies that the locally packaged Human FaceRes model can
      produce a 1024-value identity descriptor. It does not contact the
      SecureVote backend and does not save a photograph or descriptor.
    </p>
  </div>

  <div class="card privacy">
    <strong>Local-only validation</strong>
    <p class="small">
      Camera frames and the temporary descriptor stay in browser memory for
      this test. Nothing is submitted to the face-enrolment API.
    </p>
  </div>

  <div class="card">
    <label for="camera">Camera</label>
    <select id="camera"></select>
    <video id="video" autoplay playsinline muted></video>
    <button id="test" disabled>Generate temporary 1024-value descriptor</button>
  </div>

  <div class="card">
    <strong>Test status</strong>
    <div id="status" class="status">Preparing local Human FaceRes...</div>
  </div>
</main>

<script src="/human/human.js"></script>
<script>
(() => {
  'use strict';

  const EXPECTED_DIMENSIONS = 1024;
  const MODEL_ID = 'SECUREVOTE_HUMAN_FACERES_V1';

  const video = document.getElementById('video');
  const cameraSelect = document.getElementById('camera');
  const testButton = document.getElementById('test');
  const status = document.getElementById('status');

  let stream = null;
  let human = null;

  function setStatus(message, kind = '') {
    status.textContent = message;
    status.className = `status ${kind}`.trim();
  }

  async function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    video.srcObject = null;
  }

  async function enumerateCameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === 'videoinput');

    cameraSelect.innerHTML = '';

    cameras.forEach((device, index) => {
      const option = document.createElement('option');
      option.value = device.deviceId;
      option.textContent = device.label || `Camera ${index + 1}`;
      cameraSelect.appendChild(option);
    });

    return cameras;
  }

  async function startCamera(deviceId = '') {
    await stopCamera();

    const videoConstraints = deviceId
      ? {
          deviceId: { exact: deviceId },
          width: { ideal: 640 },
          height: { ideal: 480 },
        }
      : {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        };

    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: videoConstraints,
    });

    video.srcObject = stream;
    await video.play();

    const activeTrack = stream.getVideoTracks()[0];
    const activeDeviceId =
      activeTrack && activeTrack.getSettings
        ? activeTrack.getSettings().deviceId
        : '';

    const cameras = await enumerateCameras();

    if (activeDeviceId) {
      cameraSelect.value = activeDeviceId;
    }

    if (cameras.length === 0) {
      throw new Error('No camera devices were found.');
    }
  }

  function getHumanConstructor() {
    const namespace = window.Human;

    if (!namespace) {
      throw new Error('Human browser bundle did not load.');
    }

    if (typeof namespace === 'function') {
      return namespace;
    }

    if (typeof namespace.Human === 'function') {
      return namespace.Human;
    }

    if (typeof namespace.default === 'function') {
      return namespace.default;
    }

    throw new Error('Human constructor was not found in the browser bundle.');
  }

  async function initHuman() {
    const HumanCtor = getHumanConstructor();

    human = new HumanCtor({
      backend: 'webgl',
      debug: false,
      warmup: 'none',
      cacheModels: true,
      modelBasePath: `${window.location.origin}/human-models/`,
      filter: {
        enabled: true,
        equalization: true,
        flip: false,
      },
      face: {
        enabled: true,
        detector: {
          enabled: true,
          modelPath: 'blazeface.json',
          rotation: true,
          maxDetected: 1,
          return: false,
        },
        mesh: {
          enabled: true,
          modelPath: 'facemesh.json',
        },
        iris: { enabled: false },
        description: {
          enabled: true,
          modelPath: 'faceres.json',
        },
        emotion: { enabled: false },
        antispoof: { enabled: false },
        liveness: { enabled: false },
      },
      body: { enabled: false },
      hand: { enabled: false },
      object: { enabled: false },
      gesture: { enabled: false },
      segmentation: { enabled: false },
    });

    setStatus('Loading local BlazeFace, FaceMesh and FaceRes models...');

    await human.load();

    setStatus(
      `Local Human ${human.version || ''} models loaded. Camera is ready.`
    );
  }

  async function runDescriptorTest() {
    if (!human) {
      throw new Error('Human FaceRes has not initialized.');
    }

    if (!video.srcObject || video.readyState < 2) {
      throw new Error('Camera video is not ready.');
    }

    testButton.disabled = true;
    setStatus(
      'Running local face detection and FaceRes descriptor generation...'
    );

    try {
      const result = await human.detect(video);
      const faces = Array.isArray(result.face) ? result.face : [];

      if (faces.length !== 1) {
        throw new Error(
          faces.length === 0
            ? 'No valid face was detected. Centre one face in the camera and try again.'
            : 'More than one face was detected.'
        );
      }

      const embedding = faces[0].embedding;

      if (!Array.isArray(embedding)) {
        throw new Error('FaceRes did not return an embedding array.');
      }

      const finite = embedding.every((value) => Number.isFinite(value));
      const dimensions = embedding.length;
      const magnitude = Math.sqrt(
        embedding.reduce((sum, value) => sum + (value * value), 0)
      );

      if (!finite) {
        throw new Error('Descriptor contains a non-finite value.');
      }

      if (dimensions !== EXPECTED_DIMENSIONS) {
        throw new Error(
          `Descriptor length is ${dimensions}; expected ${EXPECTED_DIMENSIONS}.`
        );
      }

      setStatus(
        [
          'FACE IDENTITY DESCRIPTOR TEST PASSED',
          `Model ID: ${MODEL_ID}`,
          `Embedding dimensions: ${dimensions}`,
          `Finite values: ${finite}`,
          `Descriptor magnitude: ${magnitude.toFixed(6)}`,
          'Backend contacted: false',
          'Raw photograph stored: false',
          'Descriptor persisted: false',
          '',
          'The descriptor was validated only in browser memory and was not displayed or saved.',
        ].join('\n'),
        'ok'
      );
    } finally {
      testButton.disabled = false;
    }
  }

  async function init() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Browser camera APIs are unavailable.');
    }

    await startCamera();
    await initHuman();
    testButton.disabled = false;
  }

  cameraSelect.addEventListener('change', async () => {
    testButton.disabled = true;

    try {
      setStatus('Switching camera...');
      await startCamera(cameraSelect.value);
      setStatus('Camera switched. Human FaceRes remains loaded.');
    } catch (error) {
      setStatus(`Camera error: ${error.message}`, 'bad');
    } finally {
      testButton.disabled = false;
    }
  });

  testButton.addEventListener('click', async () => {
    try {
      await runDescriptorTest();
    } catch (error) {
      setStatus(`FACE IDENTITY DESCRIPTOR TEST FAILED\n${error.message}`, 'bad');
      testButton.disabled = false;
    }
  });

  window.addEventListener('beforeunload', () => {
    stopCamera();
  });

  init().catch((error) => {
    setStatus(`Initialization failed\n${error.message}`, 'bad');
  });
})();
</script>
</body>
</html>
'@

Set-Content -Path $testPage -Value $html -Encoding UTF8

Write-Host "Created local FaceRes test page: $testPage"
Write-Host ""
Write-Host "Checking local Human files..."

Get-Item $humanBundle | Select-Object FullName, Length
Get-Item $testPage | Select-Object FullName, Length

Push-Location $project
try {
  Write-Host ""
  Write-Host "Running Expo Doctor..."
  npx expo-doctor

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo Doctor failed.'
  }

  $exportDir = Join-Path $project 'dist-face-step3c2c-faceres-test'

  if (Test-Path $exportDir) {
    Remove-Item $exportDir -Recurse -Force
  }

  Write-Host "Compiling SecureVote web frontend..."
  npx expo export `
    --platform web `
    --output-dir dist-face-step3c2c-faceres-test

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed.'
  }

  $exportedBundle =
    Join-Path $exportDir 'human\human.js'

  $exportedTest =
    Join-Path $exportDir 'face-embedding-test.html'

  if (-not (Test-Path $exportedBundle)) {
    throw 'Human browser bundle was not included in the web export.'
  }

  if (-not (Test-Path $exportedTest)) {
    throw 'FaceRes test page was not included in the web export.'
  }

  Write-Host ""
  Write-Host "SecureVote Step 3C.2C local FaceRes test installed successfully."
  Write-Host "Main SecureVote screens changed: False"
  Write-Host "Backend API integration added: False"
  Write-Host "Raw image storage added: False"
  Write-Host ""
  Write-Host "Next: run Expo web and open /face-embedding-test.html"
}
finally {
  Pop-Location
}
