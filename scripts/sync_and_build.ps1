param(
    [switch]$Force,
    [switch]$SkipPull,
    [string]$ExtraEffectsDir = "$env:USERPROFILE\Documents\Resolume Arena\Extra Effects"
)

$ErrorActionPreference = "Stop"

$WorkspaceRoot = Split-Path $PSScriptRoot -Parent
$RepoDir       = Join-Path $WorkspaceRoot "resolume-vj-shaders"
$ShadersDir    = Join-Path $RepoDir "shaders\inbox"
$BuilderRoot   = Join-Path $WorkspaceRoot "ffgl-builder"
$DistDllDir    = Join-Path $WorkspaceRoot "dist\dll"
$StateDir      = Join-Path $WorkspaceRoot "state"
$StateFile     = Join-Path $StateDir "built_shaders.json"
$LogDir        = Join-Path $WorkspaceRoot "logs"
$LogFile       = Join-Path $LogDir "sync_and_build.log"

New-Item -ItemType Directory -Force -Path $DistDllDir | Out-Null
New-Item -ItemType Directory -Force -Path $StateDir | Out-Null
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
New-Item -ItemType Directory -Force -Path $ExtraEffectsDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $BuilderRoot "plugins") | Out-Null

function Write-Log([string]$Message) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

function Format-FloatLiteral([double]$Val) {
    $s = $Val.ToString("0.0####", [System.Globalization.CultureInfo]::InvariantCulture)
    if ($s -notmatch '\.') { $s += ".0" }
    return "${s}f"
}

# 1. Pull latest shaders from manabirds/resolume-vj-shaders
if (-not $SkipPull) {
    if (-not (Test-Path (Join-Path $RepoDir ".git"))) {
        throw "Shader repository not found at: $RepoDir"
    }
    Write-Log "Pulling latest shaders from resolume-vj-shaders..."
    Push-Location $RepoDir
    try {
        git pull --rebase --autostash
        if ($LASTEXITCODE -ne 0) {
            Write-Log "ERROR: git pull --rebase failed with exit code $LASTEXITCODE"
            throw "git pull failed."
        }
    } finally {
        Pop-Location
    }
}

# 2. Locate CMake & C++ Compiler (prefer MSVC x64, fallback to WinLibs MinGW-w64)
$cmakeCmd = Get-Command cmake -ErrorAction SilentlyContinue
if ($cmakeCmd) {
    $cmakeExe = $cmakeCmd.Source
} elseif (Test-Path "C:\Program Files\CMake\bin\cmake.exe") {
    $cmakeExe = "C:\Program Files\CMake\bin\cmake.exe"
} else {
    throw "CMake not found. Please install CMake."
}

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasVS = $false
if (Test-Path $vswhere) {
    $vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($vsPath) { $hasVS = $true }
}

$mingwBin = $null
$buildToolArgs = @()
if (-not $hasVS) {
    $gppCmd = Get-Command g++ -ErrorAction SilentlyContinue
    if ($gppCmd) {
        $mingwBin = Split-Path $gppCmd.Source -Parent
    } else {
        $winlibsGpp = Get-ChildItem -Path "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter "g++.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($winlibsGpp) { $mingwBin = $winlibsGpp.DirectoryName }
    }
    if (-not $mingwBin) {
        throw "No C++ compiler found (neither Visual Studio Build Tools nor MinGW-w64)."
    }
    $env:PATH = "$mingwBin;$env:PATH"
    $ninjaExe = Join-Path $mingwBin "ninja.exe"
    $makeExe  = Join-Path $mingwBin "mingw32-make.exe"
    if (Test-Path $ninjaExe) {
        $buildToolArgs = @("-G", "Ninja", "-DCMAKE_BUILD_TYPE=Release", "-DCMAKE_C_COMPILER=$mingwBin\gcc.exe", "-DCMAKE_CXX_COMPILER=$mingwBin\g++.exe", "-DCMAKE_MAKE_PROGRAM=$ninjaExe")
    } elseif (Test-Path $makeExe) {
        $buildToolArgs = @("-G", "MinGW Makefiles", "-DCMAKE_BUILD_TYPE=Release", "-DCMAKE_C_COMPILER=$mingwBin\gcc.exe", "-DCMAKE_CXX_COMPILER=$mingwBin\g++.exe", "-DCMAKE_MAKE_PROGRAM=$makeExe")
    } else {
        throw "Neither ninja.exe nor mingw32-make.exe found in $mingwBin"
    }
}

# 3. Load state/built_shaders.json
$builtState = @{}
if (Test-Path $StateFile) {
    $rawState = Get-Content -Path $StateFile -Raw -Encoding UTF8
    if ($rawState.Trim().Length -gt 0) {
        $parsedState = $rawState | ConvertFrom-Json
        foreach ($prop in $parsedState.PSObject.Properties) {
            $builtState[$prop.Name] = $prop.Value
        }
    }
}

# 4. Scan .fs files in shaders/inbox
if (-not (Test-Path $ShadersDir)) {
    Write-Log "Inbox directory not found: $ShadersDir"
    exit 0
}

$fsFiles = Get-ChildItem -Path $ShadersDir -Filter "*.fs" -File | Sort-Object Name
if ($fsFiles.Count -eq 0) {
    Write-Log "No .fs files found in $ShadersDir."
    exit 0
}

$cppTemplate   = Get-Content -Path (Join-Path $BuilderRoot "templates\ISFPluginTemplate.cpp.in") -Raw -Encoding UTF8
$cmakeTemplate = Get-Content -Path (Join-Path $BuilderRoot "templates\CMakeLists.txt.in") -Raw -Encoding UTF8

$usedDisplayNames = @{}
foreach ($k in $builtState.Keys) {
    if (-not $Force -and $builtState[$k].displayName) {
        $usedDisplayNames[$builtState[$k].displayName] = $true
    }
}

function Get-FFGLDisplayName([string]$RawName) {
    $candidate = $RawName
    if ($RawName -match '^([A-Za-z0-9]+)_(\d{3})_\d{8}_\d{4}$') {
        $candidate = "$($Matches[1])_$($Matches[2])"
    } elseif ($RawName -match '^\d{8}_(\d{4})_L\d+_([A-Za-z0-9]+)_(.+)$') {
        $catShort = $Matches[2].Substring(0, [Math]::Min(3, $Matches[2].Length))
        $candidate = "${catShort}_$($Matches[1])_$($Matches[3])"
    }
    if ($candidate.Length -gt 16) {
        $candidate = $candidate.Substring(0, 16)
    }
    $final = $candidate
    $suffixChars = "bcdefghijklmnopqrstuvwxyz23456789"
    $idx = 0
    while ($usedDisplayNames.ContainsKey($final) -and $idx -lt $suffixChars.Length) {
        $sfx = $suffixChars[$idx]
        $maxBase = [Math]::Min($candidate.Length, 15)
        $final = $candidate.Substring(0, $maxBase) + $sfx
        $idx++
    }
    $usedDisplayNames[$final] = $true
    return $final
}

$pendingPlugins = New-Object System.Collections.Generic.List[object]

foreach ($fs in $fsFiles) {
    $pluginName = [System.IO.Path]::GetFileNameWithoutExtension($fs.Name)
    $relKey     = "shaders/inbox/$($fs.Name)"
    $fileHash   = (Get-FileHash -Path $fs.FullName -Algorithm SHA256).Hash
    $extraDll   = Join-Path $ExtraEffectsDir "$pluginName.dll"
    $distDll    = Join-Path $DistDllDir "$pluginName.dll"

    $alreadyBuilt = $false
    if (-not $Force -and $builtState.ContainsKey($relKey)) {
        if ($builtState[$relKey].hash -eq $fileHash -and (Test-Path $extraDll) -and (Test-Path $distDll)) {
            $alreadyBuilt = $true
        }
    }

    if ($alreadyBuilt) {
        Write-Log "SKIP (already built): $($fs.Name)"
        continue
    }

    Write-Log "PARSING ISF: $($fs.Name)"
    $rawText = Get-Content -Path $fs.FullName -Raw -Encoding UTF8

    # Recover double-escaped \n if the entire shader was saved on a single line
    if (($rawText -notmatch "`n") -and ($rawText -match '\\n')) {
        Write-Log "NOTE: Recovering escaped newlines in $($fs.Name)"
        $rawText = $rawText -replace '\\n', "`r`n"
    }

    # Extract ISF /*{ ... }*/ JSON block
    $isfMatch = [regex]::Match($rawText, '(?s)^\s*/\*\s*(\{.*?\})\s*\*/')
    if (-not $isfMatch.Success) {
        Write-Log "WARNING: No ISF JSON metadata found in $($fs.Name), skipping."
        continue
    }

    try {
        $isfJson = $isfMatch.Groups[1].Value | ConvertFrom-Json
    } catch {
        Write-Log "WARNING: Invalid ISF JSON in $($fs.Name): $_. Skipping."
        continue
    }
    $glslBody = $rawText.Substring($isfMatch.Length).TrimStart()

    # Build FFGL parameter registrations from ISF INPUTS (supports INPUTS/parameters and upper/lowercase keys)
    $paramRegs = ""
    $inputNames = New-Object System.Collections.Generic.List[string]
    $inputsList = $null
    if ($isfJson.INPUTS) { $inputsList = $isfJson.INPUTS }
    elseif ($isfJson.inputs) { $inputsList = $isfJson.inputs }
    elseif ($isfJson.parameters) { $inputsList = $isfJson.parameters }
    elseif ($isfJson.PARAMETERS) { $inputsList = $isfJson.PARAMETERS }

    if ($inputsList) {
        foreach ($inp in $inputsList) {
            $pName = if ($inp.NAME) { [string]$inp.NAME } elseif ($inp.name) { [string]$inp.name } else { "" }
            if ([string]::IsNullOrWhiteSpace($pName)) { continue }
            $rawType = if ($inp.TYPE) { $inp.TYPE } elseif ($inp.type) { $inp.type } else { "float" }
            $pType = ([string]$rawType).ToLowerInvariant()

            $rawDef = if ($null -ne $inp.DEFAULT) { $inp.DEFAULT } elseif ($null -ne $inp.default) { $inp.default } else { $null }
            $rawMin = if ($null -ne $inp.MIN)     { $inp.MIN }     elseif ($null -ne $inp.min)     { $inp.min }     else { $null }
            $rawMax = if ($null -ne $inp.MAX)     { $inp.MAX }     elseif ($null -ne $inp.max)     { $inp.max }     else { $null }

            if ($pType -eq "float") {
                $def = if ($null -ne $rawDef) { [double]$rawDef } else { 0.5 }
                $min = if ($null -ne $rawMin) { [double]$rawMin } else { 0.0 }
                $max = if ($null -ne $rawMax) { [double]$rawMax } else { 1.0 }
                $paramRegs += "`t`tAddParam( ffglqs::ParamRange::Create( `"$pName`", $(Format-FloatLiteral $def), { $(Format-FloatLiteral $min), $(Format-FloatLiteral $max) } ) );`r`n"
                $inputNames.Add($pName)
            } elseif ($pType -eq "bool") {
                $defBool = if ($rawDef) { "true" } else { "false" }
                $paramRegs += "`t`tAddParam( ffglqs::ParamBool::Create( `"$pName`", $defBool ) );`r`n"
                $inputNames.Add($pName)
            } elseif ($pType -eq "long" -or $pType -eq "int") {
                $def = if ($null -ne $rawDef) { [int]$rawDef } else { 0 }
                $min = if ($null -ne $rawMin) { [double]$rawMin } else { 0.0 }
                $max = if ($null -ne $rawMax) { [double]$rawMax } else { 10.0 }
                $paramRegs += "`t`tAddParam( ffglqs::ParamRange::CreateInteger( `"$pName`", $def, { $(Format-FloatLiteral $min), $(Format-FloatLiteral $max) } ) );`r`n"
                $inputNames.Add($pName)
            } elseif ($pType -eq "color") {
                $paramRegs += "`t`tAddHueColorParam( `"$pName`" );`r`n"
                $inputNames.Add($pName)
            } else {
                Write-Log "NOTE: Unsupported ISF INPUT type '$pType' for '$pName' in $($fs.Name)"
            }
        }
    }

    # Inject standard VJ controls (reverse playback, 0-3600 timeline, anti-whiteout blackCut & outputGain)
    $existingLower = $inputNames | ForEach-Object { $_.ToLowerInvariant() }
    if ($existingLower -notcontains "reverse") {
        $paramRegs += "`t`tAddParam( ffglqs::ParamBool::Create( `"reverse`", false ) );`r`n"
    }
    if ($existingLower -notcontains "timeline") {
        $paramRegs += "`t`tAddParam( ffglqs::ParamRange::Create( `"timeline`", 0.0f, { 0.0f, 3600.0f } ) );`r`n"
    }
    if ($existingLower -notcontains "blackcut") {
        $paramRegs += "`t`tAddParam( ffglqs::ParamRange::Create( `"blackCut`", 0.02f, { 0.0f, 0.6f } ) );`r`n"
    }
    if ($existingLower -notcontains "outputgain") {
        $paramRegs += "`t`tAddParam( ffglqs::ParamRange::Create( `"outputGain`", 1.0f, { 0.1f, 3.0f } ) );`r`n"
    }

    # Remove duplicate uniform declarations (user INPUTS + built-in ISF uniforms)
    $builtInUniforms = @("RENDERSIZE", "TIME", "TIMEDELTA", "FRAMEINDEX", "PASSINDEX", "DATE")
    foreach ($uName in ($inputNames + $builtInUniforms)) {
        $glslBody = [regex]::Replace($glslBody, "(?m)^\s*uniform\s+\w+\s+$([regex]::Escape($uName))\s*;.*$", "")
    }
    $glslBody = [regex]::Replace($glslBody, '(?m)^\s*#version\s+.*$', '')

    # Wrap void main() with anti-whiteout (black-level cut + gain + chromatic soft-knee rolloff)
    $postProcessWrapper = ""
    if ($glslBody -match '\bvoid\s+main\s*\(\s*(?:void\s*)?\)') {
        $glslBody = [regex]::Replace($glslBody, '\bvoid\s+main\s*\(\s*(?:void\s*)?\)', 'void _isf_main()', 1)
        $postProcessWrapper = @"

void main() {
	_isf_main();
	vec3 _c = max(fragColor.rgb, vec3(0.0));
	_c = max(_c - vec3(blackCut), vec3(0.0)) / max(1.0 - blackCut, 0.001);
	_c *= outputGain;
	float _peak = max(_c.r, max(_c.g, _c.b));
	if (_peak > 0.72) {
		float _over = _peak - 0.72;
		float _compressed = 0.72 + (_over * 0.28 / (0.28 + _over));
		_c *= (_compressed / _peak);
	}
	fragColor.rgb = clamp(_c, 0.0, 1.0);
}
"@
    }

    # Inject ISF -> FFGL 4.10 core compatibility defines
    $compatHeader = @"
#define RENDERSIZE resolution
#define TIME time
#define TIMEDELTA deltaTime
#define FRAMEINDEX frame
#define gl_FragColor fragColor
#define isf_FragNormCoord i_uv
#define vv_FragNormCoord i_uv

"@
    $finalGlsl = $compatHeader + $glslBody.TrimStart() + $postProcessWrapper

    # Pre-validate GLSL with OpenGL 4.10 Core compiler if glsl_check.exe is available
    $glslChecker = Join-Path $BuilderRoot "tools\glsl_check.exe"
    if (Test-Path $glslChecker) {
        $uniformDecl = ""
        foreach ($line in ($paramRegs -split "`r?`n")) {
            if ($line -match 'ParamRange::Create\(\s*"([^"]+)"') {
                $uniformDecl += "uniform float $($Matches[1]);`n"
            } elseif ($line -match 'ParamRange::CreateInteger\(\s*"([^"]+)"') {
                $uniformDecl += "uniform float $($Matches[1]);`n"
            } elseif ($line -match 'ParamBool::Create\(\s*"([^"]+)"') {
                $uniformDecl += "uniform bool $($Matches[1]);`n"
            } elseif ($line -match 'AddHueColorParam\(\s*"([^"]+)"') {
                $uniformDecl += "uniform vec4 $($Matches[1]);`n"
            }
        }
        $checkSrc = "#version 410 core`nout vec4 fragColor;`nuniform vec2 resolution;`nuniform float time;`nuniform float deltaTime;`nuniform int frame;`nuniform float bpm;`nuniform float phase;`nin vec2 i_uv;`n" + $uniformDecl + $finalGlsl
        $tmpFrag = [System.IO.Path]::GetTempFileName()
        try {
            [System.IO.File]::WriteAllText($tmpFrag, $checkSrc, (New-Object System.Text.UTF8Encoding $false))
            $prevErrPref = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            $chkOut = (& $glslChecker $tmpFrag 2>&1 | Out-String).Trim()
            $chkExit = $LASTEXITCODE
            $ErrorActionPreference = $prevErrPref
            if ($chkExit -eq 1) {
                Write-Log "WARNING: GLSL compile failed for $($fs.Name). Skipping DLL build.`n$chkOut"
                continue
            }
        } finally {
            Remove-Item -Path $tmpFrag -Force -ErrorAction SilentlyContinue
        }
    }

    # Deterministic 4-char FFGL Plugin ID from pluginName
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $idBytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($pluginName))
    $chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    $pluginId = ""
    for ($i = 0; $i -lt 4; $i++) {
        $pluginId += $chars[$idBytes[$i] % $chars.Length]
    }

    $displayName = Get-FFGLDisplayName $pluginName
    $pluginClass = "ISF_" + ($pluginName -replace '[^A-Za-z0-9_]', '_')
    $pluginDir   = Join-Path $BuilderRoot "plugins\$pluginName"
    New-Item -ItemType Directory -Force -Path $pluginDir | Out-Null

    $cppOut = $cppTemplate.Replace("__PLUGIN_CLASS__", $pluginClass)
    $cppOut = $cppOut.Replace("__PARAM_REGISTRATIONS__", $paramRegs)
    $cppOut = $cppOut.Replace("__FRAGMENT_SHADER_CODE__", $finalGlsl)
    $cppOut = $cppOut.Replace("__PLUGIN_ID__", $pluginId)
    $cppOut = $cppOut.Replace("__PLUGIN_NAME__", $displayName)
    Set-Content -Path (Join-Path $pluginDir "$pluginName.cpp") -Value $cppOut -Encoding UTF8

    $cmakeOut = $cmakeTemplate.Replace("__PLUGIN_NAME__", $pluginName)
    Set-Content -Path (Join-Path $pluginDir "CMakeLists.txt") -Value $cmakeOut -Encoding UTF8

    $pendingPlugins.Add(@{
        Name        = $pluginName
        DisplayName = $displayName
        RelKey      = $relKey
        Hash        = $fileHash
        PluginId    = $pluginId
        InputCount  = $inputNames.Count
        ExtraDll    = $extraDll
        DistDll     = $distDll
    })
}

if ($pendingPlugins.Count -eq 0) {
    Write-Log "All shaders are up to date. Nothing to build."
    exit 0
}

# 5. Configure CMake once and build each pending plugin
$buildDir = Join-Path $BuilderRoot "build"
Write-Log "Configuring CMake..."
if ($hasVS) {
    & $cmakeExe -S $BuilderRoot -B $buildDir -A x64
} else {
    & $cmakeExe -S $BuilderRoot -B $buildDir @buildToolArgs
}
if ($LASTEXITCODE -ne 0) { throw "CMake configure failed." }

$builtCount = 0
$failedCount = 0

foreach ($item in $pendingPlugins) {
    $name = $item.Name
    Write-Log "Building $name (Release x64)..."
    if ($hasVS) {
        & $cmakeExe --build $buildDir --config Release --target $name
    } else {
        & $cmakeExe --build $buildDir --target $name
    }

    if ($LASTEXITCODE -ne 0) {
        Write-Log "ERROR: Build failed for $name"
        $failedCount++
        continue
    }

    $dllSource = Join-Path $buildDir "bin\Release\$name.dll"
    if (-not (Test-Path $dllSource)) {
        $dllSource = Join-Path $buildDir "bin\$name.dll"
    }
    if (-not (Test-Path $dllSource)) {
        Write-Log "ERROR: Built DLL not found for $name"
        $failedCount++
        continue
    }

    Copy-Item -Path $dllSource -Destination $item.ExtraDll -Force
    Copy-Item -Path $dllSource -Destination $item.DistDll -Force
    Write-Log "DEPLOYED: $($item.ExtraDll)"
    Write-Log "ARCHIVED: $($item.DistDll)"

    $builtState[$item.RelKey] = [PSCustomObject]@{
        hash        = $item.Hash
        builtAt     = (Get-Date).ToString("o")
        pluginName  = $name
        displayName = $item.DisplayName
        pluginId    = $item.PluginId
        inputs      = $item.InputCount
        extraDll    = $item.ExtraDll
        distDll     = $item.DistDll
    }
    $builtCount++
}

# 6. Persist state/built_shaders.json
$builtState | ConvertTo-Json -Depth 5 | Set-Content -Path $StateFile -Encoding UTF8
Write-Log "Sync & build complete. Built: $builtCount, Failed: $failedCount"

if ($failedCount -gt 0) { exit 1 }
