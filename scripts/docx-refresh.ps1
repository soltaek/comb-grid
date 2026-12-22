# 워드로 docx를 열어 목차·필드를 채우고 저장, PDF도 만든다 (확인용). 워드가 깔린 PC에서만
#   powershell -File scripts/docx-refresh.ps1 docs/manual/ko.docx [pdf 경로]
param([Parameter(Mandatory = $true)][string]$Docx, [string]$Pdf)
$full = (Resolve-Path $Docx).Path
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($full)
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Fields.Update() | Out-Null
  $doc.Save()
  if ($Pdf) { $doc.ExportAsFixedFormat([System.IO.Path]::GetFullPath($Pdf), 17) }
  $doc.Close()
} finally {
  $word.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
