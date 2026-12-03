$ErrorActionPreference = 'Stop'

# SecureVote Admin Audit & Reports - Step 3 installer
# Adds a permanent, append-only, hash-chained administrator audit trail.

$backendPath = 'C:\dev\backend'
$frontendPath = 'C:\dev\voting-app'
$dbPath = Join-Path $backendPath 'db.js'
$routesPath = Join-Path $backendPath 'admin_routes.js'
$appPath = Join-Path $frontendPath 'App.js'
$dashboardPath = Join-Path $frontendPath 'src\screens\AdminDashboardScreen.js'
$auditScreenPath = Join-Path $frontendPath 'src\screens\AdminAuditReportsScreen.js'
$backupRoot = 'C:\dev\securevote-backups'
$backupPath = Join-Path $backupRoot (
  'admin-audit-step3-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
)

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,

    [Parameter(Mandatory = $true)]
    [string]$Content
  )

  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Normalize-Lf {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text
  )

  return [regex]::Replace($Text, "\r\n?", "`n")
}

function Replace-Required {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text,

    [Parameter(Mandatory = $true)]
    [string]$OldText,

    [Parameter(Mandatory = $true)]
    [string]$NewText,

    [Parameter(Mandatory = $true)]
    [string]$Label
  )

  $oldNormalized = Normalize-Lf $OldText
  $newNormalized = Normalize-Lf $NewText

  if (-not $Text.Contains($oldNormalized)) {
    throw "Required code marker was not found: $Label"
  }

  return $Text.Replace($oldNormalized, $newNormalized)
}

$requiredPaths = @(
  $dbPath,
  $routesPath,
  $appPath,
  $dashboardPath
)

foreach ($requiredPath in $requiredPaths) {
  if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
    throw "Required project file was not found: $requiredPath"
  }
}

if (Test-Path -LiteralPath $auditScreenPath) {
  throw (
    'AdminAuditReportsScreen.js already exists. ' +
    'Step 3 was stopped to avoid overwriting an existing file.'
  )
}

$dbSource = Normalize-Lf ([System.IO.File]::ReadAllText($dbPath))
$routesSource = Normalize-Lf ([System.IO.File]::ReadAllText($routesPath))
$appSource = Normalize-Lf ([System.IO.File]::ReadAllText($appPath))
$dashboardSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($dashboardPath)
)

if (
  $dbSource.Contains('administrator_audit_log') -or
  $routesSource.Contains("'/audit'") -or
  $appSource.Contains('AdminAuditReportsScreen')
) {
  throw (
    'Step 3 appears to be fully or partially installed already. ' +
    'No files were changed.'
  )
}

New-Item -ItemType Directory -Path $backupPath -Force | Out-Null
Copy-Item -LiteralPath $dbPath -Destination $backupPath
Copy-Item -LiteralPath $routesPath -Destination $backupPath
Copy-Item -LiteralPath $appPath -Destination $backupPath
Copy-Item -LiteralPath $dashboardPath -Destination $backupPath

$dbOld = '    CREATE TABLE IF NOT EXISTS elections ('

$dbNew = @'
    CREATE TABLE IF NOT EXISTS administrator_audit_log (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      administrator_id      INTEGER,
      administrator_role    TEXT,
      action                TEXT    NOT NULL
        CHECK (length(action) BETWEEN 3 AND 80),
      resource_type         TEXT    NOT NULL
        CHECK (length(resource_type) BETWEEN 3 AND 40),
      resource_id           TEXT,
      outcome               TEXT    NOT NULL
        CHECK (outcome IN ('SUCCESS', 'WARNING', 'DENIED', 'FAILED')),
      details_json          TEXT    NOT NULL DEFAULT '{}',
      request_id            TEXT    NOT NULL UNIQUE
        CHECK (length(request_id) = 36),
      previous_hash         TEXT    UNIQUE
        CHECK (
          previous_hash IS NULL OR
          length(previous_hash) = 64
        ),
      entry_hash            TEXT    NOT NULL UNIQUE
        CHECK (length(entry_hash) = 64),
      created_at            TEXT    NOT NULL,

      FOREIGN KEY (administrator_id)
        REFERENCES administrators(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (previous_hash)
        REFERENCES administrator_audit_log(entry_hash)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_admin_audit_created
      ON administrator_audit_log(created_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS
      idx_admin_audit_action
      ON administrator_audit_log(action, id DESC);

    CREATE TRIGGER IF NOT EXISTS
      prevent_admin_audit_update
      BEFORE UPDATE ON administrator_audit_log
    BEGIN
      SELECT RAISE(
        ABORT,
        'Administrator audit entries are append-only.'
      );
    END;

    CREATE TRIGGER IF NOT EXISTS
      prevent_admin_audit_delete
      BEFORE DELETE ON administrator_audit_log
    BEGIN
      SELECT RAISE(
        ABORT,
        'Administrator audit entries cannot be deleted.'
      );
    END;

    CREATE TABLE IF NOT EXISTS elections (
'@

$dbSource = Replace-Required `
  -Text $dbSource `
  -OldText $dbOld `
  -NewText $dbNew `
  -Label 'database audit schema insertion point'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText "const bcrypt = require('bcrypt');" `
  -NewText (@'
const bcrypt = require('bcrypt');
const crypto = require('crypto');
'@
  ) `
  -Label 'crypto import'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
const allowedStatusTransitions = {
'@
  ) `
  -NewText (@'
const auditQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(100),

    before_id: z.coerce
      .number()
      .int()
      .positive()
      .optional(),
  })
  .strict();

const allowedStatusTransitions = {
'@
  ) `
  -Label 'audit query validation schema'

$auditHelpers = @'

  function calculateAuditHash(entry) {
    const canonicalEntry = JSON.stringify({
      request_id: entry.request_id,
      administrator_id:
        entry.administrator_id ?? null,
      administrator_role:
        entry.administrator_role ?? null,
      action: entry.action,
      resource_type: entry.resource_type,
      resource_id: entry.resource_id ?? null,
      outcome: entry.outcome,
      details_json: entry.details_json || '{}',
      created_at: entry.created_at,
      previous_hash: entry.previous_hash ?? null,
    });

    return crypto
      .createHash('sha256')
      .update(canonicalEntry, 'utf8')
      .digest('hex');
  }

  function appendAdminAuditEntry({
    adminId = null,
    adminRole = null,
    action,
    resourceType,
    resourceId = null,
    outcome = 'SUCCESS',
    details = {},
  }) {
    const previous = db
      .prepare(`
        SELECT entry_hash
        FROM administrator_audit_log
        ORDER BY id DESC
        LIMIT 1
      `)
      .get();

    const entry = {
      request_id: crypto.randomUUID(),
      administrator_id:
        adminId !== null &&
        adminId !== undefined &&
        Number.isSafeInteger(Number(adminId)) &&
        Number(adminId) > 0
          ? Number(adminId)
          : null,
      administrator_role:
        typeof adminRole === 'string'
          ? adminRole
          : null,
      action,
      resource_type: resourceType,
      resource_id:
        resourceId === null ||
        resourceId === undefined
          ? null
          : String(resourceId),
      outcome,
      details_json: JSON.stringify(details || {}),
      created_at: new Date().toISOString(),
      previous_hash: previous
        ? previous.entry_hash
        : null,
    };

    const entryHash = calculateAuditHash(entry);

    const result = db
      .prepare(`
        INSERT INTO administrator_audit_log (
          administrator_id,
          administrator_role,
          action,
          resource_type,
          resource_id,
          outcome,
          details_json,
          request_id,
          previous_hash,
          entry_hash,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        entry.administrator_id,
        entry.administrator_role,
        entry.action,
        entry.resource_type,
        entry.resource_id,
        entry.outcome,
        entry.details_json,
        entry.request_id,
        entry.previous_hash,
        entryHash,
        entry.created_at
      );

    return {
      id: Number(result.lastInsertRowid),
      ...entry,
      entry_hash: entryHash,
    };
  }

  const recordAdminAudit = db.transaction(
    (entry) => appendAdminAuditEntry(entry)
  );

  function verifyAdminAuditChain() {
    const entries = db
      .prepare(`
        SELECT
          id,
          administrator_id,
          administrator_role,
          action,
          resource_type,
          resource_id,
          outcome,
          details_json,
          request_id,
          previous_hash,
          entry_hash,
          created_at
        FROM administrator_audit_log
        ORDER BY id ASC
      `)
      .all();

    let expectedPreviousHash = null;

    for (const entry of entries) {
      const expectedHash = calculateAuditHash(entry);

      if (
        entry.previous_hash !== expectedPreviousHash ||
        entry.entry_hash !== expectedHash
      ) {
        return {
          valid: false,
          entriesChecked: entries.length,
          failedEntryId: entry.id,
          latestHash:
            entries.length > 0
              ? entries[entries.length - 1].entry_hash
              : null,
        };
      }

      expectedPreviousHash = entry.entry_hash;
    }

    return {
      valid: true,
      entriesChecked: entries.length,
      failedEntryId: null,
      latestHash: expectedPreviousHash,
    };
  }

  function parseAuditDetails(value) {
    try {
      const parsed = JSON.parse(value || '{}');

      return parsed && typeof parsed === 'object'
        ? parsed
        : {};
    } catch {
      return {};
    }
  }
'@

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
  const router = express.Router();

  const adminLoginLimiter = rateLimit({
'@
  ) `
  -NewText (
    "  const router = express.Router();`n" +
    (Normalize-Lf $auditHelpers) +
    "`n  const adminLoginLimiter = rateLimit({`n"
  ) `
  -Label 'administrator audit helper functions'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
        if (
          !administrator ||
          administrator.is_active !== 1 ||
          !passwordCorrect
        ) {
          return res.status(401).json({
            error:
              'Invalid administrator credentials.',
          });
        }

        const token = createAdminAccessToken(
'@
  ) `
  -NewText (@'
        if (
          !administrator ||
          administrator.is_active !== 1 ||
          !passwordCorrect
        ) {
          try {
            recordAdminAudit.immediate({
              action: 'ADMIN_LOGIN_FAILED',
              resourceType: 'AUTHENTICATION',
              outcome: 'DENIED',
              details: {
                reason: 'invalid_credentials',
              },
            });
          } catch (auditError) {
            console.error(
              'administrator failed-login audit error:',
              auditError
            );
          }

          return res.status(401).json({
            error:
              'Invalid administrator credentials.',
          });
        }

        recordAdminAudit.immediate({
          adminId: administrator.id,
          adminRole: administrator.role,
          action: 'ADMIN_LOGIN_SUCCEEDED',
          resourceType: 'AUTHENTICATION',
          outcome: 'SUCCESS',
          details: {
            authentication_method: 'password',
          },
        });

        const token = createAdminAccessToken(
'@
  ) `
  -Label 'administrator login auditing'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
        return res.json({
          checked_at: new Date().toISOString(),
'@
  ) `
  -NewText (@'
        const checkedAt = new Date().toISOString();

        recordAdminAudit.immediate({
          adminId: req.administrator.id,
          adminRole: req.administrator.role,
          action: 'INTEGRITY_CHECK_COMPLETED',
          resourceType: 'SECURITY',
          outcome: allChecksPassed
            ? 'SUCCESS'
            : 'WARNING',
          details: {
            all_checks_passed: allChecksPassed,
            participation_records: participationRecords,
            anonymous_ballots: anonymousBallots,
            difference,
            ballots_checked: Number(
              integrity.ballotsChecked || 0
            ),
          },
        });

        return res.json({
          checked_at: checkedAt,
'@
  ) `
  -Label 'integrity-check auditing'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
  const createElectionTransaction = db.transaction(
    ({ title, constituency }) => {
'@
  ) `
  -NewText (@'
  const createElectionTransaction = db.transaction(
    ({ title, constituency, adminId, adminRole }) => {
'@
  ) `
  -Label 'election transaction audit context'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
      return {
        election: db
          .prepare(`
            SELECT
              id,
              title,
              constituency,
              status,
              created_at
            FROM elections
            WHERE id = ?
          `)
          .get(Number(result.lastInsertRowid)),
      };
'@
  ) `
  -NewText (@'
      const election = db
        .prepare(`
          SELECT
            id,
            title,
            constituency,
            status,
            created_at
          FROM elections
          WHERE id = ?
        `)
        .get(Number(result.lastInsertRowid));

      appendAdminAuditEntry({
        adminId,
        adminRole,
        action: 'ELECTION_CREATED',
        resourceType: 'ELECTION',
        resourceId: election.id,
        outcome: 'SUCCESS',
        details: {
          title: election.title,
          constituency: election.constituency,
          status: election.status,
        },
      });

      return { election };
'@
  ) `
  -Label 'election creation audit entry'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
            constituency:
              validation.data.constituency,
          });
'@
  ) `
  -NewText (@'
            constituency:
              validation.data.constituency,
            adminId: req.administrator.id,
            adminRole: req.administrator.role,
          });
'@
  ) `
  -Label 'election creation actor context'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
  const createCandidateTransaction = db.transaction(
    ({ electionId, name, party }) => {
'@
  ) `
  -NewText (@'
  const createCandidateTransaction = db.transaction(
    ({
      electionId,
      name,
      party,
      adminId,
      adminRole,
    }) => {
'@
  ) `
  -Label 'candidate transaction audit context'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
      return {
        candidate: {
          id: Number(result.lastInsertRowid),
          election_id: electionId,
          name,
          party,
        },
      };
'@
  ) `
  -NewText (@'
      const candidate = {
        id: Number(result.lastInsertRowid),
        election_id: electionId,
        name,
        party,
      };

      appendAdminAuditEntry({
        adminId,
        adminRole,
        action: 'CANDIDATE_CREATED',
        resourceType: 'CANDIDATE',
        resourceId: candidate.id,
        outcome: 'SUCCESS',
        details: {
          election_id: electionId,
          candidate_name: name,
          party,
        },
      });

      return { candidate };
'@
  ) `
  -Label 'candidate creation audit entry'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
            name: validation.data.name,
            party: validation.data.party,
          });
'@
  ) `
  -NewText (@'
            name: validation.data.name,
            party: validation.data.party,
            adminId: req.administrator.id,
            adminRole: req.administrator.role,
          });
'@
  ) `
  -Label 'candidate creation actor context'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
  const updateElectionStatus = db.transaction(
    ({ electionId, requestedStatus }) => {
'@
  ) `
  -NewText (@'
  const updateElectionStatus = db.transaction(
    ({
      electionId,
      requestedStatus,
      adminId,
      adminRole,
    }) => {
'@
  ) `
  -Label 'election status transaction audit context'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
      return {
        election: {
          ...election,
          status: requestedStatus,
        },
      };
'@
  ) `
  -NewText (@'
      appendAdminAuditEntry({
        adminId,
        adminRole,
        action: 'ELECTION_STATUS_CHANGED',
        resourceType: 'ELECTION',
        resourceId: electionId,
        outcome: 'SUCCESS',
        details: {
          title: election.title,
          previous_status: election.status,
          new_status: requestedStatus,
        },
      });

      return {
        election: {
          ...election,
          status: requestedStatus,
        },
      };
'@
  ) `
  -Label 'election status audit entry'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
            requestedStatus:
              validation.data.status,
          });
'@
  ) `
  -NewText (@'
            requestedStatus:
              validation.data.status,
            adminId: req.administrator.id,
            adminRole: req.administrator.role,
          });
'@
  ) `
  -Label 'election status actor context'

$auditEndpoint = @'

  // GET /api/admin/audit
  // Returns administrator actions only. Passwords, OTPs, tokens,
  // voter identities and ballot choices are never stored here.
  router.get(
    '/audit',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    (req, res) => {
      const validation = auditQuerySchema.safeParse(
        req.query
      );

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const limit = validation.data.limit;
        const beforeId =
          validation.data.before_id || null;
        const integrity = verifyAdminAuditChain();

        const total = db
          .prepare(`
            SELECT COUNT(*) AS count
            FROM administrator_audit_log
          `)
          .get();

        const rows = db
          .prepare(`
            SELECT
              log.id,
              log.administrator_id,
              COALESCE(
                administrator.full_name,
                'Unauthenticated request'
              ) AS actor_name,
              log.administrator_role,
              log.action,
              log.resource_type,
              log.resource_id,
              log.outcome,
              log.details_json,
              log.request_id,
              log.previous_hash,
              log.entry_hash,
              log.created_at
            FROM administrator_audit_log AS log
            LEFT JOIN administrators AS administrator
              ON administrator.id = log.administrator_id
            WHERE (? IS NULL OR log.id < ?)
            ORDER BY log.id DESC
            LIMIT ?
          `)
          .all(beforeId, beforeId, limit + 1);

        const hasMore = rows.length > limit;
        const visibleRows = rows.slice(0, limit);
        const entries = visibleRows.map((row) => ({
          id: row.id,
          administrator_id: row.administrator_id,
          actor_name: row.actor_name,
          administrator_role:
            row.administrator_role,
          action: row.action,
          resource_type: row.resource_type,
          resource_id: row.resource_id,
          outcome: row.outcome,
          details: parseAuditDetails(
            row.details_json
          ),
          request_id: row.request_id,
          previous_hash: row.previous_hash,
          entry_hash: row.entry_hash,
          created_at: row.created_at,
        }));

        return res.json({
          generated_at: new Date().toISOString(),
          total_entries: Number(total.count || 0),
          integrity: {
            valid: integrity.valid,
            entries_checked:
              integrity.entriesChecked,
            failed_entry_id:
              integrity.failedEntryId,
            latest_hash: integrity.latestHash,
          },
          has_more: hasMore,
          next_before_id:
            hasMore && entries.length > 0
              ? entries[entries.length - 1].id
              : null,
          entries,
        });
      } catch (err) {
        console.error(
          'administrator audit log error:',
          err
        );

        return res.status(500).json({
          error:
            'Unable to load the administrator audit log.',
        });
      }
    }
  );
'@

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText (@'
  return router;
}
'@
  ) `
  -NewText (
    (Normalize-Lf $auditEndpoint) +
    "`n  return router;`n}`n"
  ) `
  -Label 'protected administrator audit endpoint'

$appSource = Replace-Required `
  -Text $appSource `
  -OldText (@'
import AdminDashboardScreen from
  './src/screens/AdminDashboardScreen';
'@
  ) `
  -NewText (@'
import AdminDashboardScreen from
  './src/screens/AdminDashboardScreen';

import AdminAuditReportsScreen from
  './src/screens/AdminAuditReportsScreen';
'@
  ) `
  -Label 'audit screen import'

$appSource = Replace-Required `
  -Text $appSource `
  -OldText (@'
        <Stack.Screen
          name="AdminDashboard"
          component={AdminDashboardScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />
'@
  ) `
  -NewText (@'
        <Stack.Screen
          name="AdminDashboard"
          component={AdminDashboardScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />

        <Stack.Screen
          name="AdminAuditReports"
          component={AdminAuditReportsScreen}
          options={{
            headerShown: false,
          }}
        />
'@
  ) `
  -Label 'audit screen navigation route'

$dashboardSource = Replace-Required `
  -Text $dashboardSource `
  -OldText (@'
  function showPlannedWorkspace(label) {
    setNotice(
      label +
        ' will be connected as a separate protected workspace. This integrity overview remains read-only.'
    );
  }
'@
  ) `
  -NewText (@'
  function openWorkspace(label) {
    if (label === 'Audit & Reports') {
      navigation.navigate('AdminAuditReports');
      return;
    }

    setNotice(
      label +
        ' will be connected as a separate protected workspace. This integrity overview remains read-only.'
    );
  }
'@
  ) `
  -Label 'audit workspace navigation function'

$dashboardSource = $dashboardSource.Replace(
  'showPlannedWorkspace',
  'openWorkspace'
)

$dashboardSource = Replace-Required `
  -Text $dashboardSource `
  -OldText (@'
        A permanent append-only administrator audit
        trail will be connected in Audit & Reports.
'@
  ) `
  -NewText (@'
        Permanent administrator actions are preserved in
        the protected Audit & Reports workspace.
'@
  ) `
  -Label 'permanent audit activity note'

$dashboardSource = $dashboardSource.Replace(
  "? 'Systems secure'",
  "? 'Integrity checks passed'"
)

$auditScreenSource = @'
// AdminAuditReportsScreen.js - protected administrator audit trail

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://192.168.1.37:4000';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  navy: '#102A43',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  textMuted: '#62748A',
  border: '#DCE4EC',
  paleBlue: '#EEF5FF',
  blueBorder: '#C9DAF5',
  green: '#16833A',
  paleGreen: '#F2FAF2',
  greenBorder: '#C9E3C8',
  saffron: '#F28C28',
  paleSaffron: '#FFF5E8',
  danger: '#B42318',
  paleRed: '#FFF0EE',
  redBorder: '#F3C7C2',
};

const filters = [
  { key: 'ALL', label: 'All activity' },
  { key: 'AUTHENTICATION', label: 'Authentication' },
  { key: 'SECURITY', label: 'Integrity checks' },
  { key: 'ELECTION', label: 'Election changes' },
];

function formatDateTime(value) {
  if (!value) {
    return 'Time unavailable';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Time unavailable';
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function shortHash(value) {
  if (!value) {
    return 'Genesis entry';
  }

  return value.slice(0, 12) + '...';
}

function humanizeKey(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function displayValue(value) {
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (value === null || value === undefined) {
    return 'Not recorded';
  }

  return String(value);
}

function actionPresentation(action) {
  const presentations = {
    ADMIN_LOGIN_SUCCEEDED: {
      label: 'Administrator signed in',
      icon: 'key-outline',
      color: colors.primary,
      background: colors.paleBlue,
    },
    ADMIN_LOGIN_FAILED: {
      label: 'Administrator sign-in denied',
      icon: 'alert-circle-outline',
      color: colors.danger,
      background: colors.paleRed,
    },
    INTEGRITY_CHECK_COMPLETED: {
      label: 'Integrity verification completed',
      icon: 'shield-checkmark-outline',
      color: colors.green,
      background: colors.paleGreen,
    },
    ELECTION_CREATED: {
      label: 'Election created',
      icon: 'calendar-outline',
      color: colors.saffron,
      background: colors.paleSaffron,
    },
    CANDIDATE_CREATED: {
      label: 'Candidate added',
      icon: 'people-outline',
      color: colors.saffron,
      background: colors.paleSaffron,
    },
    ELECTION_STATUS_CHANGED: {
      label: 'Election status changed',
      icon: 'swap-horizontal-outline',
      color: colors.primary,
      background: colors.paleBlue,
    },
  };

  return presentations[action] || {
    label: humanizeKey(action),
    icon: 'document-text-outline',
    color: colors.primary,
    background: colors.paleBlue,
  };
}

function entryCategory(entry) {
  if (entry.resource_type === 'CANDIDATE') {
    return 'ELECTION';
  }

  return entry.resource_type;
}

function safeDetails(details) {
  const forbidden = [
    'password',
    'otp',
    'token',
    'secret',
    'voter',
    'phone',
    'email',
    'choice',
  ];

  return Object.entries(details || {})
    .filter(([key]) =>
      forbidden.every(
        (word) => !key.toLowerCase().includes(word)
      )
    )
    .slice(0, 6);
}

export default function AdminAuditReportsScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const compact = width < 760;

  const [profile, setProfile] = useState(null);
  const [audit, setAudit] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const clearAdminSession = useCallback(async () => {
    await AsyncStorage.multiRemove([
      'adminToken',
      'adminProfile',
    ]);

    navigation.reset({
      index: 0,
      routes: [{ name: 'AdminLogin' }],
    });
  }, [navigation]);

  const authorizedRequest = useCallback(
    async (path) => {
      const token =
        await AsyncStorage.getItem('adminToken');

      if (!token) {
        await clearAdminSession();
        throw new Error(
          'Administrator session not found.'
        );
      }

      const response = await fetch(API + path, {
        headers: {
          Authorization: 'Bearer ' + token,
        },
      });

      const body =
        await response.json().catch(() => ({}));

      if (
        response.status === 401 ||
        response.status === 403
      ) {
        await clearAdminSession();
        throw new Error(
          'Your administrator session has expired.'
        );
      }

      if (!response.ok) {
        throw new Error(
          body.error ||
            'Unable to load administrator audit data.'
        );
      }

      return body;
    },
    [clearAdminSession]
  );

  const loadAudit = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      try {
        const responses = await Promise.all([
          authorizedRequest('/api/admin/me'),
          authorizedRequest('/api/admin/audit?limit=100'),
        ]);

        setProfile(responses[0]);
        setAudit(responses[1]);
      } catch (err) {
        if (!err.message.includes('session')) {
          setError(
            err.message === 'Network request failed'
              ? 'Cannot reach the SecureVote server. Confirm that the backend is running.'
              : err.message
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authorizedRequest]
  );

  useEffect(() => {
    loadAudit();
  }, []);

  const filteredEntries = useMemo(() => {
    const entries = Array.isArray(audit?.entries)
      ? audit.entries
      : [];

    if (filter === 'ALL') {
      return entries;
    }

    return entries.filter(
      (entry) => entryCategory(entry) === filter
    );
  }, [audit, filter]);

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingPage}>
        <View style={styles.loadingIcon}>
          <Ionicons
            name="document-text-outline"
            size={30}
            color={colors.primary}
          />
        </View>
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />
        <Text style={styles.loadingText}>
          Verifying the administrator audit trail...
        </Text>
      </SafeAreaView>
    );
  }

  const integrityPassed =
    audit?.integrity?.valid === true;
  const latestEntry = audit?.entries?.[0] || null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <View style={styles.brandIcon}>
            <Ionicons
              name="shield-checkmark"
              size={23}
              color={colors.primary}
            />
          </View>
          <View>
            <Text style={styles.brandText}>
              SecureVote
            </Text>
            <Text style={styles.brandSubtext}>
              AUDIT & REPORTS
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {!compact && profile ? (
            <View style={styles.accountCopy}>
              <Text style={styles.accountName}>
                {profile.full_name || profile.email}
              </Text>
              <Text style={styles.accountRole}>
                {profile.role === 'AUDITOR'
                  ? 'Security Auditor'
                  : 'Election Administrator'}
              </Text>
            </View>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Return to administrator overview"
          >
            <Ionicons
              name="arrow-back-outline"
              size={19}
              color={colors.primary}
            />
            {!compact ? (
              <Text style={styles.headerButtonText}>
                Overview
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={clearAdminSession}
            accessibilityRole="button"
            accessibilityLabel="Sign out of administrator account"
          >
            <Ionicons
              name="log-out-outline"
              size={19}
              color={colors.primary}
            />
            {!compact ? (
              <Text style={styles.headerButtonText}>
                Sign out
              </Text>
            ) : null}
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.page}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadAudit(true)}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.content}>
          <View style={styles.headingRow}>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>
                Administrator Audit & Reports
              </Text>
              <Text style={styles.subtitle}>
                A permanent record of protected administrator
                and election-management activity.
              </Text>
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.refreshButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => loadAudit(true)}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel="Refresh administrator audit log"
            >
              <Ionicons
                name="refresh-outline"
                size={20}
                color="#FFFFFF"
              />
              <Text style={styles.refreshButtonText}>
                Refresh
              </Text>
            </Pressable>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={21}
                color={colors.danger}
              />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View
            style={[
              styles.integrityBanner,
              integrityPassed
                ? styles.integrityPassed
                : styles.integrityWarning,
            ]}
          >
            <View style={styles.integrityCopyRow}>
              <View
                style={[
                  styles.integrityIcon,
                  integrityPassed
                    ? styles.integrityIconPassed
                    : styles.integrityIconWarning,
                ]}
              >
                <Ionicons
                  name={
                    integrityPassed
                      ? 'shield-checkmark-outline'
                      : 'warning-outline'
                  }
                  size={27}
                  color={
                    integrityPassed
                      ? colors.green
                      : colors.danger
                  }
                />
              </View>
              <View style={styles.integrityTextWrap}>
                <Text style={styles.integrityTitle}>
                  {integrityPassed
                    ? 'Audit chain verified'
                    : 'Audit chain requires attention'}
                </Text>
                <Text style={styles.integrityText}>
                  {Number(
                    audit?.integrity?.entries_checked || 0
                  )}{' '}
                  append-only entries were cryptographically
                  checked.
                </Text>
              </View>
            </View>

            <View style={styles.hashBadge}>
              <Text style={styles.hashLabel}>
                LATEST HASH
              </Text>
              <Text style={styles.hashValue}>
                {shortHash(
                  audit?.integrity?.latest_hash
                )}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.summaryGrid,
              !compact && styles.summaryGridWide,
            ]}
          >
            <SummaryCard
              icon="document-text-outline"
              label="Permanent entries"
              value={String(audit?.total_entries || 0)}
              tone="blue"
              wide={!compact}
            />
            <SummaryCard
              icon="shield-checkmark-outline"
              label="Chain status"
              value={integrityPassed ? 'Verified' : 'Attention'}
              tone={integrityPassed ? 'green' : 'red'}
              wide={!compact}
            />
            <SummaryCard
              icon="time-outline"
              label="Latest recorded event"
              value={
                latestEntry
                  ? formatDateTime(latestEntry.created_at)
                  : 'No entries yet'
              }
              tone="saffron"
              wide={!compact}
            />
          </View>

          <View style={styles.sectionHeadingRow}>
            <View>
              <Text style={styles.sectionTitle}>
                Recorded activity
              </Text>
              <Text style={styles.sectionSubtitle}>
                Newest permanent entries are shown first.
              </Text>
            </View>
            <Text style={styles.resultCount}>
              {filteredEntries.length} shown
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {filters.map((item) => {
              const active = filter === item.key;

              return (
                <Pressable
                  key={item.key}
                  style={({ pressed }) => [
                    styles.filterChip,
                    active && styles.filterChipActive,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() => setFilter(item.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.filterText,
                      active && styles.filterTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {filteredEntries.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons
                name="document-text-outline"
                size={34}
                color={colors.textMuted}
              />
              <Text style={styles.emptyTitle}>
                No matching audit entries
              </Text>
              <Text style={styles.emptyText}>
                Administrator actions will appear here as
                they are securely recorded.
              </Text>
            </View>
          ) : (
            <View style={styles.entriesList}>
              {filteredEntries.map((entry) => (
                <AuditEntry
                  key={entry.id}
                  entry={entry}
                  compact={compact}
                />
              ))}
            </View>
          )}

          {audit?.has_more ? (
            <Text style={styles.moreText}>
              Showing the newest 100 entries. Older records
              remain preserved in the database.
            </Text>
          ) : null}

          <View style={styles.privacyNote}>
            <Ionicons
              name="eye-off-outline"
              size={19}
              color={colors.primary}
            />
            <Text style={styles.privacyText}>
              This log never stores passwords, OTPs, access
              tokens, voter identities or ballot choices.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryCard({ icon, label, value, tone, wide }) {
  const toneStyle =
    tone === 'green'
      ? styles.toneGreen
      : tone === 'saffron'
        ? styles.toneSaffron
        : tone === 'red'
          ? styles.toneRed
          : styles.toneBlue;

  const iconColor =
    tone === 'green'
      ? colors.green
      : tone === 'saffron'
        ? colors.saffron
        : tone === 'red'
          ? colors.danger
          : colors.primary;

  return (
    <View style={[styles.summaryCard, wide && styles.summaryCardWide]}>
      <View style={[styles.summaryIcon, toneStyle]}>
        <Ionicons name={icon} size={22} color={iconColor} />
      </View>
      <View style={styles.summaryCopy}>
        <Text style={styles.summaryValue}>{value}</Text>
        <Text style={styles.summaryLabel}>{label}</Text>
      </View>
    </View>
  );
}

function AuditEntry({ entry, compact }) {
  const presentation = actionPresentation(entry.action);
  const details = safeDetails(entry.details);
  const successful = entry.outcome === 'SUCCESS';

  return (
    <View style={styles.entryCard}>
      <View
        style={[
          styles.entryTop,
          compact && styles.entryTopCompact,
        ]}
      >
        <View style={styles.entryIdentity}>
          <View
            style={[
              styles.entryIcon,
              { backgroundColor: presentation.background },
            ]}
          >
            <Ionicons
              name={presentation.icon}
              size={21}
              color={presentation.color}
            />
          </View>
          <View style={styles.entryTitleWrap}>
            <Text style={styles.entryTitle}>
              {presentation.label}
            </Text>
            <Text style={styles.entryMeta}>
              {entry.actor_name} -{' '}
              {entry.administrator_role || 'No authenticated role'}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.outcomeBadge,
            successful
              ? styles.outcomeSuccess
              : styles.outcomeWarning,
          ]}
        >
          <Text
            style={[
              styles.outcomeText,
              successful
                ? styles.outcomeTextSuccess
                : styles.outcomeTextWarning,
            ]}
          >
            {entry.outcome}
          </Text>
        </View>
      </View>

      <Text style={styles.entryTime}>
        {formatDateTime(entry.created_at)}
      </Text>

      {details.length > 0 ? (
        <View style={styles.detailsGrid}>
          {details.map(([key, value]) => (
            <View key={key} style={styles.detailItem}>
              <Text style={styles.detailLabel}>
                {humanizeKey(key)}
              </Text>
              <Text style={styles.detailValue}>
                {displayValue(value)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.entryFooter}>
        <Text style={styles.footerMeta}>
          {humanizeKey(entry.resource_type)}
          {entry.resource_id
            ? ' #' + entry.resource_id
            : ''}
        </Text>
        <Text style={styles.footerHash}>
          Hash {shortHash(entry.entry_hash)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingPage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    gap: 14,
  },
  loadingIcon: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  topBar: {
    minHeight: 62,
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    marginRight: 10,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '900',
  },
  brandSubtext: {
    marginTop: 1,
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  accountCopy: {
    alignItems: 'flex-end',
    marginRight: 8,
  },
  accountName: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '800',
  },
  accountRole: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 9,
  },
  headerButton: {
    minHeight: 40,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.surface,
  },
  headerButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  buttonPressed: {
    opacity: 0.72,
  },
  scroll: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 34,
    paddingBottom: 40,
  },
  content: {
    width: '100%',
    maxWidth: 1180,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 20,
    marginBottom: 22,
  },
  headingCopy: {
    flex: 1,
  },
  title: {
    color: colors.navy,
    fontSize: 30,
    fontWeight: '900',
  },
  subtitle: {
    maxWidth: 680,
    marginTop: 7,
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
  },
  refreshButton: {
    minHeight: 44,
    paddingHorizontal: 17,
    borderRadius: 11,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  refreshButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  errorBox: {
    marginBottom: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.redBorder,
    borderRadius: 12,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  integrityBanner: {
    padding: 20,
    borderWidth: 1,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 18,
  },
  integrityPassed: {
    backgroundColor: colors.paleGreen,
    borderColor: colors.greenBorder,
  },
  integrityWarning: {
    backgroundColor: colors.paleRed,
    borderColor: colors.redBorder,
  },
  integrityCopyRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  integrityIcon: {
    width: 52,
    height: 52,
    marginRight: 14,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  integrityIconPassed: {
    backgroundColor: '#E1F4E4',
  },
  integrityIconWarning: {
    backgroundColor: '#FFE2DE',
  },
  integrityTextWrap: {
    flex: 1,
  },
  integrityTitle: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '900',
  },
  integrityText: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  hashBadge: {
    minWidth: 130,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  hashLabel: {
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  hashValue: {
    marginTop: 3,
    color: colors.navy,
    fontSize: 11,
    fontWeight: '800',
  },
  summaryGrid: {
    marginTop: 18,
    gap: 12,
  },
  summaryGridWide: {
    flexDirection: 'row',
  },
  summaryCard: {
    minHeight: 92,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCardWide: {
    flex: 1,
  },
  summaryIcon: {
    width: 44,
    height: 44,
    marginRight: 13,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toneBlue: {
    backgroundColor: colors.paleBlue,
  },
  toneGreen: {
    backgroundColor: colors.paleGreen,
  },
  toneSaffron: {
    backgroundColor: colors.paleSaffron,
  },
  toneRed: {
    backgroundColor: colors.paleRed,
  },
  summaryCopy: {
    flex: 1,
  },
  summaryValue: {
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  summaryLabel: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  sectionHeadingRow: {
    marginTop: 30,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 20,
    fontWeight: '900',
  },
  sectionSubtitle: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 12,
  },
  resultCount: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
  },
  filterRow: {
    paddingVertical: 16,
    gap: 9,
  },
  filterChip: {
    minHeight: 38,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 19,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  filterText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  entriesList: {
    gap: 12,
  },
  entryCard: {
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 14,
  },
  entryTopCompact: {
    flexWrap: 'wrap',
  },
  entryIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  entryIcon: {
    width: 42,
    height: 42,
    marginRight: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryTitleWrap: {
    flex: 1,
  },
  entryTitle: {
    color: colors.navy,
    fontSize: 14,
    fontWeight: '900',
  },
  entryMeta: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 11,
  },
  outcomeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  outcomeSuccess: {
    backgroundColor: colors.paleGreen,
  },
  outcomeWarning: {
    backgroundColor: colors.paleRed,
  },
  outcomeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  outcomeTextSuccess: {
    color: colors.green,
  },
  outcomeTextWarning: {
    color: colors.danger,
  },
  entryTime: {
    marginTop: 10,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  detailsGrid: {
    marginTop: 13,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  detailItem: {
    minWidth: 150,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: '#F8FAFC',
  },
  detailLabel: {
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  detailValue: {
    marginTop: 3,
    color: colors.navy,
    fontSize: 11,
    fontWeight: '700',
  },
  entryFooter: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  footerMeta: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
  },
  footerHash: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
  },
  emptyState: {
    minHeight: 220,
    padding: 28,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 12,
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  emptyText: {
    maxWidth: 420,
    marginTop: 6,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  moreText: {
    marginTop: 12,
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  privacyNote: {
    marginTop: 18,
    padding: 14,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  privacyText: {
    flex: 1,
    color: colors.primaryDark,
    fontSize: 11,
    lineHeight: 17,
  },
});
'@

try {
  Write-Utf8NoBom -Path $dbPath -Content $dbSource
  Write-Utf8NoBom -Path $routesPath -Content $routesSource
  Write-Utf8NoBom -Path $appPath -Content $appSource
  Write-Utf8NoBom -Path $dashboardPath -Content $dashboardSource
  Write-Utf8NoBom `
    -Path $auditScreenPath `
    -Content (Normalize-Lf $auditScreenSource)

  Push-Location $backendPath
  try {
    & node --check 'db.js'
    if ($LASTEXITCODE -ne 0) {
      throw 'db.js failed the Node.js syntax check.'
    }

    & node --check 'admin_routes.js'
    if ($LASTEXITCODE -ne 0) {
      throw 'admin_routes.js failed the Node.js syntax check.'
    }
  } finally {
    Pop-Location
  }

  $checks = [PSCustomObject]@{
    AuditTable = $dbSource.Contains(
      'CREATE TABLE IF NOT EXISTS administrator_audit_log'
    )
    AppendOnlyTriggers =
      $dbSource.Contains('prevent_admin_audit_update') -and
      $dbSource.Contains('prevent_admin_audit_delete')
    HashChainedAudit =
      $routesSource.Contains('calculateAuditHash') -and
      $routesSource.Contains('verifyAdminAuditChain')
    ProtectedAuditEndpoint =
      $routesSource.Contains("router.get(`n    '/audit'") -and
      $routesSource.Contains('authenticateAdministrator')
    AuditScreenCreated = Test-Path -LiteralPath $auditScreenPath
    NavigationUpdated =
      $appSource.Contains('AdminAuditReportsScreen')
    DashboardConnected =
      $dashboardSource.Contains(
        "navigation.navigate('AdminAuditReports')"
      )
  }

  $checks

  $failed = @(
    $checks.PSObject.Properties |
      Where-Object { $_.Value -ne $true }
  )

  if ($failed.Count -gt 0) {
    throw (
      'One or more Step 3 installation checks failed: ' +
      (($failed.Name) -join ', ')
    )
  }

  Write-Host ''
  Write-Host (
    'SecureVote administrator Audit & Reports Step 3 ' +
    'installed successfully.'
  ) -ForegroundColor Green
  Write-Host "Backup created at: $backupPath"
  Write-Host (
    'Restart the backend and Expo frontend to activate ' +
    'the new audit workspace.'
  )
} catch {
  Write-Host ''
  Write-Host (
    'Step 3 installation failed. Restoring the original files...'
  ) -ForegroundColor Red

  Copy-Item `
    -LiteralPath (Join-Path $backupPath 'db.js') `
    -Destination $dbPath `
    -Force
  Copy-Item `
    -LiteralPath (Join-Path $backupPath 'admin_routes.js') `
    -Destination $routesPath `
    -Force
  Copy-Item `
    -LiteralPath (Join-Path $backupPath 'App.js') `
    -Destination $appPath `
    -Force
  Copy-Item `
    -LiteralPath (
      Join-Path $backupPath 'AdminDashboardScreen.js'
    ) `
    -Destination $dashboardPath `
    -Force

  if (Test-Path -LiteralPath $auditScreenPath) {
    Remove-Item -LiteralPath $auditScreenPath -Force
  }

  throw
}
