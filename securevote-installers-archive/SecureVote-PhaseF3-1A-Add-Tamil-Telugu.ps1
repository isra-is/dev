[CmdletBinding()]
param(
  [string]$ProjectRoot = 'C:\dev\voting-app'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Decode-Utf8Base64 {
  param([string]$Base64)
  return [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Base64))
}

function Replace-RegexOnce {
  param(
    [string]$Text,
    [string]$Pattern,
    [System.Text.RegularExpressions.MatchEvaluator]$Evaluator,
    [string]$Label
  )

  $regex = [System.Text.RegularExpressions.Regex]::new(
    $Pattern,
    ([System.Text.RegularExpressions.RegexOptions]::Singleline -bor
      [System.Text.RegularExpressions.RegexOptions]::Multiline)
  )
  $matches = $regex.Matches($Text)
  if ($matches.Count -ne 1) {
    throw "Expected exactly one match for $Label; found $($matches.Count)."
  }
  return $regex.Replace($Text, $Evaluator, 1)
}

$i18nPath = Join-Path $ProjectRoot 'src\i18n\SecureVoteI18n.js'
$selectorPath = Join-Path $ProjectRoot 'src\i18n\SecureVoteLanguageSelector.js'
$appPath = Join-Path $ProjectRoot 'App.js'
$packagePath = Join-Path $ProjectRoot 'package.json'

foreach ($requiredPath in @($i18nPath, $selectorPath, $appPath, $packagePath)) {
  if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
    throw "Required Phase F3.1 file was not found: $requiredPath"
  }
}

$original = [System.IO.File]::ReadAllText($i18nPath, [System.Text.Encoding]::UTF8)
if ($original -notmatch "code: 'ml'" -or $original -notmatch 'SecureVoteI18nProvider') {
  throw 'The verified Phase F3.1 multilingual foundation was not found.'
}
if ($original -match "code: 'ta'" -or $original -match "code: 'te'") {
  throw 'Tamil or Telugu is already present. This installer stopped without changing files.'
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = "C:\dev\securevote-backups\phase-f3-1a-tamil-telugu-$timestamp"
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
Copy-Item -LiteralPath $i18nPath -Destination (Join-Path $backupRoot 'SecureVoteI18n.js')

Write-Host "Backup created at: $backupRoot" -ForegroundColor Cyan
Write-Host 'Adding Tamil and Telugu to SecureVote...' -ForegroundColor Cyan

$languageListFragment = Decode-Utf8Base64 'ICB7IGNvZGU6ICd0YScsIGxhYmVsOiAnVGFtaWwnLCBuYXRpdmVMYWJlbDogJ+CupOCuruCuv+CutOCvjScsIGRpcmVjdGlvbjogJ2x0cicgfSwKICB7IGNvZGU6ICd0ZScsIGxhYmVsOiAnVGVsdWd1JywgbmF0aXZlTGFiZWw6ICfgsKTgsYbgsLLgsYHgsJfgsYEnLCBkaXJlY3Rpb246ICdsdHInIH0sCg=='
$translationFragment = Decode-Utf8Base64 'ICB0YTogewogICAgY29tbW9uOiB7CiAgICAgIGFwcE5hbWU6ICdTZWN1cmVWb3RlJywgY2hvb3NlTGFuZ3VhZ2U6ICfgrq7gr4rgrrTgrr/grq/gr4jgrqTgr40g4K6k4K+H4K6w4K+N4K6o4K+N4K6k4K+G4K6f4K+B4K6V4K+N4K6V4K614K+B4K6u4K+NJywgc2VsZWN0TGFuZ3VhZ2U6ICfgrq7gr4rgrrTgrr/grq/gr4jgrqTgr40g4K6k4K+H4K6w4K+N4K6o4K+N4K6k4K+G4K6f4K+B4K6V4K+N4K6V4K614K+B4K6u4K+NJywKICAgICAgYWNjZXNzaWJpbGl0eTogJ+CuheCuo+CvgeCuleCusuCvjeCupOCuqeCvjeCuruCviCcsIGhlbHBBY2Nlc3NpYmlsaXR5OiAn4K6J4K6k4K614K6/IOCuruCuseCvjeCuseCvgeCuruCvjSDgroXgrqPgr4HgrpXgrrLgr43grqTgrqngr43grq7gr4gnLCBjb250aW51ZTogJ+CupOCviuCun+CusOCuteCvgeCuruCvjScsCiAgICAgIGNhbmNlbDogJ+CusOCupOCvjeCupOCvgSDgrprgr4bgrq/gr43grq/grrXgr4Hgrq7gr40nLCBiYWNrOiAn4K6k4K6/4K6w4K+B4K6u4K+N4K6q4K+BJywgY2xvc2U6ICfgrq7gr4Lgrp/gr4EnLCBzaWduT3V0OiAn4K614K+G4K6z4K6/4K6v4K+H4K6x4K+BJywgbG9hZGluZzogJ+Cuj+CuseCvjeCuseCvgeCuleCuv+CuseCupOCvgS4uLicsCiAgICB9LAogICAgbGFuZGluZzogewogICAgICB0aXRsZTogJ+CuquCuvuCupOCvgeCuleCuvuCuquCvjeCuquCuvuCuqSDgrrXgrr7grpXgr43grpXgrrPgrr/grqrgr43grqrgr4Eg4K6H4K6q4K+N4K6q4K+L4K6k4K+BIOCujuCus+Cuv+CupOCvgScsCiAgICAgIHN1YnRpdGxlOiAn4K6J4K6Z4K+N4K6V4K6z4K+NIOCuheCun+CviOCur+CuvuCus+CupOCvjeCupOCviOCumuCvjSDgrprgrrDgrr/grqrgrr7grrDgr43grqTgr43grqTgr4EsIOCupOCuqeCuv+CuquCvjeCuquCun+CvjeCunyDgrq7gr4HgrrHgr4jgrq/grr/grrLgr40g4K614K6+4K6V4K+N4K6V4K6z4K6/4K6k4K+N4K6k4K+BLCDgrqrgrr7grqTgr4HgrpXgrr7grqrgr43grqrgrr7grqkg4K6a4K6w4K6/4K6q4K6+4K6w4K+N4K6q4K+N4K6q4K+BIOCusOCumuCvgOCupOCviOCuquCvjSDgrqrgr4bgrrHgr4Hgrpngr43grpXgrrPgr40uJywKICAgICAgdm90ZXJMb2dpbjogJ+CuteCuvuCuleCvjeCuleCuvuCus+CusOCvjSDgrongrrPgr43grqjgr4HgrrTgr4jgrrXgr4EnLCBuZXdSZWdpc3RyYXRpb246ICfgrqrgr4HgrqTgrr/grq8g4K614K6+4K6V4K+N4K6V4K6+4K6z4K6w4K+NIOCuquCupOCuv+CuteCvgScsCiAgICAgIGFzc3VyYW5jZU9uZTogJ+CupOCuleCvgeCupOCuv+Cur+CuvuCuqSDgrpLgrrDgr4Eg4K614K6+4K6V4K+N4K6V4K6+4K6z4K6w4K+NLCDgrpLgrrDgr4Eg4K614K6+4K6V4K+N4K6V4K+BJywKICAgICAgYXNzdXJhbmNlUHJpdmFjeTogJ+CuheCun+CviOCur+CuvuCus+CuruCvjSDgrrXgrr7grpXgr43grpXgr4HgrqTgr40g4K6k4K+H4K6w4K+N4K614K6/4K6y4K6/4K6w4K+B4K6o4K+N4K6k4K+BIOCupOCuqeCuv+Cur+CuvuCulSDgrrXgr4jgrpXgr43grpXgrqrgr43grqrgrp/gr4HgrpXgrr/grrHgrqTgr4EnLAogICAgICBhc3N1cmFuY2VJbnRlZ3JpdHk6ICfgrqrgrqTgrr/grrXgr4Eg4K6u4K6+4K6x4K+N4K6x4K6k4K+N4K6k4K6/4K6y4K6/4K6w4K+B4K6o4K+N4K6k4K+BIOCuquCuvuCupOCvgeCuleCuvuCuleCvjeCuleCuquCvjeCuquCun+CvgeCuleCuv+CuseCupOCvgScsCiAgICAgIGhlcm9BY2Nlc3NpYmlsaXR5OiAn4K6a4K6w4K6/4K6q4K6+4K6w4K+N4K6V4K+N4K6V4K6q4K+N4K6q4K6f4K+N4K6fIOCuteCuvuCuleCvjeCuleCvgeCumuCvjeCumuCvgOCun+CvjeCun+CvgeCun+CuqeCvjSDgrqrgrr7grqTgr4HgrpXgrr7grqrgr43grqrgrr7grqkg4K614K6+4K6V4K+N4K6V4K+B4K6q4K+N4K6q4K+G4K6f4K+N4K6f4K6/JywKICAgICAgYWNjZXNzaWJpbGl0eU1lc3NhZ2U6ICfgrpXgr4HgrrDgrrLgr40g4K614K604K6/4K6V4K6+4K6f4K+N4K6f4K+B4K6k4K6y4K+NLCDgrqTgrr/grrDgr4gg4K614K6+4K6a4K6/4K6q4K+N4K6q4K6+4K6p4K+NIOCuhuCupOCusOCuteCvgSDgrq7grrHgr43grrHgr4Hgrq7gr40g4K6q4K+G4K6w4K6/4K6vIOCujuCutOCvgeCupOCvjeCupOCvgeCuleCvjSDgrpXgrp/gr43grp/gr4Hgrqrgr43grqrgrr7grp/gr4HgrpXgrrPgr40g4K6H4K6Z4K+N4K6V4K+HIOCumuCvh+CusOCvjeCuleCvjeCuleCuquCvjeCuquCun+CvgeCuruCvjS4nLAogICAgICBoZWxwTWVzc2FnZTogJ1NlY3VyZVZvdGUg4K6H4K6o4K+N4K6k4K6q4K+NIOCuquCuleCvgeCupOCuv+Cur+Cuv+CusuCvjSDgrqrgrp/grr/grqrgr43grqrgrp/grr/grq/grr7grqkg4K614K6+4K6V4K+N4K6V4K6z4K6/4K6q4K+N4K6q4K+BIOCuteCutOCuv+CuruCvgeCuseCviOCuleCus+CviOCur+CvgeCuruCvjSDgroXgrqPgr4HgrpXgrrLgr40g4K6G4K6k4K6w4K614K+I4K6v4K+B4K6u4K+NIOCuteCutOCumeCvjeCuleCvgeCuruCvjS4nLAogICAgICBmb290ZXI6ICfgrpXgrrLgr43grrXgrr8g4K6u4K6+4K6k4K6/4K6w4K6/IOKAlCDgrofgrqjgr43grqTgrr/grq/grqTgr40g4K6k4K+H4K6w4K+N4K6k4K6y4K+NIOCuhuCuo+CviOCur+CupOCvjeCupOCvgeCun+CuqeCvjSDgrqTgr4rgrp/grrDgr43grqrgr4Hgrp/gr4jgrq/grqTgr4Eg4K6F4K6y4K+N4K6yLicsCiAgICB9LAogICAgbG9naW46IHsgd2VsY29tZUJhY2s6ICfgrq7gr4DgrqPgr43grp/gr4Hgrq7gr40g4K614K6w4K614K+H4K6x4K+N4K6V4K6/4K6x4K+L4K6u4K+NJywgdmVyaWZ5WW91OiAn4K6J4K6Z4K+N4K6V4K6z4K+NIOCuheCun+CviOCur+CuvuCus+CupOCvjeCupOCviOCumuCvjSDgrprgrrDgrr/grqrgrr7grrDgr43grpXgr43grpXgrrXgr4Hgrq7gr40nLCBpZGVudGlmaWVyOiAn4K6u4K6/4K6p4K+N4K6p4K6e4K+N4K6a4K6y4K+NIOCuheCusuCvjeCusuCupOCvgSDgrpXgr4jgrqrgr43grqrgr4fgrprgrr8g4K6O4K6j4K+NJywgcGFzc3dvcmQ6ICfgrpXgrp/grrXgr4Hgrprgr43grprgr4rgrrLgr40nLCB2b3RlckxvZ2luOiAn4K614K6+4K6V4K+N4K6V4K6+4K6z4K6w4K+NIOCuieCus+CvjeCuqOCvgeCutOCviOCuteCvgScsIHZlcmlmeUNvbnRpbnVlOiAn4K6a4K6w4K6/4K6q4K6+4K6w4K+N4K6k4K+N4K6k4K+BIOCupOCviuCun+CusOCuteCvgeCuruCvjScsIG90cExhYmVsOiAn4K6G4K6x4K+BIOCuh+CusuCuleCvjeCulSDgrprgrrDgrr/grqrgrr7grrDgr43grqrgr43grqrgr4HgrpXgr40g4K6V4K+B4K6x4K6/4K6v4K+A4K6f4K+BJyB9LAogICAgZGFzaGJvYXJkOiB7IHRpdGxlOiAn4K614K6+4K6V4K+N4K6V4K6+4K6z4K6w4K+NIOCuruCvgeCuleCuquCvjeCuquCvgeCuquCvjSDgrqrgrrLgrpXgr4gnLCBjaG9vc2VDYW5kaWRhdGU6ICfgrrXgr4fgrp/gr43grqrgrr7grrPgrrDgr4jgrqTgr40g4K6k4K+H4K6w4K+N4K6o4K+N4K6k4K+G4K6f4K+B4K6V4K+N4K6V4K614K+B4K6u4K+NJywgdmlld1Jlc3VsdHM6ICfgrq7gr4Hgrp/grr/grrXgr4HgrpXgrrPgr4jgrqrgr40g4K6q4K6+4K6w4K+N4K6V4K+N4K6V4K614K+B4K6u4K+NJywgZmFjZVNlY3VyaXR5OiAn4K6u4K+B4K6V4K6q4K+NIOCuquCuvuCupOCvgeCuleCuvuCuquCvjeCuquCvgScgfSwKICAgIGFjY2Vzc2liaWxpdHk6IHsgdm9pY2VHdWlkYW5jZTogJ+CuleCvgeCusOCusuCvjSDgrrXgrrTgrr/grpXgrr7grp/gr43grp/gr4HgrqTgrrLgr40nLCBsYXJnZXJUZXh0OiAn4K6q4K+G4K6w4K6/4K6vIOCujuCutOCvgeCupOCvjeCupOCvgScsIHNjcmVlblJlYWRlcjogJ+CupOCuv+CusOCviCDgrrXgrr7grprgrr/grqrgr43grqrgrr7grqngr40g4K6G4K6k4K6w4K614K+BJyB9LAogIH0sCiAgdGU6IHsKICAgIGNvbW1vbjogewogICAgICBhcHBOYW1lOiAnU2VjdXJlVm90ZScsIGNob29zZUxhbmd1YWdlOiAn4LCt4LC+4LC34LCo4LGBIOCwjuCwguCwmuCxgeCwleCxi+CwguCwoeCwvycsIHNlbGVjdExhbmd1YWdlOiAn4LCt4LC+4LC34LCo4LGBIOCwjuCwguCwmuCxgeCwleCxi+CwguCwoeCwvycsCiAgICAgIGFjY2Vzc2liaWxpdHk6ICfgsKrgsY3gsLDgsL7gsKrgsY3gsK/gsKQnLCBoZWxwQWNjZXNzaWJpbGl0eTogJ+CwuOCwueCwvuCwr+CwgiDgsK7gsLDgsL/gsK/gsYEg4LCq4LGN4LCw4LC+4LCq4LGN4LCv4LCkJywgY29udGludWU6ICfgsJXgsYrgsKjgsLjgsL7gsJfgsL/gsILgsJrgsILgsKHgsL8nLAogICAgICBjYW5jZWw6ICfgsLDgsKbgsY3gsKbgsYEg4LCa4LGH4LCv4LCC4LCh4LC/JywgYmFjazogJ+CwteCxhuCwqOCxgeCwleCwleCxgScsIGNsb3NlOiAn4LCu4LGC4LC44LC/4LC14LGH4LCv4LCC4LCh4LC/Jywgc2lnbk91dDogJ+CwuOCxiOCwqOCxjSDgsIXgsLXgsYHgsJ/gsY0nLCBsb2FkaW5nOiAn4LCy4LGL4LCh4LGNIOCwheCwteCxgeCwpOCxi+CwguCwpuCwvy4uLicsCiAgICB9LAogICAgbGFuZGluZzogewogICAgICB0aXRsZTogJ+CwuOCxgeCwsOCwleCxjeCwt+Cwv+CwpCDgsJPgsJ/gsL/gsILgsJfgsY0g4LCH4LCq4LGN4LCq4LGB4LCh4LGBIOCwuOCxgeCwsuCwreCwgicsCiAgICAgIHN1YnRpdGxlOiAn4LCu4LGAIOCwl+CxgeCwsOCxjeCwpOCwv+CwguCwquCxgeCwqOCxgSDgsKfgsYPgsLXgsYDgsJXgsLDgsL/gsILgsJrgsILgsKHgsL8sIOCwl+Cxi+CwquCxjeCwr+CwguCwl+CwviDgsJPgsJ/gsYEg4LC14LGH4LCv4LCC4LCh4LC/IOCwruCwsOCwv+Cwr+CxgSDgsLjgsYHgsLDgsJXgsY3gsLfgsL/gsKQg4LCn4LGD4LC14LGA4LCV4LCw4LCjIOCwsOCwuOCxgOCwpuCxgeCwqOCxgSDgsKrgsYrgsILgsKbgsILgsKHgsL8uJywKICAgICAgdm90ZXJMb2dpbjogJ+Cwk+Cwn+CwsOCxgSDgsLLgsL7gsJfgsL/gsKjgsY0nLCBuZXdSZWdpc3RyYXRpb246ICfgsJXgsYrgsKTgsY3gsKQg4LCT4LCf4LCw4LGBIOCwqOCwruCxi+CwpuCxgScsCiAgICAgIGFzc3VyYW5jZU9uZTogJ+CwheCwsOCxjeCwueCwpCDgsJfgsLIg4LCS4LCVIOCwk+Cwn+CwsOCxgeCwleCxgSDgsJLgsJUg4LCT4LCf4LGBJywKICAgICAgYXNzdXJhbmNlUHJpdmFjeTogJ+Cwl+CxgeCwsOCxjeCwpOCwv+CwguCwquCxgSDgsLjgsK7gsL7gsJrgsL7gsLDgsL7gsKjgsY3gsKjgsL8g4LCT4LCf4LGBIOCwjuCwguCwquCwv+CwlSDgsKjgsYHgsILgsKHgsL8g4LC14LGH4LCw4LGB4LCX4LC+IOCwieCwguCwmuCxgeCwpOCwvuCwruCxgScsCiAgICAgIGFzc3VyYW5jZUludGVncml0eTogJ+CwsOCwv+CwleCwvuCwsOCxjeCwoeCxgSDgsK7gsL7gsLDgsY3gsKrgsYHgsLIg4LCo4LGB4LCC4LCa4LC/IOCwsOCwleCxjeCwt+CwoycsCiAgICAgIGhlcm9BY2Nlc3NpYmlsaXR5OiAn4LCn4LGD4LC14LGA4LCV4LCw4LC/4LCC4LCa4LC/4LCoIOCwrOCxjeCwr+CwvuCwsuCxhuCwn+CxjeKAjOCwpOCxiyDgsLjgsYHgsLDgsJXgsY3gsLfgsL/gsKQg4LCs4LGN4LCv4LC+4LCy4LGG4LCf4LGNIOCwquCxhuCwn+CxjeCwn+CxhicsCiAgICAgIGFjY2Vzc2liaWxpdHlNZXNzYWdlOiAn4LC14LC+4LCv4LC/4LC44LGNIOCwruCwvuCwsOCxjeCwl+CwpuCwsOCxjeCwtuCwqOCwgiwg4LC44LGN4LCV4LGN4LCw4LGA4LCo4LGNIOCwsOCxgOCwoeCwsOCxjSDgsK7gsKbgsY3gsKbgsKTgsYEg4LCu4LCw4LC/4LCv4LGBIOCwquCxhuCwpuCxjeCwpiDgsIXgsJXgsY3gsLfgsLDgsL7gsLIg4LCo4LC/4LCv4LCC4LCk4LGN4LCw4LCj4LCy4LGBIOCwh+CwleCxjeCwleCwoSDgsJzgsYvgsKHgsL/gsILgsJrgsKzgsKHgsKTgsL7gsK/gsL8uJywKICAgICAgaGVscE1lc3NhZ2U6ICdTZWN1cmVWb3RlIOCwiCDgsLXgsL/gsK3gsL7gsJfgsILgsLLgsYsg4LCm4LC24LCy4LC14LC+4LCw4LGAIOCwk+Cwn+Cwv+CwguCwl+CxjSDgsLjgsYLgsJrgsKjgsLLgsYEg4LCu4LCw4LC/4LCv4LGBIOCwquCxjeCwsOCwvuCwquCxjeCwr+CwpCDgsK7gsKbgsY3gsKbgsKTgsYHgsKjgsYEg4LCF4LCC4LCm4LC/4LC44LGN4LCk4LGB4LCC4LCm4LC/LicsCiAgICAgIGZvb3RlcjogJ+CwteCwv+CwpuCxjeCwr+CwviDgsKjgsK7gsYLgsKjgsL4g4oCUIOCwreCwvuCwsOCwpCDgsI7gsKjgsY3gsKjgsL/gsJXgsLIg4LC44LCC4LCY4LCC4LCk4LGLIOCwheCwqOCxgeCwrOCwguCwp+CwgiDgsLLgsYfgsKbgsYEuJywKICAgIH0sCiAgICBsb2dpbjogeyB3ZWxjb21lQmFjazogJ+CwpOCwv+CwsOCwv+Cwl+CwvyDgsLjgsY3gsLXgsL7gsJfgsKTgsIInLCB2ZXJpZnlZb3U6ICfgsK7gsYAg4LCX4LGB4LCw4LGN4LCk4LC/4LCC4LCq4LGB4LCo4LGBIOCwp+Cxg+CwteCxgOCwleCwsOCwv+CwguCwmuCwguCwoeCwvycsIGlkZW50aWZpZXI6ICfgsIfgsK7gsYbgsK/gsL/gsLLgsY0g4LCy4LGH4LCm4LC+IOCwruCxiuCwrOCxiOCwsuCxjSDgsKjgsILgsKzgsLDgsY0nLCBwYXNzd29yZDogJ+CwquCwvuCwuOCxjeKAjOCwteCwsOCxjeCwoeCxjScsIHZvdGVyTG9naW46ICfgsJPgsJ/gsLDgsYEg4LCy4LC+4LCX4LC/4LCo4LGNJywgdmVyaWZ5Q29udGludWU6ICfgsKfgsYPgsLXgsYDgsJXgsLDgsL/gsILgsJrgsL8g4LCV4LGK4LCo4LC44LC+4LCX4LC/4LCC4LCa4LCC4LCh4LC/Jywgb3RwTGFiZWw6ICfgsIbgsLDgsYEg4LCF4LCC4LCV4LGG4LCyIOCwp+Cxg+CwteCxgOCwleCwsOCwoyDgsJXgsYvgsKHgsY0nIH0sCiAgICBkYXNoYm9hcmQ6IHsgdGl0bGU6ICfgsJPgsJ/gsLDgsYEg4LCh4LGN4LCv4LC+4LC34LGN4oCM4LCs4LGL4LCw4LGN4LCh4LGNJywgY2hvb3NlQ2FuZGlkYXRlOiAn4LCF4LCt4LGN4LCv4LCw4LGN4LCl4LC/4LCo4LC/IOCwjuCwguCwmuCxgeCwleCxi+CwguCwoeCwvycsIHZpZXdSZXN1bHRzOiAn4LCr4LCy4LC/4LCk4LC+4LCy4LCo4LGBIOCwmuCxguCwoeCwguCwoeCwvycsIGZhY2VTZWN1cml0eTogJ+CwruCxgeCwliDgsK3gsKbgsY3gsLDgsKQnIH0sCiAgICBhY2Nlc3NpYmlsaXR5OiB7IHZvaWNlR3VpZGFuY2U6ICfgsLXgsL7gsK/gsL/gsLjgsY0g4LCu4LC+4LCw4LGN4LCX4LCm4LCw4LGN4LC24LCo4LCCJywgbGFyZ2VyVGV4dDogJ+CwquCxhuCwpuCxjeCwpiDgsIXgsJXgsY3gsLfgsLDgsL7gsLLgsYEnLCBzY3JlZW5SZWFkZXI6ICfgsLjgsY3gsJXgsY3gsLDgsYDgsKjgsY0g4LCw4LGA4LCh4LCw4LGNIOCwruCwpuCxjeCwpuCwpOCxgScgfSwKICB9LAo='
$working = $original.Replace("`r`n", "`n")

$working = Replace-RegexOnce `
  $working `
  "(?m)^  \{ code: 'ml', label: 'Malayalam'[^\r\n]*$" `
  ([System.Text.RegularExpressions.MatchEvaluator]{
    param($match)
    return $match.Value + "`n" + $languageListFragment.TrimEnd([char[]]"`r`n")
  }) `
  'supported-language list'

$working = Replace-RegexOnce `
  $working `
  '(?m)^};\n\nfunction readNestedValue' `
  ([System.Text.RegularExpressions.MatchEvaluator]{
    param($match)
    return $translationFragment.TrimEnd([char[]]"`r`n") + "`n};`n`nfunction readNestedValue"
  }) `
  'translation-object ending'

$utf8NoBom = [System.Text.UTF8Encoding]::new($false)

try {
  [System.IO.File]::WriteAllText($i18nPath, $working, $utf8NoBom)
  $written = [System.IO.File]::ReadAllText($i18nPath, [System.Text.Encoding]::UTF8)

  foreach ($code in @("code: 'en'", "code: 'kn'", "code: 'ur'", "code: 'hi'", "code: 'ml'", "code: 'ta'", "code: 'te'")) {
    if (-not $written.Contains($code)) {
      throw "Language marker missing after installation: $code"
    }
  }

  $checks = [PSCustomObject]@{
    EnglishCorrect    = $written.Contains('English')
    KannadaCorrect    = $written.Contains((Decode-Utf8Base64 '4LKV4LKo4LON4LKo4LKh'))
    UrduCorrect       = $written.Contains((Decode-Utf8Base64 '2KfYsdiv2Yg='))
    HindiCorrect      = $written.Contains((Decode-Utf8Base64 '4KS54KS/4KSo4KWN4KSm4KWA'))
    MalayalamCorrect  = $written.Contains((Decode-Utf8Base64 '4LSu4LSy4LSv4LS+4LSz4LSC'))
    TamilCorrect      = $written.Contains((Decode-Utf8Base64 '4K6k4K6u4K6/4K604K+N'))
    TeluguCorrect     = $written.Contains((Decode-Utf8Base64 '4LCk4LGG4LCy4LGB4LCX4LGB'))
  }

  if ($checks.PSObject.Properties.Value -contains $false) {
    throw 'One or more seven-language UTF-8 checks failed.'
  }

  Write-Host ''
  Write-Host 'Seven-language UTF-8 checks:' -ForegroundColor Cyan
  $checks | Format-List

  Push-Location $ProjectRoot
  try {
    Write-Host 'Running Expo Doctor...' -ForegroundColor Cyan
    & npx.cmd expo-doctor
    if ($LASTEXITCODE -ne 0) {
      throw "Expo Doctor failed with exit code $LASTEXITCODE."
    }

    $exportDir = "dist-phase-f3-1a-seven-language-check-$timestamp"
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
  [System.IO.File]::WriteAllText($i18nPath, $original, $utf8NoBom)
  Write-Host ''
  Write-Host 'Tamil/Telugu installation failed; SecureVoteI18n.js was restored.' -ForegroundColor Red
  Write-Host "Backup is also available at: $backupRoot" -ForegroundColor Yellow
  throw
}

Write-Host ''
Write-Host 'SecureVote Phase F3.1A installed successfully.' -ForegroundColor Green
Write-Host 'Default and fallback language: English'
Write-Host 'Working Landing languages: English, Kannada, Urdu, Hindi, Malayalam, Tamil, Telugu'
Write-Host 'Language persistence: AsyncStorage'
Write-Host 'Voice guidance added in this step: False'
Write-Host 'App.js / backend / OTP / face / voting / blockchain / admin logic changed: False'
Write-Host ''
Write-Host 'Next: visually test all seven languages on the Landing page.' -ForegroundColor Cyan
