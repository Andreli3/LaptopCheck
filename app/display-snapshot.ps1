$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$errorsList=[Collections.Generic.List[string]]::new()
function Read-Monitor($class) {
  try { Get-CimInstance -Namespace root/wmi -ClassName $class -OperationTimeoutSec 5 | Where-Object Active }
  catch { $errorsList.Add("Не удалось прочитать $class.") }
}
function Text-Edid($items) {
  if ($null -eq $items) { return '' }
  return (-join @($items | Where-Object { $_ -ge 32 -and $_ -le 126 } | ForEach-Object { [char]$_ })).Trim()
}
$ids=@(Read-Monitor WmiMonitorID)
$basic=@(Read-Monitor WmiMonitorBasicDisplayParams)
$connections=@(Read-Monitor WmiMonitorConnectionParams)
$modeSets=@(Read-Monitor WmiMonitorListedSupportedSourceModes)
# Join only exact active instance identifiers, never export those identifiers or serial numbers.
$keys=@(@($ids)+@($basic)+@($connections)+@($modeSets) | ForEach-Object { $_.InstanceName } | Where-Object { $_ } | Sort-Object -Unique | Select-Object -First 16)
$panels=@(foreach($key in $keys) {
  $id=@($ids | Where-Object InstanceName -EQ $key)[0]
  $b=@($basic | Where-Object InstanceName -EQ $key)[0]
  $c=@($connections | Where-Object InstanceName -EQ $key)[0]
  $ms=@($modeSets | Where-Object InstanceName -EQ $key)[0]
  $modes=@(if($null -ne $ms) {
    $ms.MonitorSourceModes | Select-Object -First 256 | ForEach-Object {
      [pscustomobject]@{width=$_.HorizontalActivePixels;height=$_.VerticalActivePixels;numerator=$_.VerticalRefreshRateNumerator;denominator=$_.VerticalRefreshRateDenominator;interlaced=$_.IsInterlaced}
    }
  })
  [pscustomobject]@{name=(Text-Edid $id.UserFriendlyName);manufacturer=(Text-Edid $id.ManufacturerName);product=(Text-Edid $id.ProductCodeID);connection=$c.VideoOutputTechnology;widthCm=$b.MaxHorizontalImageSize;heightCm=$b.MaxVerticalImageSize;preferredIndex=$ms.PreferredMonitorSourceModeIndex;modes=$modes}
})
$controllers=@(try {
 Get-CimInstance -ClassName Win32_VideoController -OperationTimeoutSec 5 | Select-Object -First 16 | ForEach-Object {
   [pscustomobject]@{name=$_.Name;width=$_.CurrentHorizontalResolution;height=$_.CurrentVerticalResolution;hz=$_.CurrentRefreshRate}
 }
} catch { $errorsList.Add('Не удалось прочитать режимы видеоконтроллеров.') })
[pscustomobject]@{panels=$panels;controllers=$controllers;errors=@($errorsList.ToArray())} | ConvertTo-Json -Depth 6 -Compress
