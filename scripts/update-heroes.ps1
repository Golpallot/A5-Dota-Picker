# Aktualisiert die Meta-Snapshots aus der OpenDota-API – ausschließlich Spiele ab dem aktuellen Patch.
#
#   data/heroes.js  Heldenliste + Pub-Winrate Divine+ (Fallback, wenn die API mal nicht antwortet)
#   data/pro.js     Profi-Turniere Tier 1/2: Picks, Siege, Bans
#
# Ausführen (PowerShell 7 empfohlen):
#   pwsh -NoProfile -File scripts/update-heroes.ps1
# Der Patch selbst steht in data/config.js unter window.PATCH – bei einem neuen Patch dort ändern.
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object Text.UTF8Encoding $false
$heute = Get-Date -Format yyyy-MM-dd

# --- Patch aus der Konfiguration lesen ---
$cfg = [IO.File]::ReadAllText("$root\data\config.js", [Text.Encoding]::UTF8)
$m = [regex]::Match($cfg, 'window\.PATCH\s*=\s*\{\s*name:\s*"([^"]+)",\s*start:\s*(\d+)')
if (-not $m.Success) { throw "window.PATCH nicht in data/config.js gefunden" }
$patchName = $m.Groups[1].Value
$patchStart = $m.Groups[2].Value
Write-Host "Patch $patchName ab $(([datetimeoffset]::FromUnixTimeSeconds([int64]$patchStart)).ToString('dd.MM.yyyy'))"

# --- Abfragen aus data/pro-query.js holen ---
$q = [IO.File]::ReadAllText("$root\data\pro-query.js", [Text.Encoding]::UTF8)
function Abfrage($name) {
  $t = [regex]::Match($q, "$name\s*=\s*``([^``]*)``").Groups[1].Value
  return $t.Replace("{PATCH}", $patchStart)
}
$api = "https://api.opendota.com/api/explorer?sql="
function Explorer($sql) {
  $r = Invoke-RestMethod ($api + [uri]::EscapeDataString($sql))
  if ($r.err) { throw "OpenDota: $($r.err)" }
  return $r.rows
}

# --- Heldenliste (Stammdaten, patchunabhängig) ---
$stamm = Invoke-RestMethod "https://api.opendota.com/api/heroStats"

# --- Pub-Winrates Divine+ seit Patchbeginn ---
Write-Host "Hole Pub-Winrates (Divine+) …"
$pub = @{}
$spiele = 0
foreach ($r in (Explorer (Abfrage "window.PUB_QUERY"))) {
  $n = [int]$r.spiele
  if ($n -le 0) { continue }
  $spiele += $n
  $pub["$($r.hero_id)"] = [math]::Round(100.0 * [int]$r.siege / $n, 1)
}
$partien = [math]::Round($spiele / 10)

$liste = $stamm | Sort-Object localized_name | ForEach-Object {
  $wr = @{}
  if ($pub.ContainsKey("$($_.id)")) { $wr["7"] = $pub["$($_.id)"] }
  [ordered]@{
    id = $_.id; name = $_.localized_name; short = $_.name -replace 'npc_dota_hero_', ''
    attr = $_.primary_attr; attack = $_.attack_type; roles = $_.roles; wr = $wr
  }
}
$json = $liste | ConvertTo-Json -Depth 5 -Compress
$kopf = "// Heldenliste + Pub-Winrate Divine+ aus Patch $patchName (Stand $heute, $partien Partien).`r`n" +
        "// wr = { 7: Winrate in % }. Nur ein Notnagel – im Browser werden die Zahlen live nachgeladen.`r`n" +
        "// Erzeugt von scripts/update-heroes.ps1`r`n"
[IO.File]::WriteAllText("$root\data\heroes.js", $kopf + "window.DOTA_HEROES = $json;`r`n", $utf8)
[IO.File]::WriteAllText("$root\data\pub.js", "// Umfang des Pub-Snapshots.`r`nwindow.DOTA_PUB = { spiele: $partien, date: `"$heute`", patch: `"$patchName`" };`r`n", $utf8)
Write-Host "  $($liste.Count) Helden, $partien Partien ausgewertet"

# --- Profi-Turniere seit Patchbeginn ---
Write-Host "Hole Profi-Turniere …"
$games = @{ "1" = 0; "2" = 0 }
foreach ($g in (Explorer (Abfrage "window.PRO_GAMES_QUERY"))) {
  $games[$(if ($g.tier -eq 'premium') { "1" } else { "2" })] = [int]$g.n
}
$heroes = [ordered]@{}
foreach ($r in (Explorer (Abfrage "window.PRO_QUERY"))) {
  $heroes["$($r.hero_id)"] = @([int]$r.p1, [int]$r.w1, [int]$r.b1, [int]$r.p2, [int]$r.w2, [int]$r.b2)
}
$pro = [ordered]@{ date = $heute; patch = $patchName; games = $games; heroes = $heroes }
$kopf = "// Profi-Turniere (OpenDota-Ligen) aus Patch $patchName, Stand $heute.`r`n" +
        "// heroes: id -> [Picks T1, Siege T1, Bans T1, Picks T2, Siege T2, Bans T2]. Wird im Browser live aktualisiert.`r`n" +
        "// Erzeugt von scripts/update-heroes.ps1`r`n"
[IO.File]::WriteAllText("$root\data\pro.js", $kopf + "window.DOTA_PRO = $($pro | ConvertTo-Json -Depth 5 -Compress);`r`n", $utf8)
Write-Host "  $($games['1']) Tier-1- und $($games['2']) Tier-2-Spiele"
