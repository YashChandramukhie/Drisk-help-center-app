param(
  [string]$SourceRoot = 'C:\Users\YashodhaDesilva\OneDrive - Digital400 PVT LTD\Desktop\Articles\1 Getting Started'
)

Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression.FileSystem

$repoRoot = Split-Path -Parent $PSScriptRoot
$articleRoot = Join-Path $repoRoot 'data\articles'
$assetRoot = Join-Path $repoRoot 'data\review-assets'
New-Item -ItemType Directory -Force -Path $assetRoot | Out-Null

$nsW = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
$nsR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
$nsRel = 'http://schemas.openxmlformats.org/package/2006/relationships'

function Open-XmlEntry([System.IO.Compression.ZipArchive]$Zip, [string]$Name) {
  $entry = $Zip.GetEntry($Name)
  if ($null -eq $entry) { return $null }
  $reader = [System.IO.StreamReader]::new($entry.Open())
  try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Get-Text([System.Xml.XmlNode]$Node) {
  return (($Node.SelectNodes('.//w:t', $script:ns) | ForEach-Object { $_.InnerText }) -join '')
}

function Get-Id([string]$Text) {
  if ($Text -match '\b([A-Z]{2,3}-\d{2})\b') { return $Matches[1] }
  return $null
}

function Get-Slug([string]$Title) {
  return (($Title.ToLowerInvariant() -replace '[^a-z0-9]+', '-') -replace '(^-|-$)', '')
}

function Get-SectionId([string]$Title, [int]$Index) {
  $slug = Get-Slug $Title
  if ([string]::IsNullOrWhiteSpace($slug)) { return "section-$Index" }
  return $slug
}

function Get-UniqueSectionId([string]$BaseId, [hashtable]$UsedIds) {
  $candidate = $BaseId
  $suffix = 2
  while ($UsedIds.ContainsKey($candidate)) {
    $candidate = "$BaseId-$suffix"
    $suffix++
  }
  $UsedIds[$candidate] = $true
  return $candidate
}

function Get-RelationshipTargets([string]$XmlText) {
  $doc = [System.Xml.XmlDocument]::new()
  $doc.LoadXml($XmlText)
  $map = @{}
  foreach ($rel in $doc.SelectNodes('/r:Relationships/r:Relationship', $script:relNs)) {
    $map[$rel.GetAttribute('Id')] = $rel.GetAttribute('Target')
  }
  return $map
}

function Is-BoldParagraph([System.Xml.XmlNode]$Paragraph) {
  $runs = @($Paragraph.SelectNodes('./w:r', $script:ns))
  if ($runs.Count -eq 0) { return $false }
  foreach ($run in $runs) {
    if ($null -eq $run.SelectSingleNode('./w:rPr/w:b', $script:ns)) { return $false }
  }
  return $true
}

function Get-ListKind([System.Xml.XmlNode]$Paragraph, [hashtable]$NumFormats) {
  $numIdNode = $Paragraph.SelectSingleNode('./w:pPr/w:numPr/w:numId/@w:val', $script:ns)
  if ($null -eq $numIdNode) { return $null }
  $format = $NumFormats[[string]$numIdNode.Value]
  if ($format -eq 'decimal' -or $format -eq 'lowerLetter' -or $format -eq 'upperLetter') { return 'ordered-list' }
  return 'bullet-list'
}

function Add-Block([System.Collections.Generic.List[object]]$Blocks, [object]$Block) {
  if ($null -ne $Block) { $Blocks.Add($Block) }
}

function Flush-List([System.Collections.Generic.List[object]]$Blocks, [hashtable]$ListState) {
  if ($null -eq $ListState.kind -or $ListState.items.Count -eq 0) { return }
  Add-Block $Blocks ([ordered]@{ type = $ListState.kind; items = @($ListState.items) })
  $ListState.kind = $null
  $ListState.items = [System.Collections.Generic.List[string]]::new()
}

$script:ns = $null
$script:relNs = $null

$files = Get-ChildItem -LiteralPath $SourceRoot -Filter '*.docx' -File | Where-Object { $_.Name -match '^[1-6] ' } | Sort-Object Name
if ($files.Count -ne 6) { throw "Expected six GS source documents in $SourceRoot; found $($files.Count)." }

foreach ($file in $files) {
  $zip = [System.IO.Compression.ZipFile]::OpenRead($file.FullName)
  try {
    $document = [System.Xml.XmlDocument]::new()
    $document.LoadXml((Open-XmlEntry $zip 'word/document.xml'))
    $script:ns = [System.Xml.XmlNamespaceManager]::new($document.NameTable)
    $script:ns.AddNamespace('w', $nsW)
    $script:ns.AddNamespace('r', $nsR)
    $script:relNs = [System.Xml.XmlNamespaceManager]::new($document.NameTable)
    $script:relNs.AddNamespace('r', $nsRel)

    $rels = Get-RelationshipTargets (Open-XmlEntry $zip 'word/_rels/document.xml.rels')
    $numbering = [System.Xml.XmlDocument]::new()
    $numbering.LoadXml((Open-XmlEntry $zip 'word/numbering.xml'))
    $numNs = [System.Xml.XmlNamespaceManager]::new($numbering.NameTable)
    $numNs.AddNamespace('w', $nsW)
    $abstractFormats = @{}
    foreach ($abstract in $numbering.SelectNodes('//w:abstractNum', $numNs)) {
      $id = $abstract.GetAttribute('val', $nsW)
      $fmt = $abstract.SelectSingleNode('./w:lvl/w:numFmt/@w:val', $numNs)
      $abstractFormats[$id] = if ($null -eq $fmt) { 'bullet' } else { $fmt.Value }
    }
    $numFormats = @{}
    foreach ($num in $numbering.SelectNodes('//w:num', $numNs)) {
      $id = $num.GetAttribute('val', $nsW)
      $abstractId = $num.SelectSingleNode('./w:abstractNumId/@w:val', $numNs)
      $numFormats[$id] = $abstractFormats[[string]$abstractId.Value]
    }

    $body = $document.SelectSingleNode('//w:body', $script:ns)
    $allParagraphs = @($body.SelectNodes('./w:p', $script:ns))
    $nonEmptyParagraphs = @($allParagraphs | Where-Object { -not [string]::IsNullOrWhiteSpace((Get-Text $_)) })
    $title = Get-Text $nonEmptyParagraphs[0]
    $metadata = Get-Text $nonEmptyParagraphs[1]
    if ($metadata -notmatch 'Article ID:\s*(GS-\d{2}).*?Article type:\s*(.*?)Collection:\s*(.*?)Status:\s*(\w+)Version:\s*([0-9]+\.[0-9]+)') {
      throw "Could not parse metadata in $($file.Name): $metadata"
    }
    $id = $Matches[1]
    $sourceType = $Matches[2].Trim()
    $status = $Matches[4].ToLowerInvariant()
    $version = $Matches[5]
    $articleType = if ($sourceType -eq 'How-to') { 'instructional' } else { 'concept' }
    $slugMap = @{
      'GS-01' = 'welcome-to-drisk'
      'GS-02' = 'drisk-platform-terminology'
      'GS-03' = 'sign-in-and-reset-your-password'
      'GS-04' = 'navigate-drisk-dashboard'
      'GS-05' = 'your-first-30-days'
      'GS-06' = 'overview-of-drisk-modules'
    }

    $related = [System.Collections.Generic.List[object]]::new()
    $sections = [System.Collections.Generic.List[object]]::new()
    $current = $null
    $listState = @{ kind = $null; items = [System.Collections.Generic.List[string]]::new() }
    $inRelated = $false
    $sectionIndex = 0
    $seenOverview = $false
    $sourceSummary = $null
    $sectionIds = @{}

    foreach ($node in $body.ChildNodes) {
      if ($node.LocalName -eq 'tbl') {
        if ($null -eq $current) { $current = [ordered]@{ id = Get-UniqueSectionId 'introduction' $sectionIds; title = 'Overview'; blocks = [System.Collections.Generic.List[object]]::new() } }
        Flush-List $current.blocks $listState
        $rows = [System.Collections.Generic.List[object]]::new()
        foreach ($row in $node.SelectNodes('./w:tr', $script:ns)) {
          $cells = [System.Collections.Generic.List[string]]::new()
          foreach ($cell in $row.SelectNodes('./w:tc', $script:ns)) { $cells.Add((Get-Text $cell)) }
          $rows.Add(@($cells))
        }
        Add-Block $current.blocks ([ordered]@{ type = 'table'; rows = @($rows) })
        continue
      }
      if ($node.LocalName -ne 'p') { continue }
      $text = Get-Text $node
      $imageIds = @($node.SelectNodes('.//*[@r:embed]', $script:ns) | ForEach-Object { $_.GetAttribute('embed', $nsR) })
      if ($text -eq $title -or $text -eq $metadata -or [string]::IsNullOrWhiteSpace($text) -and $imageIds.Count -eq 0) { continue }
      if ($text -eq 'Related articles') {
        if ($null -ne $current) { Flush-List $current.blocks $listState; $sections.Add($current) }
        $current = $null; $inRelated = $true; continue
      }
      if ($inRelated) {
        $sourceId = Get-Id $text
        if ($null -ne $sourceId) {
          $related.Add([ordered]@{ articleId = $sourceId; label = $text.Trim(); resolved = $sourceId -match '^GS-0[1-6]$' })
        }
        continue
      }
      if ($null -eq $current) {
        $current = [ordered]@{ id = Get-UniqueSectionId 'introduction' $sectionIds; title = 'Overview'; blocks = [System.Collections.Generic.List[object]]::new() }
        $seenOverview = $true
      }
      $kind = Get-ListKind $node $numFormats
      if ($null -ne $kind) {
        if ($listState.kind -ne $kind) { Flush-List $current.blocks $listState; $listState.kind = $kind }
        $listState.items.Add($text.Trim()); continue
      }
      Flush-List $current.blocks $listState
      if ($null -eq $sourceSummary -and -not (Is-BoldParagraph $node) -and $text.Length -gt 20) {
        $sourceSummary = $text.Trim()
      }
      $isHeading = Is-BoldParagraph $node -and $text.Length -lt 100
      if ($isHeading -and $text -ne 'Related articles') {
        if ($null -ne $current -and $current.blocks.Count -gt 0) { $sections.Add($current) }
        $sectionIndex++
        $current = [ordered]@{ id = Get-UniqueSectionId (Get-SectionId $text $sectionIndex) $sectionIds; title = $text.Trim(); blocks = [System.Collections.Generic.List[object]]::new() }
      } elseif (-not [string]::IsNullOrWhiteSpace($text)) {
        Add-Block $current.blocks ([ordered]@{ type = 'paragraph'; text = $text })
      }
      foreach ($imageId in $imageIds) {
        $target = $rels[$imageId]
        if ($null -eq $target) { continue }
        $targetName = ($target -replace '^\.\/', '')
        $entry = $zip.GetEntry("word/$targetName")
        if ($null -eq $entry) { continue }
        $assetDir = Join-Path $assetRoot $id.ToLowerInvariant()
        New-Item -ItemType Directory -Force -Path $assetDir | Out-Null
        $assetName = [IO.Path]::GetFileName($targetName)
        $assetPath = Join-Path $assetDir $assetName
        $input = $entry.Open(); $output = [IO.File]::Create($assetPath)
        try { $input.CopyTo($output) } finally { $input.Dispose(); $output.Dispose() }
        $mime = switch ([IO.Path]::GetExtension($assetName).ToLowerInvariant()) { '.png' { 'image/png' } '.jpg' { 'image/jpeg' } '.jpeg' { 'image/jpeg' } default { 'application/octet-stream' } }
        $bytes = [IO.File]::ReadAllBytes($assetPath)
        Add-Block $current.blocks ([ordered]@{ type = 'image'; src = "data:$mime;base64,$([Convert]::ToBase64String($bytes))"; alt = "$title screenshot" })
      }
    }
    if ($null -ne $current) { Flush-List $current.blocks $listState; if ($current.blocks.Count -gt 0) { $sections.Add($current) } }

    $summary = if ([string]::IsNullOrWhiteSpace($sourceSummary)) { 'Review the approved guidance for ' + $title + '.' } else { $sourceSummary }
    $article = [ordered]@{
      id = $id; slug = $slugMap[$id]; collectionId = 'getting-started'; type = $articleType; title = $title; summary = $summary
      keywords = @($title, 'DRisk', 'Getting Started'); version = $version; status = 'review'; relatedArticleIds = @($related | ForEach-Object { $_.articleId }); relatedLinks = @($related)
      contentOwner = 'To be assigned'; lastReviewedDate = $null; sections = @($sections | ForEach-Object { [ordered]@{ id=$_.id; title=$_.title; blocks=@($_.blocks) } })
    }
    $outputPath = Join-Path $articleRoot "$($slugMap[$id]).json"
    $json = $article | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText($outputPath, $json, [Text.UTF8Encoding]::new($false))
    Write-Output "Imported $id -> $outputPath"
  } finally { $zip.Dispose() }
}
