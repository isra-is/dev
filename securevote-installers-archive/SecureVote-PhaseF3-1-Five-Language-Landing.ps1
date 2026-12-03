[CmdletBinding()]
param(
  [string]$ProjectRoot = 'C:\dev\voting-app'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Replace-LiteralOnce {
  param(
    [string]$Text,
    [string]$Old,
    [string]$New,
    [string]$Label
  )

  $Old = $Old.Replace("`r`n", "`n")
  $New = $New.Replace("`r`n", "`n")

  $first = $Text.IndexOf($Old, [StringComparison]::Ordinal)
  if ($first -lt 0) {
    throw "Required App.js marker was not found: $Label"
  }

  $second = $Text.IndexOf($Old, $first + $Old.Length, [StringComparison]::Ordinal)
  if ($second -ge 0) {
    throw "App.js marker appeared more than once: $Label"
  }

  return $Text.Substring(0, $first) + $New + $Text.Substring($first + $Old.Length)
}

function Replace-RegexOnce {
  param(
    [string]$Text,
    [string]$Pattern,
    [string]$New,
    [string]$Label
  )

  $New = $New.Replace("`r`n", "`n")

  $regex = [System.Text.RegularExpressions.Regex]::new(
    $Pattern,
    ([System.Text.RegularExpressions.RegexOptions]::Singleline -bor
      [System.Text.RegularExpressions.RegexOptions]::Multiline)
  )
  $matches = $regex.Matches($Text)
  if ($matches.Count -ne 1) {
    throw "Expected exactly one App.js match for $Label; found $($matches.Count)."
  }

  return $regex.Replace(
    $Text,
    [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $New },
    1
  )
}

function Write-Base64Utf8File {
  param(
    [string]$Base64,
    [string]$Path
  )

  $bytes = [Convert]::FromBase64String($Base64)
  [System.IO.File]::WriteAllBytes($Path, $bytes)
}

$appPath = Join-Path $ProjectRoot 'App.js'
$i18nPath = Join-Path $ProjectRoot 'src\i18n\SecureVoteI18n.js'
$selectorPath = Join-Path $ProjectRoot 'src\i18n\SecureVoteLanguageSelector.js'
$packagePath = Join-Path $ProjectRoot 'package.json'

foreach ($requiredPath in @($appPath, $i18nPath, $packagePath)) {
  if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
    throw "Required project file was not found: $requiredPath"
  }
}

$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$appOriginal = [System.IO.File]::ReadAllText($appPath, [System.Text.Encoding]::UTF8)
$i18nOriginal = [System.IO.File]::ReadAllText($i18nPath, [System.Text.Encoding]::UTF8)
$selectorExisted = Test-Path -LiteralPath $selectorPath -PathType Leaf
$selectorOriginal = if ($selectorExisted) {
  [System.IO.File]::ReadAllText($selectorPath, [System.Text.Encoding]::UTF8)
} else {
  $null
}

if ($appOriginal -notmatch 'SecureVoteI18nProvider') {
  throw 'Phase F2 provider marker is missing from App.js.'
}
if ($i18nOriginal -notmatch "securevote_language_v1") {
  throw 'Phase F2 storage marker is missing from SecureVoteI18n.js.'
}
if ($appOriginal -match 'SecureVoteLanguageSelector') {
  throw 'Phase F3.1 appears to be installed already. This installer stopped without changing files.'
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = "C:\dev\securevote-backups\phase-f3-1-five-language-$timestamp"
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
Copy-Item -LiteralPath $appPath -Destination (Join-Path $backupRoot 'App.js')
Copy-Item -LiteralPath $i18nPath -Destination (Join-Path $backupRoot 'SecureVoteI18n.js')
if ($selectorExisted) {
  Copy-Item -LiteralPath $selectorPath -Destination (Join-Path $backupRoot 'SecureVoteLanguageSelector.js')
}

Write-Host "Backup created at: $backupRoot" -ForegroundColor Cyan
Write-Host 'Installing SecureVote Phase F3.1 five-language Landing experience...' -ForegroundColor Cyan

$providerImportOld = @'
import {
  SecureVoteI18nProvider,
} from './src/i18n/SecureVoteI18n';
'@
$providerImportNew = @'
import {
  SecureVoteI18nProvider,
  useSecureVoteI18n,
} from './src/i18n/SecureVoteI18n';

import SecureVoteLanguageSelector from
  './src/i18n/SecureVoteLanguageSelector';
'@

$languageButtonOld = @'
              <Pressable
                style={({ pressed }) => [
                  styles.languageButton,
                  pressed &&
                    styles.headerButtonPressed,
                ]}
                onPress={showLanguages}
                accessibilityRole="button"
                accessibilityLabel="Select language"
              >
                <Ionicons
                  name="globe-outline"
                  size={16}
                  color={colors.text}
                />

                <Text style={styles.languageText}>
                  English
                </Text>

                <Ionicons
                  name="chevron-down"
                  size={14}
                  color={colors.textMuted}
                />
              </Pressable>
'@
$languageButtonNew = @'
              <SecureVoteLanguageSelector />
'@

$app = $appOriginal.Replace("`r`n", "`n")
$app = Replace-LiteralOnce $app $providerImportOld $providerImportNew 'i18n import'
$hookNew = @'
  const { width } = useWindowDimensions();
  const { languageInfo, t } = useSecureVoteI18n();
'@
$app = Replace-LiteralOnce $app '  const { width } = useWindowDimensions();' $hookNew 'Landing i18n hook'

$app = Replace-RegexOnce $app '(?m)^  function showLanguages\(\) \{.*?^  \}\r?\n\r?\n' '' 'obsolete language alert'
$app = Replace-LiteralOnce $app $languageButtonOld $languageButtonNew 'Landing language button'

$accessibilityFunctionNew = @'
  function showAccessibility() {
    Alert.alert(
      t('common.accessibility'),
      t('landing.accessibilityMessage')
    );
  }
'@
$app = Replace-RegexOnce $app "  function showAccessibility\(\) \{.*?^  \}" $accessibilityFunctionNew 'accessibility alert'

$helpFunctionNew = @'
  function showHelp() {
    Alert.alert(
      t('common.helpAccessibility'),
      t('landing.helpMessage')
    );
  }
'@
$app = Replace-RegexOnce $app "  function showHelp\(\) \{.*?^  \}" $helpFunctionNew 'help alert'

$brandOld = @'
              <Text style={styles.brandName}>
                SecureVote
              </Text>
'@
$brandNew = @'
              <Text style={styles.brandName}>
                {t('common.appName')}
              </Text>
'@
$app = Replace-LiteralOnce $app $brandOld $brandNew 'brand text'

$app = Replace-LiteralOnce $app '            accessibilityLabel="Secure ballot box with a verified ballot"' "            accessibilityLabel={t('landing.heroAccessibility')}" 'hero accessibility label'

$titleOld = @'
          <Text style={styles.title}>
            Secure voting made simple
          </Text>
'@
$titleNew = @'
          <Text
            style={[
              styles.title,
              { writingDirection: languageInfo.direction },
            ]}
          >
            {t('landing.title')}
          </Text>
'@
$app = Replace-LiteralOnce $app $titleOld $titleNew 'Landing title'

$subtitleOld = @'
          <Text style={styles.subtitle}>
            Verify your identity, cast your vote
            privately, and receive a secure
            verification receipt.
          </Text>
'@
$subtitleNew = @'
          <Text
            style={[
              styles.subtitle,
              { writingDirection: languageInfo.direction },
            ]}
          >
            {t('landing.subtitle')}
          </Text>
'@
$app = Replace-LiteralOnce $app $subtitleOld $subtitleNew 'Landing subtitle'

$app = Replace-LiteralOnce $app '            accessibilityLabel="Voter Login"' "            accessibilityLabel={t('landing.voterLogin')}" 'login accessibility label'
$loginTextOld = @'
            <Text style={styles.primaryButtonText}>
              Voter Login
            </Text>
'@
$loginTextNew = @'
            <Text
              style={[
                styles.primaryButtonText,
                { writingDirection: languageInfo.direction },
              ]}
            >
              {t('landing.voterLogin')}
            </Text>
'@
$app = Replace-LiteralOnce $app $loginTextOld $loginTextNew 'login button text'

$app = Replace-LiteralOnce $app '            accessibilityLabel="New Voter Registration"' "            accessibilityLabel={t('landing.newRegistration')}" 'registration accessibility label'
$registrationTextOld = @'
            <Text style={styles.secondaryButtonText}>
              New Voter Registration
            </Text>
'@
$registrationTextNew = @'
            <Text
              style={[
                styles.secondaryButtonText,
                { writingDirection: languageInfo.direction },
              ]}
            >
              {t('landing.newRegistration')}
            </Text>
'@
$app = Replace-LiteralOnce $app $registrationTextOld $registrationTextNew 'registration button text'

$app = Replace-LiteralOnce $app '              title="One eligible voter, one vote"' "              title={t('landing.assuranceOne')}" 'assurance one'
$app = Replace-LiteralOnce $app '              title="Identity separated from vote choice"' "              title={t('landing.assurancePrivacy')}" 'assurance privacy'
$app = Replace-LiteralOnce $app '              title="Protected against record alteration"' "              title={t('landing.assuranceIntegrity')}" 'assurance integrity'
$app = Replace-LiteralOnce $app '            accessibilityLabel="Help and Accessibility"' "            accessibilityLabel={t('common.helpAccessibility')}" 'help accessibility label'
$helpTextOld = @'
              <Text style={styles.helpText}>
                Help & Accessibility
              </Text>
'@
$helpTextNew = @'
              <Text
                style={[
                  styles.helpText,
                  { writingDirection: languageInfo.direction },
                ]}
              >
                {t('common.helpAccessibility')}
              </Text>
'@
$app = Replace-LiteralOnce $app $helpTextOld $helpTextNew 'help text'

$footerNew = @'
<Text
            style={[
              styles.footer,
              { writingDirection: languageInfo.direction },
            ]}
          >
            {t('landing.footer')}
          </Text>
'@
$app = Replace-RegexOnce $app '<Text style=\{styles\.footer\}>.*?</Text>' $footerNew 'footer text'

$i18nBase64 = 'aW1wb3J0IFJlYWN0LCB7CiAgY3JlYXRlQ29udGV4dCwKICB1c2VDb250ZXh0LAogIHVzZUVmZmVjdCwKICB1c2VNZW1vLAogIHVzZVN0YXRlLAp9IGZyb20gJ3JlYWN0JzsKCmltcG9ydCBBc3luY1N0b3JhZ2UgZnJvbQogICdAcmVhY3QtbmF0aXZlLWFzeW5jLXN0b3JhZ2UvYXN5bmMtc3RvcmFnZSc7Cgpjb25zdCBTVE9SQUdFX0tFWSA9ICdzZWN1cmV2b3RlX2xhbmd1YWdlX3YxJzsKCmV4cG9ydCBjb25zdCBTVVBQT1JURURfTEFOR1VBR0VTID0gWwogIHsgY29kZTogJ2VuJywgbGFiZWw6ICdFbmdsaXNoJywgbmF0aXZlTGFiZWw6ICdFbmdsaXNoJywgZGlyZWN0aW9uOiAnbHRyJyB9LAogIHsgY29kZTogJ2tuJywgbGFiZWw6ICdLYW5uYWRhJywgbmF0aXZlTGFiZWw6ICfgspXgsqjgs43gsqjgsqEnLCBkaXJlY3Rpb246ICdsdHInIH0sCiAgeyBjb2RlOiAndXInLCBsYWJlbDogJ1VyZHUnLCBuYXRpdmVMYWJlbDogJ9in2LHYr9mIJywgZGlyZWN0aW9uOiAncnRsJyB9LAogIHsgY29kZTogJ2hpJywgbGFiZWw6ICdIaW5kaScsIG5hdGl2ZUxhYmVsOiAn4KS54KS/4KSo4KWN4KSm4KWAJywgZGlyZWN0aW9uOiAnbHRyJyB9LAogIHsgY29kZTogJ21sJywgbGFiZWw6ICdNYWxheWFsYW0nLCBuYXRpdmVMYWJlbDogJ+C0ruC0suC0r+C0vuC0s+C0gicsIGRpcmVjdGlvbjogJ2x0cicgfSwKXTsKCmNvbnN0IHRyYW5zbGF0aW9ucyA9IHsKICBlbjogewogICAgY29tbW9uOiB7CiAgICAgIGFwcE5hbWU6ICdTZWN1cmVWb3RlJywgY2hvb3NlTGFuZ3VhZ2U6ICdDaG9vc2UgbGFuZ3VhZ2UnLCBzZWxlY3RMYW5ndWFnZTogJ1NlbGVjdCBsYW5ndWFnZScsCiAgICAgIGFjY2Vzc2liaWxpdHk6ICdBY2Nlc3NpYmlsaXR5JywgaGVscEFjY2Vzc2liaWxpdHk6ICdIZWxwICYgQWNjZXNzaWJpbGl0eScsIGNvbnRpbnVlOiAnQ29udGludWUnLAogICAgICBjYW5jZWw6ICdDYW5jZWwnLCBiYWNrOiAnQmFjaycsIGNsb3NlOiAnQ2xvc2UnLCBzaWduT3V0OiAnU2lnbiBvdXQnLCBsb2FkaW5nOiAnTG9hZGluZy4uLicsCiAgICB9LAogICAgbGFuZGluZzogewogICAgICB0aXRsZTogJ1NlY3VyZSB2b3RpbmcgbWFkZSBzaW1wbGUnLAogICAgICBzdWJ0aXRsZTogJ1ZlcmlmeSB5b3VyIGlkZW50aXR5LCBjYXN0IHlvdXIgdm90ZSBwcml2YXRlbHksIGFuZCByZWNlaXZlIGEgc2VjdXJlIHZlcmlmaWNhdGlvbiByZWNlaXB0LicsCiAgICAgIHZvdGVyTG9naW46ICdWb3RlciBMb2dpbicsIG5ld1JlZ2lzdHJhdGlvbjogJ05ldyBWb3RlciBSZWdpc3RyYXRpb24nLAogICAgICBhc3N1cmFuY2VPbmU6ICdPbmUgZWxpZ2libGUgdm90ZXIsIG9uZSB2b3RlJywKICAgICAgYXNzdXJhbmNlUHJpdmFjeTogJ0lkZW50aXR5IHNlcGFyYXRlZCBmcm9tIHZvdGUgY2hvaWNlJywKICAgICAgYXNzdXJhbmNlSW50ZWdyaXR5OiAnUHJvdGVjdGVkIGFnYWluc3QgcmVjb3JkIGFsdGVyYXRpb24nLAogICAgICBoZXJvQWNjZXNzaWJpbGl0eTogJ1NlY3VyZSBiYWxsb3QgYm94IHdpdGggYSB2ZXJpZmllZCBiYWxsb3QnLAogICAgICBhY2Nlc3NpYmlsaXR5TWVzc2FnZTogJ1ZvaWNlIGd1aWRhbmNlLCBzY3JlZW4tcmVhZGVyIHN1cHBvcnQgYW5kIGxhcmdlci10ZXh0IGNvbnRyb2xzIHdpbGwgYmUgY29ubmVjdGVkIGhlcmUuJywKICAgICAgaGVscE1lc3NhZ2U6ICdTZWN1cmVWb3RlIHdpbGwgcHJvdmlkZSBndWlkZWQgdm90aW5nIGluc3RydWN0aW9ucyBhbmQgYWNjZXNzaWJpbGl0eSBzdXBwb3J0IGZyb20gdGhpcyBzZWN0aW9uLicsCiAgICAgIGZvb3RlcjogJ0FjYWRlbWljIHByb3RvdHlwZSDigJQgbm90IGFmZmlsaWF0ZWQgd2l0aCB0aGUgRWxlY3Rpb24gQ29tbWlzc2lvbiBvZiBJbmRpYS4nLAogICAgfSwKICAgIGxvZ2luOiB7IHdlbGNvbWVCYWNrOiAnV2VsY29tZSBiYWNrJywgdmVyaWZ5WW91OiAnVmVyaWZ5IGl04oCZcyB5b3UnLCBpZGVudGlmaWVyOiAnRW1haWwgb3IgbW9iaWxlIG51bWJlcicsIHBhc3N3b3JkOiAnUGFzc3dvcmQnLCB2b3RlckxvZ2luOiAnVm90ZXIgTG9naW4nLCB2ZXJpZnlDb250aW51ZTogJ1ZlcmlmeSBhbmQgQ29udGludWUnLCBvdHBMYWJlbDogJ1NpeC1kaWdpdCB2ZXJpZmljYXRpb24gY29kZScgfSwKICAgIGRhc2hib2FyZDogeyB0aXRsZTogJ1ZvdGVyIERhc2hib2FyZCcsIGNob29zZUNhbmRpZGF0ZTogJ0Nob29zZSBjYW5kaWRhdGUnLCB2aWV3UmVzdWx0czogJ1ZpZXcgcmVzdWx0cycsIGZhY2VTZWN1cml0eTogJ0ZhY2Ugc2VjdXJpdHknIH0sCiAgICBhY2Nlc3NpYmlsaXR5OiB7IHZvaWNlR3VpZGFuY2U6ICdWb2ljZSBndWlkYW5jZScsIGxhcmdlclRleHQ6ICdMYXJnZXIgdGV4dCcsIHNjcmVlblJlYWRlcjogJ1NjcmVlbi1yZWFkZXIgc3VwcG9ydCcgfSwKICB9LAogIGtuOiB7CiAgICBjb21tb246IHsKICAgICAgYXBwTmFtZTogJ1NlY3VyZVZvdGUnLCBjaG9vc2VMYW5ndWFnZTogJ+CyreCyvuCyt+CzhuCyr+CyqOCzjeCyqOCzgSDgsobgsq/gs43gspXgs4bgsq7gsr7gsqHgsr8nLCBzZWxlY3RMYW5ndWFnZTogJ+CyreCyvuCyt+CzhuCyr+CyqOCzjeCyqOCzgSDgsobgsq/gs43gspXgs4bgsq7gsr7gsqHgsr8nLAogICAgICBhY2Nlc3NpYmlsaXR5OiAn4LKq4LON4LKw4LK14LOH4LK2IOCyuOCzjOCysuCyreCzjeCyrycsIGhlbHBBY2Nlc3NpYmlsaXR5OiAn4LK44LK54LK+4LKvIOCyruCypOCzjeCypOCzgSDgsqrgs43gsrDgsrXgs4fgsrYg4LK44LOM4LKy4LKt4LON4LKvJywgY29udGludWU6ICfgsq7gs4HgsoLgsqbgs4HgsrXgsrDgsr/gsrjgsr8nLAogICAgICBjYW5jZWw6ICfgsrDgsqbgs43gsqbgs4Hgsq7gsr7gsqHgsr8nLCBiYWNrOiAn4LK54LK/4LKC4LKm4LOGJywgY2xvc2U6ICfgsq7gs4Hgsprgs43gsprgsr8nLCBzaWduT3V0OiAn4LK44LOI4LKo4LONIOCylOCyn+CzjScsIGxvYWRpbmc6ICfgsrLgs4vgsqHgs40g4LKG4LKX4LOB4LKk4LON4LKk4LK/4LKm4LOGLi4uJywKICAgIH0sCiAgICBsYW5kaW5nOiB7CiAgICAgIHRpdGxlOiAn4LK44LOB4LKw4LKV4LON4LK34LK/4LKkIOCyruCypOCypuCyvuCyqCDgsojgspcg4LK44LKw4LKz4LK14LK+4LKX4LK/4LKm4LOGJywKICAgICAgc3VidGl0bGU6ICfgsqjgsr/gsq7gs43gsq4g4LKX4LOB4LKw4LOB4LKk4LKo4LON4LKo4LOBIOCyquCysOCyv+CytuCzgOCysuCyv+CyuOCyvywg4LKo4LK/4LKu4LON4LKuIOCyruCypOCyteCyqOCzjeCyqOCzgSDgspfgs4zgsqrgs43gsq/gsrXgsr7gspfgsr8g4LKa4LKy4LK+4LKv4LK/4LK44LK/IOCyruCypOCzjeCypOCzgSDgsrjgs4HgsrDgspXgs43gsrfgsr/gsqQg4LKq4LKw4LK/4LK24LOA4LKy4LKo4LK+IOCysOCyuOCzgOCypuCyv+Cyr+CyqOCzjeCyqOCzgSDgsqrgsqHgs4bgsq/gsr/gsrDgsr8uJywKICAgICAgdm90ZXJMb2dpbjogJ+CyruCypOCypuCyvuCysOCysCDgsrLgsr7gspfgsr/gsqjgs40nLCBuZXdSZWdpc3RyYXRpb246ICfgsrngs4rgsrgg4LKu4LKk4LKm4LK+4LKw4LKwIOCyqOCzi+CyguCypuCyo+CyvycsCiAgICAgIGFzc3VyYW5jZU9uZTogJ+CyheCysOCzjeCyuSDgsq7gsqTgsqbgsr7gsrDgsqjgsr/gspfgs4Yg4LKS4LKC4LKm4LOHIOCyruCypCcsCiAgICAgIGFzc3VyYW5jZVByaXZhY3k6ICfgspfgs4HgsrDgs4HgsqTgsr/gsqgg4LKu4LK+4LK54LK/4LKk4LK/IOCyruCypOCypiDgsobgsq/gs43gspXgs4bgsq/gsr/gsoLgsqYg4LKq4LON4LKw4LKk4LON4LKv4LOH4LKV4LK14LK+4LKX4LK/4LKm4LOGJywKICAgICAgYXNzdXJhbmNlSW50ZWdyaXR5OiAn4LKm4LK+4LKW4LKy4LOGIOCyrOCypuCysuCyvuCyteCyo+CzhuCyr+Cyv+CyguCypiDgsrDgspXgs43gsrfgsr/gsrjgsrLgsr7gspfgsr/gsqbgs4YnLAogICAgICBoZXJvQWNjZXNzaWJpbGl0eTogJ+CyquCysOCyv+CytuCzgOCysuCyv+CypCDgsq7gsqTgsqrgsqTgs43gsrDgsqbgs4rgsoLgsqbgsr/gspfgs4Yg4LK44LOB4LKw4LKV4LON4LK34LK/4LKkIOCyruCypOCyquCzhuCyn+CzjeCyn+Cyv+Cyl+CzhicsCiAgICAgIGFjY2Vzc2liaWxpdHlNZXNzYWdlOiAn4LKn4LON4LK14LKo4LK/IOCyruCyvuCysOCzjeCyl+CypuCysOCzjeCytuCyqCwg4LK44LON4LKV4LON4LKw4LOA4LKo4LONIOCysOCzgOCyoeCysOCzjSDgsqzgs4bgsoLgsqzgsrIg4LKu4LKk4LON4LKk4LOBIOCypuCziuCyoeCzjeCyoSDgsoXgspXgs43gsrfgsrDgspfgsrMg4LKo4LK/4LKv4LKC4LKk4LON4LKw4LKj4LK14LKo4LON4LKo4LOBIOCyh+CysuCzjeCysuCyvyDgsrjgs4fgsrDgsr/gsrjgsrLgsr7gspfgs4HgsqTgs43gsqTgsqbgs4YuJywKICAgICAgaGVscE1lc3NhZ2U6ICdTZWN1cmVWb3RlIOCyiCDgsrXgsr/gsq3gsr7gspfgsqbgsrLgs43gsrLgsr8g4LKu4LK+4LKw4LON4LKX4LKm4LKw4LON4LK24LK/4LKkIOCyruCypOCypuCyvuCyqCDgsrjgs4Lgsprgsqjgs4bgspfgsrPgs4Eg4LKu4LKk4LON4LKk4LOBIOCyquCzjeCysOCyteCzh+CytiDgsrjgs4zgsrLgsq3gs43gsq/gsrXgsqjgs43gsqjgs4Eg4LKS4LKm4LKX4LK/4LK44LOB4LKk4LON4LKk4LKm4LOGLicsCiAgICAgIGZvb3RlcjogJ+CytuCziOCyleCzjeCyt+Cyo+Cyv+CylSDgsq7gsr7gsqbgsrDgsr8g4oCUIOCyreCyvuCysOCypOCypiDgsprgs4Hgsqjgsr7gsrXgsqPgsr4g4LKG4LKv4LOL4LKX4LKm4LOK4LKC4LKm4LK/4LKX4LOGIOCyuOCyguCyrOCyguCypyDgsrngs4rgsoLgsqbgsr/gsrLgs43gsrIuJywKICAgIH0sCiAgICBsb2dpbjogeyB3ZWxjb21lQmFjazogJ+CyruCypOCzjeCypOCzhiDgsrjgs43gsrXgsr7gspfgsqQnLCB2ZXJpZnlZb3U6ICfgsqjgsr/gsq7gs43gsq4g4LKX4LOB4LKw4LOB4LKk4LKo4LON4LKo4LOBIOCyquCysOCyv+CytuCzgOCysuCyv+CyuOCyvycsIGlkZW50aWZpZXI6ICfgsofgsq7gs4fgsrLgs40g4LKF4LKl4LK14LK+IOCyruCziuCyrOCziOCysuCzjSDgsrjgsoLgspbgs43gsq/gs4YnLCBwYXNzd29yZDogJ+CyquCyvuCyuOCzjeKAjOCyteCysOCzjeCyoeCzjScsIHZvdGVyTG9naW46ICfgsq7gsqTgsqbgsr7gsrDgsrAg4LKy4LK+4LKX4LK/4LKo4LONJywgdmVyaWZ5Q29udGludWU6ICfgsqrgsrDgsr/gsrbgs4DgsrLgsr/gsrjgsr8g4LKu4LKk4LON4LKk4LOBIOCyruCzgeCyguCypuCzgeCyteCysOCyv+CyuOCyvycsIG90cExhYmVsOiAn4LKG4LKw4LOBIOCyheCyguCyleCzhuCyryDgsqrgsrDgsr/gsrbgs4DgsrLgsqjgsr4g4LKV4LOL4LKh4LONJyB9LAogICAgZGFzaGJvYXJkOiB7IHRpdGxlOiAn4LKu4LKk4LKm4LK+4LKw4LKwIOCyoeCzjeCyr+CyvuCytuCzjeKAjOCyrOCzi+CysOCzjeCyoeCzjScsIGNob29zZUNhbmRpZGF0ZTogJ+CyheCyreCzjeCyr+CysOCzjeCypeCyv+Cyr+CyqOCzjeCyqOCzgSDgsobgsq/gs43gspXgs4bgsq7gsr7gsqHgsr8nLCB2aWV3UmVzdWx0czogJ+Cyq+CysuCyv+CypOCyvuCyguCytuCyl+Cys+CyqOCzjeCyqOCzgSDgsqjgs4vgsqHgsr8nLCBmYWNlU2VjdXJpdHk6ICfgsq7gs4HgspYg4LKt4LKm4LON4LKw4LKk4LOGJyB9LAogICAgYWNjZXNzaWJpbGl0eTogeyB2b2ljZUd1aWRhbmNlOiAn4LKn4LON4LK14LKo4LK/IOCyruCyvuCysOCzjeCyl+CypuCysOCzjeCytuCyqCcsIGxhcmdlclRleHQ6ICfgsqbgs4rgsqHgs43gsqEg4LKF4LKV4LON4LK34LKw4LKX4LKz4LOBJywgc2NyZWVuUmVhZGVyOiAn4LK44LON4LKV4LON4LKw4LOA4LKo4LONIOCysOCzgOCyoeCysOCzjSDgsqzgs4bgsoLgsqzgsrInIH0sCiAgfSwKICB1cjogewogICAgY29tbW9uOiB7CiAgICAgIGFwcE5hbWU6ICdTZWN1cmVWb3RlJywgY2hvb3NlTGFuZ3VhZ2U6ICfYstio2KfZhiDZhdmG2KrYrtioINqp2LHbjNq6Jywgc2VsZWN0TGFuZ3VhZ2U6ICfYstio2KfZhiDZhdmG2KrYrtioINqp2LHbjNq6JywKICAgICAgYWNjZXNzaWJpbGl0eTogJ9ix2LPYp9im24wnLCBoZWxwQWNjZXNzaWJpbGl0eTogJ9mF2K/YryDYp9mI2LEg2LHYs9in2KbbjCcsIGNvbnRpbnVlOiAn2KzYp9ix24wg2LHaqdq+24zauicsCiAgICAgIGNhbmNlbDogJ9mF2YbYs9mI2K4g2qnYsduM2ronLCBiYWNrOiAn2YjYp9m+2LMnLCBjbG9zZTogJ9io2YbYryDaqdix24zauicsIHNpZ25PdXQ6ICfYs9in2KbZhiDYotik2bknLCBsb2FkaW5nOiAn2YTZiNqIINuB2Ygg2LHbgdinINuB25IuLi4nLAogICAgfSwKICAgIGxhbmRpbmc6IHsKICAgICAgdGl0bGU6ICfZhdit2YHZiNi4INmI2YjZudmG2q8g2KfYqCDYotiz2KfZhiDbgduSJywKICAgICAgc3VidGl0bGU6ICfYp9m+2YbbjCDYtNmG2KfYrtiqINqp24wg2KrYtdiv24zZgiDaqdix24zautiMINix2KfYstiv2KfYsduMINqp25Ig2LPYp9iq2r4g2YjZiNm5INiv24zauiDYp9mI2LEg2YXYrdmB2YjYuCDYqti12K/bjNmC24wg2LHYs9uM2K8g2K3Yp9i12YQg2qnYsduM2rrblCcsCiAgICAgIHZvdGVyTG9naW46ICfZiNmI2bnYsSDZhNin2q8g2KfZkNmGJywgbmV3UmVnaXN0cmF0aW9uOiAn2YbYptuSINmI2YjZudixINqp24wg2LHYrNiz2bnYsduM2LTZhicsCiAgICAgIGFzc3VyYW5jZU9uZTogJ9in24zaqSDYp9uB2YQg2YjZiNm52LHYjCDYp9uM2qkg2YjZiNm5JywKICAgICAgYXNzdXJhbmNlUHJpdmFjeTogJ9i02YbYp9iu2Kog2qnZiCDZiNmI2bkg2qnbkiDYp9mG2KrYrtin2Kgg2LPbkiDYp9mE2q8g2LHaqdq+2Kcg2q/bjNinINuB25InLAogICAgICBhc3N1cmFuY2VJbnRlZ3JpdHk6ICfYsduM2qnYp9ix2ogg2YXbjNq6INiq2KjYr9uM2YTbjCDYs9uSINmF2K3ZgdmI2LgnLAogICAgICBoZXJvQWNjZXNzaWJpbGl0eTogJ9iq2LXYr9uM2YIg2LTYr9uBINio24zZhNm5INqp25Ig2LPYp9iq2r4g2YXYrdmB2YjYuCDYqNuM2YTZuSDYqNin2qnYsycsCiAgICAgIGFjY2Vzc2liaWxpdHlNZXNzYWdlOiAn2LXZiNiq24wg2LHbgdmG2YXYp9im24zYjCDYp9iz2qnYsduM2YYg2LHbjNqI2LEg2YXYudin2YjZhtiqINin2YjYsSDYqNqR25Ig2YXYqtmGINqp25Ig2qnZhtm52LHZiNmEINuM24HYp9q6INi02KfZhdmEINqp24zbkiDYrNin2KbbjNq6INqv25LblCcsCiAgICAgIGhlbHBNZXNzYWdlOiAnU2VjdXJlVm90ZSDYp9izINit2LXbkiDZhduM2rog2YXYsdit2YTbgSDZiNin2LEg2YjZiNm52YbaryDbgdiv2KfbjNin2Kog2KfZiNixINix2LPYp9im24wg2qnbjCDYs9uB2YjZhNiqINmB2LHYp9uB2YUg2qnYsduSINqv2KfblCcsCiAgICAgIGZvb3RlcjogJ9iq2LnZhNuM2YXbjCDZhtmF2YjZhtuBIOKAlCDYp9mE24zaqdi02YYg2qnZhduM2LTZhiDYotmBINin2YbaiNuM2Kcg2LPbkiDZiNin2KjYs9iq24Eg2YbbgduM2rrblCcsCiAgICB9LAogICAgbG9naW46IHsgd2VsY29tZUJhY2s6ICfYr9mI2KjYp9ix24Eg2K7ZiNi0INii2YXYr9uM2K8nLCB2ZXJpZnlZb3U6ICfYp9m+2YbbjCDYtNmG2KfYrtiqINqp24wg2KrYtdiv24zZgiDaqdix24zauicsIGlkZW50aWZpZXI6ICfYp9uMINmF24zZhCDbjNinINmF2YjYqNin2KbZhCDZhtmF2KjYsScsIHBhc3N3b3JkOiAn2b7Yp9izINmI2LHaiCcsIHZvdGVyTG9naW46ICfZiNmI2bnYsSDZhNin2q8g2KfZkNmGJywgdmVyaWZ5Q29udGludWU6ICfYqti12K/bjNmCINqp2LHbjNq6INin2YjYsSDYrNin2LHbjCDYsdqp2r7bjNq6Jywgb3RwTGFiZWw6ICfahtq+INuB2YbYr9iz2YjauiDaqdinINiq2LXYr9uM2YLbjCDaqdmI2ognIH0sCiAgICBkYXNoYm9hcmQ6IHsgdGl0bGU6ICfZiNmI2bnYsSDaiNuM2LQg2KjZiNix2ognLCBjaG9vc2VDYW5kaWRhdGU6ICfYp9mF24zYr9mI2KfYsSDZhdmG2KrYrtioINqp2LHbjNq6Jywgdmlld1Jlc3VsdHM6ICfZhtiq2KfYptisINiv24zaqdq+24zauicsIGZhY2VTZWN1cml0eTogJ9qG24HYsduSINqp24wg2K3Zgdin2LjYqicgfSwKICAgIGFjY2Vzc2liaWxpdHk6IHsgdm9pY2VHdWlkYW5jZTogJ9i12YjYqtuMINix24HZhtmF2KfYptuMJywgbGFyZ2VyVGV4dDogJ9io2pHYpyDZhdiq2YYnLCBzY3JlZW5SZWFkZXI6ICfYp9iz2qnYsduM2YYg2LHbjNqI2LEg2YXYudin2YjZhtiqJyB9LAogIH0sCiAgaGk6IHsKICAgIGNvbW1vbjogewogICAgICBhcHBOYW1lOiAnU2VjdXJlVm90ZScsIGNob29zZUxhbmd1YWdlOiAn4KSt4KS+4KS34KS+IOCkmuClgeCkqOClh+CkgicsIHNlbGVjdExhbmd1YWdlOiAn4KSt4KS+4KS34KS+IOCkmuClgeCkqOClh+CkgicsCiAgICAgIGFjY2Vzc2liaWxpdHk6ICfgpLjgpYHgpJfgpK7gpY3gpK/gpKTgpL4nLCBoZWxwQWNjZXNzaWJpbGl0eTogJ+CkuOCkueCkvuCkr+CkpOCkviDgpJTgpLAg4KS44KWB4KSX4KSu4KWN4KSv4KSk4KS+JywgY29udGludWU6ICfgpJzgpL7gpLDgpYAg4KSw4KSW4KWH4KSCJywKICAgICAgY2FuY2VsOiAn4KSw4KSm4KWN4KSmIOCkleCksOClh+CkgicsIGJhY2s6ICfgpLXgpL7gpKrgpLgnLCBjbG9zZTogJ+CkrOCkguCkpiDgpJXgpLDgpYfgpIInLCBzaWduT3V0OiAn4KS44KS+4KSH4KSoIOCkhuCkieCknycsIGxvYWRpbmc6ICfgpLLgpYvgpKEg4KS54KWLIOCksOCkueCkviDgpLngpYguLi4nLAogICAgfSwKICAgIGxhbmRpbmc6IHsKICAgICAgdGl0bGU6ICfgpLjgpYHgpLDgpJXgpY3gpLfgpL/gpKQg4KSu4KSk4KSm4KS+4KSoIOCkheCkrCDgpIbgpLjgpL7gpKgg4KS54KWIJywKICAgICAgc3VidGl0bGU6ICfgpIXgpKrgpKjgpYAg4KSq4KS54KSa4KS+4KSoIOCkuOCkpOCljeCkr+CkvuCkquCkv+CkpCDgpJXgpLDgpYfgpIIsIOCkqOCkv+CknOClgCDgpLDgpYLgpKog4KS44KWHIOCkruCkpOCkpuCkvuCkqCDgpJXgpLDgpYfgpIIg4KSU4KSwIOCkuOClgeCksOCkleCljeCkt+Ckv+CkpCDgpLjgpKTgpY3gpK/gpL7gpKrgpKgg4KSw4KS44KWA4KSmIOCkquCljeCksOCkvuCkquCljeCkpCDgpJXgpLDgpYfgpILgpaQnLAogICAgICB2b3RlckxvZ2luOiAn4KSu4KSk4KSm4KS+4KSk4KS+IOCksuClieCkl+Ckv+CkqCcsIG5ld1JlZ2lzdHJhdGlvbjogJ+CkqOCkr+CkviDgpK7gpKTgpKbgpL7gpKTgpL4g4KSq4KSC4KSc4KWA4KSV4KSw4KSjJywKICAgICAgYXNzdXJhbmNlT25lOiAn4KSP4KSVIOCkquCkvuCkpOCljeCksCDgpK7gpKTgpKbgpL7gpKTgpL4sIOCkj+CklSDgpLXgpYvgpJ8nLAogICAgICBhc3N1cmFuY2VQcml2YWN5OiAn4KSq4KS54KSa4KS+4KSoIOCkleCliyDgpLXgpYvgpJ8g4KSV4KWHIOCkmuCkr+CkqCDgpLjgpYcg4KSF4KSy4KSXIOCksOCkluCkviDgpJfgpK/gpL4g4KS54KWIJywKICAgICAgYXNzdXJhbmNlSW50ZWdyaXR5OiAn4KSw4KS/4KSV4KWJ4KSw4KWN4KShIOCkruClh+CkgiDgpKzgpKbgpLLgpL7gpLUg4KS44KWHIOCkuOClgeCksOCkleCljeCkt+Ckv+CkpCcsCiAgICAgIGhlcm9BY2Nlc3NpYmlsaXR5OiAn4KS44KSk4KWN4KSv4KS+4KSq4KS/4KSkIOCkruCkpOCkquCkpOCljeCksCDgpJXgpYcg4KS44KS+4KSlIOCkuOClgeCksOCkleCljeCkt+Ckv+CkpCDgpK7gpKTgpKrgpYfgpJ/gpYAnLAogICAgICBhY2Nlc3NpYmlsaXR5TWVzc2FnZTogJ+CkteClieCkh+CkuCDgpK7gpL7gpLDgpY3gpJfgpKbgpLDgpY3gpLbgpKgsIOCkuOCljeCkleCljeCksOClgOCkqC3gpLDgpYDgpKHgpLAg4KS44KS54KS+4KSv4KSk4KS+IOCklOCksCDgpKzgpKHgpLzgpYcg4KSF4KSV4KWN4KS34KSw4KWL4KSCIOCkleClhyDgpKjgpL/gpK/gpILgpKTgpY3gpLDgpKMg4KSv4KS54KS+4KSBIOCknOCli+CkoeCkvOClhyDgpJzgpL7gpI/gpILgpJfgpYfgpaQnLAogICAgICBoZWxwTWVzc2FnZTogJ1NlY3VyZVZvdGUg4KSH4KS4IOCkreCkvuCklyDgpK7gpYfgpIIg4KSa4KSw4KSj4KSs4KSm4KWN4KSnIOCkruCkpOCkpuCkvuCkqCDgpKjgpL/gpLDgpY3gpKbgpYfgpLYg4KSU4KSwIOCkuOClgeCkl+CkruCljeCkr+CkpOCkviDgpLjgpLngpL7gpK/gpKTgpL4g4KSq4KWN4KSw4KSm4KS+4KSoIOCkleCksOClh+Ckl+CkvuClpCcsCiAgICAgIGZvb3RlcjogJ+CktuCliOCkleCljeCkt+Cko+Ckv+CklSDgpKjgpK7gpYLgpKjgpL4g4oCUIOCkreCkvuCksOCkpCDgpKjgpL/gpLDgpY3gpLXgpL7gpJrgpKgg4KSG4KSv4KWL4KSXIOCkuOClhyDgpLjgpILgpKzgpKbgpY3gpKcg4KSo4KS54KWA4KSCIOCkueCliOClpCcsCiAgICB9LAogICAgbG9naW46IHsgd2VsY29tZUJhY2s6ICfgpKvgpL/gpLAg4KS44KWHIOCkuOCljeCkteCkvuCkl+CkpCDgpLngpYgnLCB2ZXJpZnlZb3U6ICfgpIXgpKrgpKjgpYAg4KSq4KS54KSa4KS+4KSoIOCkuOCkpOCljeCkr+CkvuCkquCkv+CkpCDgpJXgpLDgpYfgpIInLCBpZGVudGlmaWVyOiAn4KSI4KSu4KWH4KSyIOCkr+CkviDgpK7gpYvgpKzgpL7gpIfgpLIg4KSo4KSC4KSs4KSwJywgcGFzc3dvcmQ6ICfgpKrgpL7gpLjgpLXgpLDgpY3gpKEnLCB2b3RlckxvZ2luOiAn4KSu4KSk4KSm4KS+4KSk4KS+IOCksuClieCkl+Ckv+CkqCcsIHZlcmlmeUNvbnRpbnVlOiAn4KS44KSk4KWN4KSv4KS+4KSq4KS/4KSkIOCkleCksOClh+CkgiDgpJTgpLAg4KSc4KS+4KSw4KWAIOCksOCkluClh+CkgicsIG90cExhYmVsOiAn4KSb4KS5IOCkheCkguCkleCli+CkgiDgpJXgpL4g4KS44KSk4KWN4KSv4KS+4KSq4KSoIOCkleCli+CkoScgfSwKICAgIGRhc2hib2FyZDogeyB0aXRsZTogJ+CkruCkpOCkpuCkvuCkpOCkviDgpKHgpYjgpLbgpKzgpYvgpLDgpY3gpKEnLCBjaG9vc2VDYW5kaWRhdGU6ICfgpIngpK7gpY3gpK7gpYDgpKbgpLXgpL7gpLAg4KSa4KWB4KSo4KWH4KSCJywgdmlld1Jlc3VsdHM6ICfgpKrgpLDgpL/gpKPgpL7gpK4g4KSm4KWH4KSW4KWH4KSCJywgZmFjZVNlY3VyaXR5OiAn4KSa4KWH4KS54KSw4KS+IOCkuOClgeCksOCkleCljeCkt+CkvicgfSwKICAgIGFjY2Vzc2liaWxpdHk6IHsgdm9pY2VHdWlkYW5jZTogJ+CkteClieCkh+CkuCDgpK7gpL7gpLDgpY3gpJfgpKbgpLDgpY3gpLbgpKgnLCBsYXJnZXJUZXh0OiAn4KSs4KSh4KS84KWHIOCkheCkleCljeCkt+CksCcsIHNjcmVlblJlYWRlcjogJ+CkuOCljeCkleCljeCksOClgOCkqC3gpLDgpYDgpKHgpLAg4KS44KS54KS+4KSv4KSk4KS+JyB9LAogIH0sCiAgbWw6IHsKICAgIGNvbW1vbjogewogICAgICBhcHBOYW1lOiAnU2VjdXJlVm90ZScsIGNob29zZUxhbmd1YWdlOiAn4LSt4LS+4LS3IOC0pOC0v+C0sOC0nuC1jeC0nuC1huC0n+C1geC0leC1jeC0leC1geC0lScsIHNlbGVjdExhbmd1YWdlOiAn4LSt4LS+4LS3IOC0pOC0v+C0sOC0nuC1jeC0nuC1huC0n+C1geC0leC1jeC0leC1geC0lScsCiAgICAgIGFjY2Vzc2liaWxpdHk6ICfgtKrgtY3gtLDgtLXgtYfgtLbgtKjgtJXgtY3gtLfgtK7gtKQnLCBoZWxwQWNjZXNzaWJpbGl0eTogJ+C0uOC0ueC0vuC0r+C0teC1geC0giDgtKrgtY3gtLDgtLXgtYfgtLbgtKjgtJXgtY3gtLfgtK7gtKTgtK/gtYHgtIInLCBjb250aW51ZTogJ+C0pOC1geC0n+C0sOC1geC0lScsCiAgICAgIGNhbmNlbDogJ+C0seC0puC1jeC0puC0vuC0leC1jeC0leC1geC0lScsIGJhY2s6ICfgtKTgtL/gtLDgtL/gtJXgtYYnLCBjbG9zZTogJ+C0heC0n+C0r+C1jeC0leC1jeC0leC1geC0lScsIHNpZ25PdXQ6ICfgtLjgtYjgtbsg4LSU4LSf4LWN4LSf4LWNJywgbG9hZGluZzogJ+C0suC1i+C0oeC1jSDgtJrgtYbgtK/gtY3gtK/gtYHgtKjgtY3gtKjgtYEuLi4nLAogICAgfSwKICAgIGxhbmRpbmc6IHsKICAgICAgdGl0bGU6ICfgtLjgtYHgtLDgtJXgtY3gtLfgtL/gtKTgtK7gtL7gtK8g4LS14LWL4LSf4LWN4LSf4LS/4LSC4LSX4LWNIOC0h+C0qOC0vyDgtLLgtLPgtL/gtKTgtIInLAogICAgICBzdWJ0aXRsZTogJ+C0qOC0v+C0meC1jeC0meC0s+C1geC0n+C1hiDgtKTgtL/gtLDgtL/gtJrgtY3gtJrgtLHgtL/gtK/gtb0g4LS44LWN4LSl4LS/4LSw4LWA4LSV4LSw4LS/4LSV4LWN4LSV4LWB4LSVLCDgtLjgtY3gtLXgtJXgtL7gtLDgtY3gtK/gtK7gtL7gtK/gtL8g4LS14LWL4LSf4LWN4LSf4LWNIOC0sOC1h+C0luC0quC1jeC0quC1huC0n+C1geC0pOC1jeC0pOC1geC0lSwg4LS44LWB4LSw4LSV4LWN4LS34LS/4LSk4LSu4LS+4LSvIOC0uOC1jeC0peC0v+C0sOC1gOC0leC0sOC0oyDgtLDgtLjgtYDgtKTgtY0g4LSo4LWH4LSf4LWB4LSVLicsCiAgICAgIHZvdGVyTG9naW46ICfgtLXgtYvgtJ/gtY3gtJ/gtbwg4LSy4LWL4LSX4LS/4LW7JywgbmV3UmVnaXN0cmF0aW9uOiAn4LSq4LWB4LSk4LS/4LSvIOC0teC1i+C0n+C1jeC0n+C1vCDgtLDgtJzgtL/gtLjgtY3gtJ/gtY3gtLDgtYfgtLfgtbsnLAogICAgICBhc3N1cmFuY2VPbmU6ICfgtK/gtYvgtJfgtY3gtK/gtKjgtL7gtK8g4LSS4LSw4LWBIOC0teC1i+C0n+C1jeC0n+C1vOC0leC1jeC0leC1jSDgtJLgtLDgtYEg4LS14LWL4LSf4LWN4LSf4LWNJywKICAgICAgYXNzdXJhbmNlUHJpdmFjeTogJ+C0pOC0v+C0sOC0v+C0muC1jeC0muC0seC0v+C0r+C1vSDgtLXgtL/gtLXgtLDgtJngtY3gtJngtb4g4LS14LWL4LSf4LWN4LSf4LWNIOC0pOC0v+C0sOC0nuC1jeC0nuC1huC0n+C1geC0quC1jeC0quC0v+C1vSDgtKjgtL/gtKjgtY3gtKjgtY0g4LS14LWH4LW84LSk4LS/4LSw4LS/4LSa4LWN4LSa4LS/4LSw4LS/4LSV4LWN4LSV4LWB4LSo4LWN4LSo4LWBJywKICAgICAgYXNzdXJhbmNlSW50ZWdyaXR5OiAn4LSw4LWH4LSWIOC0ruC0vuC0seC1jeC0seC1geC0qOC1jeC0qOC0pOC0v+C1vSDgtKjgtL/gtKjgtY3gtKjgtY0g4LS44LSC4LSw4LSV4LWN4LS34LS/4LSa4LWN4LSa4LS/4LSw4LS/4LSV4LWN4LSV4LWB4LSo4LWN4LSo4LWBJywKICAgICAgaGVyb0FjY2Vzc2liaWxpdHk6ICfgtLjgtY3gtKXgtL/gtLDgtYDgtJXgtLDgtL/gtJrgtY3gtJog4LSs4LS+4LSy4LSx4LWN4LSx4LWL4LSf4LWB4LSV4LWC4LSf4LS/4LSvIOC0uOC1geC0sOC0leC1jeC0t+C0v+C0pCDgtKzgtL7gtLLgtLHgtY3gtLHgtY0g4LSq4LWG4LSf4LWN4LSf4LS/JywKICAgICAgYWNjZXNzaWJpbGl0eU1lc3NhZ2U6ICfgtLbgtKzgtY3gtKYg4LSu4LS+4LW84LSX4LSo4LS/4LW84LSm4LWH4LS24LSCLCDgtLjgtY3gtJXgtY3gtLDgtYDgtbsg4LSx4LWA4LSh4LW8IOC0quC0v+C0qOC1jeC0pOC1geC0oywg4LS14LSy4LS/4LSvIOC0heC0leC1jeC0t+C0sCDgtKjgtL/gtK/gtKjgtY3gtKTgtY3gtLDgtKPgtIIg4LSO4LSo4LWN4LSo4LS/4LS1IOC0h+C0teC0v+C0n+C1hiDgtJrgtYfgtbzgtJXgtY3gtJXgtYHgtIIuJywKICAgICAgaGVscE1lc3NhZ2U6ICdTZWN1cmVWb3RlIOC0iCDgtLXgtL/gtK3gtL7gtJfgtKTgtY3gtKTgtL/gtb0g4LSY4LSf4LWN4LSf4LSC4LSY4LSf4LWN4LSf4LSu4LS+4LSvIOC0teC1i+C0n+C1jeC0n+C0v+C0guC0l+C1jSDgtKjgtL/gtbzgtKbgtYfgtLbgtJngtY3gtJngtLPgtYHgtIIg4LSq4LWN4LSw4LS14LWH4LS24LSo4LSV4LWN4LS34LSu4LSk4LS+IOC0quC0v+C0qOC1jeC0pOC1geC0o+C0r+C1geC0giDgtKjgtb3gtJXgtYHgtIIuJywKICAgICAgZm9vdGVyOiAn4LS14LS/4LSm4LWN4LSv4LS+4LSt4LWN4LSv4LS+4LS4IOC0ruC0vuC0pOC1g+C0lSDigJQg4LSH4LSo4LWN4LSk4LWN4LSv4LW7IOC0pOC0v+C0sOC0nuC1jeC0nuC1huC0n+C1geC0quC1jeC0quC1jSDgtJXgtK7gtY3gtK7gtYDgtLfgtKjgtYHgtK7gtL7gtK/gtL8g4LSs4LSo4LWN4LSn4LSu4LS/4LSy4LWN4LSyLicsCiAgICB9LAogICAgbG9naW46IHsgd2VsY29tZUJhY2s6ICfgtLXgtYDgtKPgtY3gtJ/gtYHgtIIg4LS44LWN4LS14LS+4LSX4LSk4LSCJywgdmVyaWZ5WW91OiAn4LSo4LS/4LSZ4LWN4LSZ4LSz4LWB4LSf4LWGIOC0pOC0v+C0sOC0v+C0muC1jeC0muC0seC0v+C0r+C1vSDgtLjgtY3gtKXgtL/gtLDgtYDgtJXgtLDgtL/gtJXgtY3gtJXgtYHgtJUnLCBpZGVudGlmaWVyOiAn4LSH4LSu4LWG4LSv4LS/4LW9IOC0heC0suC1jeC0suC1huC0meC1jeC0leC0v+C1vSDgtK7gtYrgtKzgtYjgtb0g4LSo4LSu4LWN4LSq4LW8JywgcGFzc3dvcmQ6ICfgtKrgtL7gtLjgtY3igIzgtLXgtYfgtKHgtY0nLCB2b3RlckxvZ2luOiAn4LS14LWL4LSf4LWN4LSf4LW8IOC0suC1i+C0l+C0v+C1uycsIHZlcmlmeUNvbnRpbnVlOiAn4LS44LWN4LSl4LS/4LSw4LWA4LSV4LSw4LS/4LSa4LWN4LSa4LWNIOC0pOC1geC0n+C0sOC1geC0lScsIG90cExhYmVsOiAn4LSG4LSx4LWNIOC0heC0leC1jeC0lSDgtLjgtY3gtKXgtL/gtLDgtYDgtJXgtLDgtKMg4LSV4LWL4LSh4LWNJyB9LAogICAgZGFzaGJvYXJkOiB7IHRpdGxlOiAn4LS14LWL4LSf4LWN4LSf4LW8IOC0oeC0vuC0t+C1jeC0rOC1i+C1vOC0oeC1jScsIGNob29zZUNhbmRpZGF0ZTogJ+C0uOC1jeC0peC0vuC0qOC0vuC1vOC0pOC1jeC0peC0v+C0r+C1hiDgtKTgtL/gtLDgtJ7gtY3gtJ7gtYbgtJ/gtYHgtJXgtY3gtJXgtYHgtJUnLCB2aWV3UmVzdWx0czogJ+C0q+C0suC0meC1jeC0meC1viDgtJXgtL7gtKPgtYHgtJUnLCBmYWNlU2VjdXJpdHk6ICfgtK7gtYHgtJYg4LS44LWB4LSw4LSV4LWN4LS3JyB9LAogICAgYWNjZXNzaWJpbGl0eTogeyB2b2ljZUd1aWRhbmNlOiAn4LS24LSs4LWN4LSmIOC0ruC0vuC1vOC0l+C0qOC0v+C1vOC0puC1h+C0tuC0gicsIGxhcmdlclRleHQ6ICfgtLXgtLLgtL/gtK8g4LSF4LSV4LWN4LS34LSw4LSZ4LWN4LSZ4LW+Jywgc2NyZWVuUmVhZGVyOiAn4LS44LWN4LSV4LWN4LSw4LWA4LW7IOC0seC1gOC0oeC1vCDgtKrgtL/gtKjgtY3gtKTgtYHgtKMnIH0sCiAgfSwKfTsKCmZ1bmN0aW9uIHJlYWROZXN0ZWRWYWx1ZShvYmplY3QsIGRvdHRlZEtleSkgewogIHJldHVybiBkb3R0ZWRLZXkuc3BsaXQoJy4nKS5yZWR1Y2UoCiAgICAodmFsdWUsIGtleSkgPT4gdmFsdWUgJiYgT2JqZWN0LnByb3RvdHlwZS5oYXNPd25Qcm9wZXJ0eS5jYWxsKHZhbHVlLCBrZXkpID8gdmFsdWVba2V5XSA6IHVuZGVmaW5lZCwKICAgIG9iamVjdAogICk7Cn0KCmZ1bmN0aW9uIGFwcGx5UGFyYW1ldGVycyh2YWx1ZSwgcGFyYW1ldGVycykgewogIGlmICh0eXBlb2YgdmFsdWUgIT09ICdzdHJpbmcnIHx8ICFwYXJhbWV0ZXJzKSByZXR1cm4gdmFsdWU7CiAgcmV0dXJuIE9iamVjdC5lbnRyaWVzKHBhcmFtZXRlcnMpLnJlZHVjZSgKICAgICh0ZXh0LCBba2V5LCByZXBsYWNlbWVudF0pID0+IHRleHQucmVwbGFjZUFsbChgeyR7a2V5fX1gLCBTdHJpbmcocmVwbGFjZW1lbnQpKSwKICAgIHZhbHVlCiAgKTsKfQoKY29uc3QgU2VjdXJlVm90ZUkxOG5Db250ZXh0ID0gY3JlYXRlQ29udGV4dChudWxsKTsKCmV4cG9ydCBmdW5jdGlvbiBTZWN1cmVWb3RlSTE4blByb3ZpZGVyKHsgY2hpbGRyZW4gfSkgewogIGNvbnN0IFtsYW5ndWFnZSwgc2V0TGFuZ3VhZ2VTdGF0ZV0gPSB1c2VTdGF0ZSgnZW4nKTsKICBjb25zdCBbcmVhZHksIHNldFJlYWR5XSA9IHVzZVN0YXRlKGZhbHNlKTsKCiAgdXNlRWZmZWN0KCgpID0+IHsKICAgIGxldCBtb3VudGVkID0gdHJ1ZTsKICAgIEFzeW5jU3RvcmFnZS5nZXRJdGVtKFNUT1JBR0VfS0VZKQogICAgICAudGhlbigoc2F2ZWRMYW5ndWFnZSkgPT4gewogICAgICAgIGlmICghbW91bnRlZCkgcmV0dXJuOwogICAgICAgIGlmIChTVVBQT1JURURfTEFOR1VBR0VTLnNvbWUoKGl0ZW0pID0+IGl0ZW0uY29kZSA9PT0gc2F2ZWRMYW5ndWFnZSkpIHsKICAgICAgICAgIHNldExhbmd1YWdlU3RhdGUoc2F2ZWRMYW5ndWFnZSk7CiAgICAgICAgfQogICAgICB9KQogICAgICAuZmluYWxseSgoKSA9PiB7IGlmIChtb3VudGVkKSBzZXRSZWFkeSh0cnVlKTsgfSk7CiAgICByZXR1cm4gKCkgPT4geyBtb3VudGVkID0gZmFsc2U7IH07CiAgfSwgW10pOwoKICBhc3luYyBmdW5jdGlvbiBzZXRMYW5ndWFnZShuZXh0TGFuZ3VhZ2UpIHsKICAgIGlmICghU1VQUE9SVEVEX0xBTkdVQUdFUy5zb21lKChpdGVtKSA9PiBpdGVtLmNvZGUgPT09IG5leHRMYW5ndWFnZSkpIHsKICAgICAgdGhyb3cgbmV3IEVycm9yKCdVbnN1cHBvcnRlZCBTZWN1cmVWb3RlIGxhbmd1YWdlLicpOwogICAgfQogICAgc2V0TGFuZ3VhZ2VTdGF0ZShuZXh0TGFuZ3VhZ2UpOwogICAgYXdhaXQgQXN5bmNTdG9yYWdlLnNldEl0ZW0oU1RPUkFHRV9LRVksIG5leHRMYW5ndWFnZSk7CiAgfQoKICBjb25zdCBsYW5ndWFnZUluZm8gPSBTVVBQT1JURURfTEFOR1VBR0VTLmZpbmQoKGl0ZW0pID0+IGl0ZW0uY29kZSA9PT0gbGFuZ3VhZ2UpCiAgICB8fCBTVVBQT1JURURfTEFOR1VBR0VTWzBdOwoKICBmdW5jdGlvbiB0KGtleSwgcGFyYW1ldGVycyA9IG51bGwpIHsKICAgIGNvbnN0IGxvY2FsaXplZCA9IHJlYWROZXN0ZWRWYWx1ZSh0cmFuc2xhdGlvbnNbbGFuZ3VhZ2VdLCBrZXkpOwogICAgY29uc3QgZmFsbGJhY2sgPSByZWFkTmVzdGVkVmFsdWUodHJhbnNsYXRpb25zLmVuLCBrZXkpOwogICAgcmV0dXJuIGFwcGx5UGFyYW1ldGVycyhsb2NhbGl6ZWQgPz8gZmFsbGJhY2sgPz8ga2V5LCBwYXJhbWV0ZXJzKTsKICB9CgogIGNvbnN0IGNvbnRleHRWYWx1ZSA9IHVzZU1lbW8oKCkgPT4gKHsKICAgIGxhbmd1YWdlLCBsYW5ndWFnZUluZm8sIGxhbmd1YWdlczogU1VQUE9SVEVEX0xBTkdVQUdFUywgcmVhZHksIHNldExhbmd1YWdlLCB0LAogIH0pLCBbbGFuZ3VhZ2UsIGxhbmd1YWdlSW5mbywgcmVhZHldKTsKCiAgcmV0dXJuICgKICAgIDxTZWN1cmVWb3RlSTE4bkNvbnRleHQuUHJvdmlkZXIgdmFsdWU9e2NvbnRleHRWYWx1ZX0+CiAgICAgIHtjaGlsZHJlbn0KICAgIDwvU2VjdXJlVm90ZUkxOG5Db250ZXh0LlByb3ZpZGVyPgogICk7Cn0KCmV4cG9ydCBmdW5jdGlvbiB1c2VTZWN1cmVWb3RlSTE4bigpIHsKICBjb25zdCB2YWx1ZSA9IHVzZUNvbnRleHQoU2VjdXJlVm90ZUkxOG5Db250ZXh0KTsKICBpZiAoIXZhbHVlKSB0aHJvdyBuZXcgRXJyb3IoJ3VzZVNlY3VyZVZvdGVJMThuIG11c3QgYmUgdXNlZCBpbnNpZGUgU2VjdXJlVm90ZUkxOG5Qcm92aWRlci4nKTsKICByZXR1cm4gdmFsdWU7Cn0K'
$selectorBase64 = 'aW1wb3J0IFJlYWN0LCB7IHVzZVN0YXRlIH0gZnJvbSAncmVhY3QnOwppbXBvcnQgewogIE1vZGFsLAogIFByZXNzYWJsZSwKICBTY3JvbGxWaWV3LAogIFN0eWxlU2hlZXQsCiAgVGV4dCwKICBWaWV3LAp9IGZyb20gJ3JlYWN0LW5hdGl2ZSc7CmltcG9ydCB7IElvbmljb25zIH0gZnJvbSAnQGV4cG8vdmVjdG9yLWljb25zJzsKaW1wb3J0IHsgdXNlU2VjdXJlVm90ZUkxOG4gfSBmcm9tICcuL1NlY3VyZVZvdGVJMThuJzsKCmNvbnN0IEMgPSB7CiAgbmF2eTogJyMxMDJBNDMnLCBtdXRlZDogJyM2Mjc0OEEnLCBib3JkZXI6ICcjRDdERUU4JywKICBwcmltYXJ5OiAnIzE3NjlFOCcsIHN1cmZhY2U6ICcjRkZGRkZGJywgb3ZlcmxheTogJ3JnYmEoMTYsIDQyLCA2NywgMC40OCknLAp9OwoKZXhwb3J0IGRlZmF1bHQgZnVuY3Rpb24gU2VjdXJlVm90ZUxhbmd1YWdlU2VsZWN0b3IoKSB7CiAgY29uc3QgW3Zpc2libGUsIHNldFZpc2libGVdID0gdXNlU3RhdGUoZmFsc2UpOwogIGNvbnN0IHsgbGFuZ3VhZ2UsIGxhbmd1YWdlSW5mbywgbGFuZ3VhZ2VzLCBzZXRMYW5ndWFnZSwgdCB9ID0gdXNlU2VjdXJlVm90ZUkxOG4oKTsKCiAgYXN5bmMgZnVuY3Rpb24gY2hvb3NlKGNvZGUpIHsKICAgIGF3YWl0IHNldExhbmd1YWdlKGNvZGUpOwogICAgc2V0VmlzaWJsZShmYWxzZSk7CiAgfQoKICByZXR1cm4gKAogICAgPD4KICAgICAgPFByZXNzYWJsZQogICAgICAgIHN0eWxlPXsoeyBwcmVzc2VkIH0pID0+IFtzdHlsZXMuYnV0dG9uLCBwcmVzc2VkICYmIHN0eWxlcy5wcmVzc2VkXX0KICAgICAgICBvblByZXNzPXsoKSA9PiBzZXRWaXNpYmxlKHRydWUpfQogICAgICAgIGFjY2Vzc2liaWxpdHlSb2xlPSJidXR0b24iCiAgICAgICAgYWNjZXNzaWJpbGl0eUxhYmVsPXt0KCdjb21tb24uc2VsZWN0TGFuZ3VhZ2UnKX0KICAgICAgICBhY2Nlc3NpYmlsaXR5SGludD17bGFuZ3VhZ2VJbmZvLmxhYmVsfQogICAgICA+CiAgICAgICAgPElvbmljb25zIG5hbWU9Imdsb2JlLW91dGxpbmUiIHNpemU9ezE2fSBjb2xvcj17Qy5uYXZ5fSAvPgogICAgICAgIDxUZXh0IHN0eWxlPXtbc3R5bGVzLmJ1dHRvblRleHQsIHsgd3JpdGluZ0RpcmVjdGlvbjogbGFuZ3VhZ2VJbmZvLmRpcmVjdGlvbiB9XX0+CiAgICAgICAgICB7bGFuZ3VhZ2VJbmZvLm5hdGl2ZUxhYmVsfQogICAgICAgIDwvVGV4dD4KICAgICAgICA8SW9uaWNvbnMgbmFtZT0iY2hldnJvbi1kb3duIiBzaXplPXsxNH0gY29sb3I9e0MubXV0ZWR9IC8+CiAgICAgIDwvUHJlc3NhYmxlPgoKICAgICAgPE1vZGFsCiAgICAgICAgdmlzaWJsZT17dmlzaWJsZX0KICAgICAgICB0cmFuc3BhcmVudAogICAgICAgIGFuaW1hdGlvblR5cGU9ImZhZGUiCiAgICAgICAgb25SZXF1ZXN0Q2xvc2U9eygpID0+IHNldFZpc2libGUoZmFsc2UpfQogICAgICA+CiAgICAgICAgPFZpZXcgc3R5bGU9e3N0eWxlcy5vdmVybGF5fT4KICAgICAgICAgIDxQcmVzc2FibGUKICAgICAgICAgICAgc3R5bGU9e1N0eWxlU2hlZXQuYWJzb2x1dGVGaWxsfQogICAgICAgICAgICBvblByZXNzPXsoKSA9PiBzZXRWaXNpYmxlKGZhbHNlKX0KICAgICAgICAgICAgYWNjZXNzaWJpbGl0eVJvbGU9ImJ1dHRvbiIKICAgICAgICAgICAgYWNjZXNzaWJpbGl0eUxhYmVsPXt0KCdjb21tb24uY2xvc2UnKX0KICAgICAgICAgIC8+CiAgICAgICAgICA8VmlldyBzdHlsZT17c3R5bGVzLmNhcmR9PgogICAgICAgICAgICA8VmlldyBzdHlsZT17c3R5bGVzLm1vZGFsSGVhZGVyfT4KICAgICAgICAgICAgICA8VmlldyBzdHlsZT17c3R5bGVzLmhlYWRpbmdXcmFwfT4KICAgICAgICAgICAgICAgIDxJb25pY29ucyBuYW1lPSJsYW5ndWFnZS1vdXRsaW5lIiBzaXplPXsyNH0gY29sb3I9e0MucHJpbWFyeX0gLz4KICAgICAgICAgICAgICAgIDxUZXh0IHN0eWxlPXtbc3R5bGVzLmhlYWRpbmcsIHsgd3JpdGluZ0RpcmVjdGlvbjogbGFuZ3VhZ2VJbmZvLmRpcmVjdGlvbiB9XX0+CiAgICAgICAgICAgICAgICAgIHt0KCdjb21tb24uY2hvb3NlTGFuZ3VhZ2UnKX0KICAgICAgICAgICAgICAgIDwvVGV4dD4KICAgICAgICAgICAgICA8L1ZpZXc+CiAgICAgICAgICAgICAgPFByZXNzYWJsZQogICAgICAgICAgICAgICAgc3R5bGU9eyh7IHByZXNzZWQgfSkgPT4gW3N0eWxlcy5jbG9zZUJ1dHRvbiwgcHJlc3NlZCAmJiBzdHlsZXMucHJlc3NlZF19CiAgICAgICAgICAgICAgICBvblByZXNzPXsoKSA9PiBzZXRWaXNpYmxlKGZhbHNlKX0KICAgICAgICAgICAgICAgIGFjY2Vzc2liaWxpdHlSb2xlPSJidXR0b24iCiAgICAgICAgICAgICAgICBhY2Nlc3NpYmlsaXR5TGFiZWw9e3QoJ2NvbW1vbi5jbG9zZScpfQogICAgICAgICAgICAgID4KICAgICAgICAgICAgICAgIDxJb25pY29ucyBuYW1lPSJjbG9zZSIgc2l6ZT17MjJ9IGNvbG9yPXtDLm5hdnl9IC8+CiAgICAgICAgICAgICAgPC9QcmVzc2FibGU+CiAgICAgICAgICAgIDwvVmlldz4KCiAgICAgICAgICAgIDxTY3JvbGxWaWV3IHN0eWxlPXtzdHlsZXMubGlzdH0gY29udGVudENvbnRhaW5lclN0eWxlPXtzdHlsZXMubGlzdENvbnRlbnR9PgogICAgICAgICAgICAgIHtsYW5ndWFnZXMubWFwKChpdGVtKSA9PiB7CiAgICAgICAgICAgICAgICBjb25zdCBzZWxlY3RlZCA9IGl0ZW0uY29kZSA9PT0gbGFuZ3VhZ2U7CiAgICAgICAgICAgICAgICByZXR1cm4gKAogICAgICAgICAgICAgICAgICA8UHJlc3NhYmxlCiAgICAgICAgICAgICAgICAgICAga2V5PXtpdGVtLmNvZGV9CiAgICAgICAgICAgICAgICAgICAgc3R5bGU9eyh7IHByZXNzZWQgfSkgPT4gWwogICAgICAgICAgICAgICAgICAgICAgc3R5bGVzLm9wdGlvbiwKICAgICAgICAgICAgICAgICAgICAgIHNlbGVjdGVkICYmIHN0eWxlcy5vcHRpb25TZWxlY3RlZCwKICAgICAgICAgICAgICAgICAgICAgIHByZXNzZWQgJiYgc3R5bGVzLm9wdGlvblByZXNzZWQsCiAgICAgICAgICAgICAgICAgICAgXX0KICAgICAgICAgICAgICAgICAgICBvblByZXNzPXsoKSA9PiBjaG9vc2UoaXRlbS5jb2RlKX0KICAgICAgICAgICAgICAgICAgICBhY2Nlc3NpYmlsaXR5Um9sZT0icmFkaW8iCiAgICAgICAgICAgICAgICAgICAgYWNjZXNzaWJpbGl0eVN0YXRlPXt7IHNlbGVjdGVkIH19CiAgICAgICAgICAgICAgICAgICAgYWNjZXNzaWJpbGl0eUxhYmVsPXtgJHtpdGVtLmxhYmVsfSwgJHtpdGVtLm5hdGl2ZUxhYmVsfWB9CiAgICAgICAgICAgICAgICAgID4KICAgICAgICAgICAgICAgICAgICA8VmlldyBzdHlsZT17c3R5bGVzLm9wdGlvblRleHRXcmFwfT4KICAgICAgICAgICAgICAgICAgICAgIDxUZXh0IHN0eWxlPXtbc3R5bGVzLm5hdGl2ZUxhYmVsLCB7IHdyaXRpbmdEaXJlY3Rpb246IGl0ZW0uZGlyZWN0aW9uIH1dfT4KICAgICAgICAgICAgICAgICAgICAgICAge2l0ZW0ubmF0aXZlTGFiZWx9CiAgICAgICAgICAgICAgICAgICAgICA8L1RleHQ+CiAgICAgICAgICAgICAgICAgICAgICA8VGV4dCBzdHlsZT17c3R5bGVzLmVuZ2xpc2hMYWJlbH0+e2l0ZW0ubGFiZWx9PC9UZXh0PgogICAgICAgICAgICAgICAgICAgIDwvVmlldz4KICAgICAgICAgICAgICAgICAgICA8SW9uaWNvbnMKICAgICAgICAgICAgICAgICAgICAgIG5hbWU9e3NlbGVjdGVkID8gJ3JhZGlvLWJ1dHRvbi1vbicgOiAncmFkaW8tYnV0dG9uLW9mZid9CiAgICAgICAgICAgICAgICAgICAgICBzaXplPXsyMn0KICAgICAgICAgICAgICAgICAgICAgIGNvbG9yPXtzZWxlY3RlZCA/IEMucHJpbWFyeSA6IEMubXV0ZWR9CiAgICAgICAgICAgICAgICAgICAgLz4KICAgICAgICAgICAgICAgICAgPC9QcmVzc2FibGU+CiAgICAgICAgICAgICAgICApOwogICAgICAgICAgICAgIH0pfQogICAgICAgICAgICA8L1Njcm9sbFZpZXc+CiAgICAgICAgICA8L1ZpZXc+CiAgICAgICAgPC9WaWV3PgogICAgICA8L01vZGFsPgogICAgPC8+CiAgKTsKfQoKY29uc3Qgc3R5bGVzID0gU3R5bGVTaGVldC5jcmVhdGUoewogIGJ1dHRvbjogewogICAgbWluSGVpZ2h0OiAzOCwgZmxleERpcmVjdGlvbjogJ3JvdycsIGFsaWduSXRlbXM6ICdjZW50ZXInLCBiYWNrZ3JvdW5kQ29sb3I6IEMuc3VyZmFjZSwKICAgIGJvcmRlcldpZHRoOiAxLCBib3JkZXJDb2xvcjogQy5ib3JkZXIsIGJvcmRlclJhZGl1czogMjAsIHBhZGRpbmdIb3Jpem9udGFsOiAxMSwKICB9LAogIHByZXNzZWQ6IHsgb3BhY2l0eTogMC43MiB9LAogIGJ1dHRvblRleHQ6IHsgY29sb3I6IEMubmF2eSwgZm9udFNpemU6IDEyLCBmb250V2VpZ2h0OiAnNjAwJywgbWFyZ2luSG9yaXpvbnRhbDogNiB9LAogIG92ZXJsYXk6IHsgZmxleDogMSwgYmFja2dyb3VuZENvbG9yOiBDLm92ZXJsYXksIGFsaWduSXRlbXM6ICdjZW50ZXInLCBqdXN0aWZ5Q29udGVudDogJ2NlbnRlcicsIHBhZGRpbmc6IDIwIH0sCiAgY2FyZDogeyB3aWR0aDogJzEwMCUnLCBtYXhXaWR0aDogNDMwLCBtYXhIZWlnaHQ6ICc3OCUnLCBiYWNrZ3JvdW5kQ29sb3I6IEMuc3VyZmFjZSwgYm9yZGVyUmFkaXVzOiAyMiwgb3ZlcmZsb3c6ICdoaWRkZW4nIH0sCiAgbW9kYWxIZWFkZXI6IHsgZmxleERpcmVjdGlvbjogJ3JvdycsIGFsaWduSXRlbXM6ICdjZW50ZXInLCBqdXN0aWZ5Q29udGVudDogJ3NwYWNlLWJldHdlZW4nLCBwYWRkaW5nOiAyMCwgYm9yZGVyQm90dG9tV2lkdGg6IDEsIGJvcmRlckJvdHRvbUNvbG9yOiBDLmJvcmRlciB9LAogIGhlYWRpbmdXcmFwOiB7IGZsZXhEaXJlY3Rpb246ICdyb3cnLCBhbGlnbkl0ZW1zOiAnY2VudGVyJywgZmxleDogMSB9LAogIGhlYWRpbmc6IHsgY29sb3I6IEMubmF2eSwgZm9udFNpemU6IDIwLCBmb250V2VpZ2h0OiAnODAwJywgbWFyZ2luTGVmdDogMTAsIG1hcmdpblJpZ2h0OiAxMCB9LAogIGNsb3NlQnV0dG9uOiB7IHdpZHRoOiAzOCwgaGVpZ2h0OiAzOCwgYm9yZGVyUmFkaXVzOiAxOSwgYWxpZ25JdGVtczogJ2NlbnRlcicsIGp1c3RpZnlDb250ZW50OiAnY2VudGVyJywgYmFja2dyb3VuZENvbG9yOiAnI0YzRjZGQScgfSwKICBsaXN0OiB7IGZsZXhHcm93OiAwIH0sCiAgbGlzdENvbnRlbnQ6IHsgcGFkZGluZzogMTQgfSwKICBvcHRpb246IHsgbWluSGVpZ2h0OiA2MiwgZmxleERpcmVjdGlvbjogJ3JvdycsIGFsaWduSXRlbXM6ICdjZW50ZXInLCBqdXN0aWZ5Q29udGVudDogJ3NwYWNlLWJldHdlZW4nLCBib3JkZXJXaWR0aDogMSwgYm9yZGVyQ29sb3I6IEMuYm9yZGVyLCBib3JkZXJSYWRpdXM6IDE0LCBwYWRkaW5nSG9yaXpvbnRhbDogMTYsIHBhZGRpbmdWZXJ0aWNhbDogOSwgbWFyZ2luQm90dG9tOiAxMCB9LAogIG9wdGlvblNlbGVjdGVkOiB7IGJvcmRlckNvbG9yOiBDLnByaW1hcnksIGJhY2tncm91bmRDb2xvcjogJyNFRUY1RkYnIH0sCiAgb3B0aW9uUHJlc3NlZDogeyBvcGFjaXR5OiAwLjc1IH0sCiAgb3B0aW9uVGV4dFdyYXA6IHsgZmxleDogMSwgcGFkZGluZ1JpZ2h0OiAxMiB9LAogIG5hdGl2ZUxhYmVsOiB7IGNvbG9yOiBDLm5hdnksIGZvbnRTaXplOiAxNywgZm9udFdlaWdodDogJzcwMCcgfSwKICBlbmdsaXNoTGFiZWw6IHsgY29sb3I6IEMubXV0ZWQsIGZvbnRTaXplOiAxMiwgbWFyZ2luVG9wOiAyIH0sCn0pOwo='

try {
  [System.IO.File]::WriteAllText($appPath, $app, $utf8NoBom)
  Write-Base64Utf8File $i18nBase64 $i18nPath
  Write-Base64Utf8File $selectorBase64 $selectorPath

  $writtenApp = [System.IO.File]::ReadAllText($appPath, [System.Text.Encoding]::UTF8)
  $writtenI18n = [System.IO.File]::ReadAllText($i18nPath, [System.Text.Encoding]::UTF8)

  $requiredMarkers = @(
    'SecureVoteLanguageSelector',
    "t('landing.title')",
    "t('landing.assuranceIntegrity')",
    "t('landing.footer')"
  )
  foreach ($marker in $requiredMarkers) {
    if (-not $writtenApp.Contains($marker)) {
      throw "Post-install App.js marker missing: $marker"
    }
  }

  foreach ($code in @("code: 'en'", "code: 'kn'", "code: 'ur'", "code: 'hi'", "code: 'ml'")) {
    if (-not $writtenI18n.Contains($code)) {
      throw "Post-install language marker missing: $code"
    }
  }

  $decodedChecks = [PSCustomObject]@{
    EnglishCorrect    = $writtenI18n.Contains('English')
    KannadaCorrect    = $writtenI18n.Contains([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('4LKV4LKo4LON4LKo4LKh')))
    UrduCorrect       = $writtenI18n.Contains([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('2KfYsdiv2Yg=')))
    HindiCorrect      = $writtenI18n.Contains([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('4KS54KS/4KSo4KWN4KSm4KWA')))
    MalayalamCorrect  = $writtenI18n.Contains([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('4LSu4LSy4LSv4LS+4LSz4LSC')))
  }

  if ($decodedChecks.PSObject.Properties.Value -contains $false) {
    throw 'One or more Unicode language checks failed.'
  }

  Write-Host ''
  Write-Host 'Five-language UTF-8 checks:' -ForegroundColor Cyan
  $decodedChecks | Format-List

  Push-Location $ProjectRoot
  try {
    Write-Host 'Running Expo Doctor...' -ForegroundColor Cyan
    & npx.cmd expo-doctor
    if ($LASTEXITCODE -ne 0) {
      throw "Expo Doctor failed with exit code $LASTEXITCODE."
    }

    $exportDir = "dist-phase-f3-1-five-language-check-$timestamp"
    Write-Host ''
    Write-Host 'Compiling SecureVote web frontend...' -ForegroundColor Cyan
    & npx.cmd expo export --platform web --output-dir $exportDir
    if ($LASTEXITCODE -ne 0) {
      throw "Expo web export failed with exit code $LASTEXITCODE."
    }
  }
  finally {
    Pop-Location
  }
}
catch {
  [System.IO.File]::WriteAllText($appPath, $appOriginal, $utf8NoBom)
  [System.IO.File]::WriteAllText($i18nPath, $i18nOriginal, $utf8NoBom)
  if ($selectorExisted) {
    [System.IO.File]::WriteAllText($selectorPath, $selectorOriginal, $utf8NoBom)
  }
  elseif (Test-Path -LiteralPath $selectorPath) {
    Remove-Item -LiteralPath $selectorPath -Force
  }

  Write-Host ''
  Write-Host 'Phase F3.1 failed; project files were restored from memory.' -ForegroundColor Red
  Write-Host "Backup is also available at: $backupRoot" -ForegroundColor Yellow
  throw
}

Write-Host ''
Write-Host 'SecureVote Phase F3.1 installed successfully.' -ForegroundColor Green
Write-Host 'Default and fallback language: English'
Write-Host 'Working Landing languages: English, Kannada, Urdu, Hindi, Malayalam'
Write-Host 'Urdu writing direction: RTL'
Write-Host 'Language persistence: AsyncStorage'
Write-Host 'Voice guidance added in this step: False'
Write-Host 'Backend / OTP / face / voting / blockchain / admin logic changed: False'
Write-Host ''
Write-Host 'Next: visually test all five languages on the Landing page.' -ForegroundColor Cyan
