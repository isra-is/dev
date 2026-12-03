$ErrorActionPreference = 'Stop'

$backend = 'C:\dev\backend'
$servicePath = Join-Path $backend 'face_enrollment_service.js'
$routesPath = Join-Path $backend 'face_enrollment_routes.js'
$testPath = Join-Path $backend 'test_face_enrollment.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3d1-backend-match-$stamp"

foreach ($path in @($servicePath, $routesPath, $testPath)) {
  if (-not (Test-Path $path)) {
    throw "Required SecureVote backend file not found: $path"
  }
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $servicePath $backup -Force
Copy-Item $routesPath $backup -Force
Copy-Item $testPath $backup -Force

Write-Host "Backup created at: $backup"
Write-Host "Installing SecureVote Step 3D.1 advisory face-matching backend..."

# -------------------------------------------------------------------
# 1. Patch face_enrollment_service.js
# -------------------------------------------------------------------
$service = Get-Content $servicePath -Raw

$marker1 = @'
function makeAdditionalData(voterId) {
'@

$insert1 = @'
function readMatchThreshold() {
  const configured =
    process.env.FACE_MATCH_THRESHOLD;

  if (
    configured === undefined ||
    configured === null ||
    configured === ''
  ) {
    return 0.72;
  }

  const value = Number(configured);

  if (
    !Number.isFinite(value) ||
    value < 0.5 ||
    value > 0.99
  ) {
    throw new Error(
      'FACE_MATCH_THRESHOLD must be a number between 0.5 and 0.99.'
    );
  }

  return value;
}

function cosineSimilarity(a, b) {
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    a.length !== FACE_EMBEDDING_DIMENSIONS ||
    b.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new FaceEnrollmentError(
      400,
      'Face descriptors could not be compared.'
    );
  }

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let index = 0; index < a.length; index += 1) {
    const valueA = Number(a[index]);
    const valueB = Number(b[index]);

    if (
      !Number.isFinite(valueA) ||
      !Number.isFinite(valueB)
    ) {
      throw new FaceEnrollmentError(
        400,
        'Face descriptor comparison contains an invalid value.'
      );
    }

    dot += valueA * valueB;
    magA += valueA * valueA;
    magB += valueB * valueB;
  }

  const denominator =
    Math.sqrt(magA) * Math.sqrt(magB);

  if (
    !Number.isFinite(denominator) ||
    denominator < 0.000001
  ) {
    throw new FaceEnrollmentError(
      400,
      'Face descriptors could not be compared.'
    );
  }

  return Math.max(
    -1,
    Math.min(1, dot / denominator)
  );
}

'@

if (-not $service.Contains('function cosineSimilarity(')) {
  if (-not $service.Contains($marker1)) {
    throw 'Could not locate service insertion point.'
  }

  $service = $service.Replace(
    $marker1,
    $insert1 + $marker1
  )
}

$marker2 = @'
  function verifyStoredTemplate(voterId) {
'@

$insert2 = @'
  function compareFaceTemplate({
    voterId,
    modelId,
    embedding,
  }) {
    const voter = findVoterVerification.get(voterId);

    if (!voter) {
      throw new FaceEnrollmentError(
        404,
        'Voter account not found.'
      );
    }

    if (voter.verification_status !== 'VERIFIED') {
      throw new FaceEnrollmentError(
        403,
        'Voter verification is required before face comparison.'
      );
    }

    if (modelId !== FACE_MODEL_ID) {
      throw new FaceEnrollmentError(
        400,
        'Unsupported face descriptor model.'
      );
    }

    const row = findEnrollment.get(voterId);

    if (!row) {
      throw new FaceEnrollmentError(
        409,
        'No enrolled face template is available for this voter.'
      );
    }

    const storedTemplate =
      decryptAndVerifyTemplate({
        voterId,
        row,
        key: encryptionKey,
      });

    if (
      storedTemplate.version !== 1 ||
      storedTemplate.model_id !== FACE_MODEL_ID ||
      !Array.isArray(storedTemplate.embedding) ||
      storedTemplate.embedding.length !==
        FACE_EMBEDDING_DIMENSIONS
    ) {
      throw new Error(
        'Stored face template has an unsupported format.'
      );
    }

    const normalizedProbe =
      normalizeEmbedding(embedding);

    const similarity = cosineSimilarity(
      storedTemplate.embedding,
      normalizedProbe
    );

    const threshold = readMatchThreshold();

    return {
      model_id: FACE_MODEL_ID,
      embedding_dimensions:
        FACE_EMBEDDING_DIMENSIONS,
      similarity: Number(
        similarity.toFixed(6)
      ),
      threshold,
      face_signal_match:
        similarity >= threshold,
      advisory_only: true,
    };
  }

'@

if (-not $service.Contains('function compareFaceTemplate(')) {
  if (-not $service.Contains($marker2)) {
    throw 'Could not locate verifyStoredTemplate in service.'
  }

  $service = $service.Replace(
    $marker2,
    $insert2 + $marker2
  )
}

$oldReturn = @'
  return {
    enrollFaceTemplate,
    getEnrollmentStatus,
    verifyStoredTemplate,
  };
'@

$newReturn = @'
  return {
    compareFaceTemplate,
    enrollFaceTemplate,
    getEnrollmentStatus,
    verifyStoredTemplate,
  };
'@

if ($service.Contains($oldReturn)) {
  $service = $service.Replace(
    $oldReturn,
    $newReturn
  )
}
elseif (-not $service.Contains('compareFaceTemplate,')) {
  throw 'Could not export compareFaceTemplate from the service.'
}

Set-Content -Path $servicePath -Value $service -Encoding UTF8

# -------------------------------------------------------------------
# 2. Patch face_enrollment_routes.js with POST /verify
# -------------------------------------------------------------------
$routes = Get-Content $routesPath -Raw

$limiterMarker = @'
  const enrollmentLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many face enrolment attempts. Please try again later.',
    },
  });

  router.use(authenticateVoter);
'@

$limiterReplacement = @'
  const enrollmentLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many face enrolment attempts. Please try again later.',
    },
  });

  const verificationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many face comparison attempts. Please try again later.',
    },
  });

  router.use(authenticateVoter);
'@

if (-not $routes.Contains('const verificationLimiter = rateLimit(')) {
  if (-not $routes.Contains($limiterMarker)) {
    throw 'Could not locate enrolment limiter block.'
  }

  $routes = $routes.Replace(
    $limiterMarker,
    $limiterReplacement
  )
}

$postMarker = @'
  router.post('/', enrollmentLimiter, (req, res) => {
'@

$verifyRoute = @'
  router.post(
    '/verify',
    verificationLimiter,
    (req, res) => {
      const parsed =
        enrollmentSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          error:
            'Invalid face descriptor payload.',
          issues: parsed.error.issues.map(
            (issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
            })
          ),
        });
      }

      try {
        const comparison =
          faceEnrollmentService
            .compareFaceTemplate({
              voterId: req.voterId,
              modelId:
                parsed.data.model_id,
              embedding:
                parsed.data.embedding,
            });

        return res.json({
          message:
            'Face comparison completed.',
          ...comparison,
          security: {
            authoritative_access_control:
              false,
            password_otp_admin_verification_required:
              true,
          },
          privacy: {
            raw_images_stored: false,
            ballot_data_accessed: false,
            blockchain_data_written: false,
          },
        });
      } catch (error) {
        if (
          error instanceof
          FaceEnrollmentError
        ) {
          return res
            .status(error.statusCode)
            .json({
              error: error.message,
            });
        }

        console.error(
          'face comparison error:',
          error
        );

        return res
          .status(500)
          .json({
            error: 'Server error.',
          });
      }
    }
  );

'@

if (-not $routes.Contains("router.post(\n    '/verify'")) {
  if (-not $routes.Contains($postMarker)) {
    throw 'Could not locate face enrolment POST route.'
  }

  $routes = $routes.Replace(
    $postMarker,
    $verifyRoute + $postMarker
  )
}

Set-Content -Path $routesPath -Value $routes -Encoding UTF8

# -------------------------------------------------------------------
# 3. Extend isolated tests.
# -------------------------------------------------------------------
$test = Get-Content $testPath -Raw

$testMarker = @'
assert.equal(service.verifyStoredTemplate(1), true);

const row = db.prepare(`
'@

$testInsert = @'
assert.equal(service.verifyStoredTemplate(1), true);

const sameFaceComparison =
  service.compareFaceTemplate({
    voterId: 1,
    modelId: FACE_MODEL_ID,
    embedding,
  });

assert.equal(
  sameFaceComparison.face_signal_match,
  true
);
assert.equal(
  sameFaceComparison.advisory_only,
  true
);
assert.ok(
  sameFaceComparison.similarity > 0.99
);

const differentEmbedding = Array.from(
  {
    length:
      FACE_EMBEDDING_DIMENSIONS,
  },
  (_, index) =>
    index % 2 === 0 ? 1 : -1
);

const differentComparison =
  service.compareFaceTemplate({
    voterId: 1,
    modelId: FACE_MODEL_ID,
    embedding:
      differentEmbedding,
  });

assert.ok(
  Number.isFinite(
    differentComparison.similarity
  )
);

const row = db.prepare(`
'@

if (-not $test.Contains('sameFaceComparison')) {
  if (-not $test.Contains($testMarker)) {
    throw 'Could not locate test insertion point.'
  }

  $test = $test.Replace(
    $testMarker,
    $testInsert
  )
}

$consoleMarker = @'
  BlockchainDataChanged: false,
});
'@

$consoleReplacement = @'
  BlockchainDataChanged: false,
  AdvisoryFaceComparisonCreated: true,
  PasswordOtpAdminRemainAuthoritative: true,
});
'@

if (
  $test.Contains($consoleMarker) -and
  -not $test.Contains(
    'AdvisoryFaceComparisonCreated'
  )
) {
  $test = $test.Replace(
    $consoleMarker,
    $consoleReplacement
  )
}

Set-Content -Path $testPath -Value $test -Encoding UTF8

# -------------------------------------------------------------------
# 4. Syntax + isolated tests.
# -------------------------------------------------------------------
Write-Host ""
Write-Host "Checking JavaScript syntax..."

foreach ($path in @(
  $servicePath,
  $routesPath,
  $testPath
)) {
  Write-Host "Checking: $([System.IO.Path]::GetFileName($path))"

  node --check $path

  if ($LASTEXITCODE -ne 0) {
    throw "JavaScript syntax check failed: $path"
  }
}

Write-Host ""
Write-Host "Running isolated face-enrolment and comparison tests..."

Push-Location $backend
try {
  node .\test_face_enrollment.js

  if ($LASTEXITCODE -ne 0) {
    throw 'SecureVote face comparison tests failed.'
  }
}
finally {
  Pop-Location
}

Write-Host ""
Write-Host "SecureVote Step 3D.1 advisory face-matching backend installed successfully."
Write-Host "Protected endpoint: POST /api/me/face-enrollment/verify"
Write-Host "Comparison metric: cosine similarity"
Write-Host "Default academic threshold: 0.72"
Write-Host "Threshold override env: FACE_MATCH_THRESHOLD"
Write-Host "Comparison result is advisory only: True"
Write-Host "Password + OTP + administrator verification remain authoritative: True"
Write-Host "Raw image storage added: False"
Write-Host "Voting / ballot / blockchain / admin logic changed: False"
Write-Host ""
Write-Host "Next: restart the SecureVote backend and confirm the 2-ballot integrity check still passes."
