$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$out=[ordered]@{}
$errors=[ordered]@{}
function Read-Block($name,[scriptblock]$action) {
  try { $out[$name]=@(& $action) }
  catch { $out[$name]=@(); $errors[$name]='Недоступно: ' + $_.Exception.Message }
}
Read-Block 'computer' { Get-CimInstance Win32_ComputerSystem -OperationTimeoutSec 5 | Select-Object Manufacturer,Model,TotalPhysicalMemory }
Read-Block 'cpu' { Get-CimInstance Win32_Processor -OperationTimeoutSec 5 | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed }
Read-Block 'ram' { Get-CimInstance Win32_PhysicalMemory -OperationTimeoutSec 5 | Select-Object Manufacturer,Capacity,Speed,ConfiguredClockSpeed,PartNumber }
Read-Block 'gpu' { Get-CimInstance Win32_VideoController -OperationTimeoutSec 5 | Select-Object Name,DriverVersion,AdapterRAM,CurrentHorizontalResolution,CurrentVerticalResolution,CurrentRefreshRate,Status }
Read-Block 'os' { Get-CimInstance Win32_OperatingSystem -OperationTimeoutSec 5 | Select-Object Caption,Version,OSArchitecture }
Read-Block 'disk' { Get-CimInstance Win32_DiskDrive -OperationTimeoutSec 5 | Select-Object Model,Size,InterfaceType,MediaType,Status }
Read-Block 'storage' {
  Get-PhysicalDisk | ForEach-Object {
    $d=$_; $rc=$null; $why=$null
    try { $rc=$d | Get-StorageReliabilityCounter -ErrorAction Stop } catch { $why=$_.Exception.Message }
    [pscustomobject]@{FriendlyName=$d.FriendlyName;MediaType=[string]$d.MediaType;BusType=[string]$d.BusType;Size=$d.Size;HealthStatus=[string]$d.HealthStatus;OperationalStatus=($d.OperationalStatus -join ', ');Temperature=$rc.Temperature;Wear=$rc.Wear;PowerOnHours=$rc.PowerOnHours;ReadErrorsUncorrected=$rc.ReadErrorsUncorrected;WriteErrorsUncorrected=$rc.WriteErrorsUncorrected;CounterError=$why}
  }
}
Read-Block 'events' {
  $start=(Get-Date).AddDays(-7)
  $ids=@(7,17,18,19,20,41,51,55,129,153,157,4101)
  try { $ev=@(Get-WinEvent -FilterHashtable @{LogName='System';StartTime=$start;Id=$ids} -MaxEvents 300 -ErrorAction Stop) } catch { if($_.FullyQualifiedErrorId -like '*NoMatchingEventsFound*'){$ev=@()}else{throw} }
  $ev | Where-Object {
    ($_.ProviderName -eq 'Microsoft-Windows-WHEA-Logger' -and $_.Id -in @(17,18,19,20)) -or
    ($_.ProviderName -eq 'Microsoft-Windows-Kernel-Power' -and $_.Id -eq 41) -or
    ($_.ProviderName -in @('disk','Ntfs','Microsoft-Windows-Ntfs','storahci','stornvme','iaStorAC','iaStorAVC','Display','nvlddmkm','amdkmdag'))
  } | Group-Object ProviderName,Id | ForEach-Object { [pscustomobject]@{Source=$_.Group[0].ProviderName;Id=$_.Group[0].Id;Count=$_.Count;Last=$_.Group[0].TimeCreated.ToString('yyyy-MM-dd HH:mm')} }
}
Read-Block 'devices' { Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode <> 0' -OperationTimeoutSec 5 | Select-Object -First 30 Name,ConfigManagerErrorCode }
$out['errors']=$errors
$out | ConvertTo-Json -Depth 6 -Compress
