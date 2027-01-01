$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$path=$env:LAPTOPCHECK_BATTERY_REPORT
if(-not $path -or -not (Test-Path -LiteralPath $path -PathType Leaf)){throw 'Report unavailable'}
$settings=[System.Xml.XmlReaderSettings]::new()
$settings.DtdProcessing=[System.Xml.DtdProcessing]::Prohibit
$settings.XmlResolver=$null
$settings.MaxCharactersInDocument=32000000
$reader=[System.Xml.XmlReader]::Create($path,$settings)
$doc=[System.Xml.XmlDocument]::new()
$doc.XmlResolver=$null
try{$doc.Load($reader)}finally{$reader.Close()}
function Read-Text([System.Xml.XmlNode]$node,[string]$name){
 $child=$node.SelectSingleNode("*[local-name()='$name']")
 if($null -eq $child){return $null}
 return $child.InnerText.Trim()
}
function Read-Number([System.Xml.XmlNode]$node,[string]$name){
 $s=Read-Text $node $name
 $n=[long]0
 if($null -ne $s -and [long]::TryParse($s,[ref]$n) -and $n -ge 0 -and $n -lt 4294967295){return $n}
 return $null
}
# Parse only the installed Batteries section. No usage history, serials or PC identity.
$rows=@(foreach($battery in $doc.SelectNodes("/*[local-name()='BatteryReport']/*[local-name()='Batteries']/*[local-name()='Battery']")){
 [pscustomobject]@{Name=(Read-Text $battery 'BatteryName');Manufacturer=(Read-Text $battery 'Manufacturer');DesignCapacity=(Read-Number $battery 'DesignCapacity');FullChargeCapacity=(Read-Number $battery 'FullChargeCapacity');Cycles=(Read-Number $battery 'CycleCount')}
})
ConvertTo-Json -InputObject $rows -Depth 4 -Compress
