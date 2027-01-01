[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$rows=@()
foreach($ns in @('root/LibreHardwareMonitor','root/OpenHardwareMonitor')){
 try {
  $s=@(Get-CimInstance -Namespace $ns -ClassName Sensor -OperationTimeoutSec 3 -ErrorAction Stop)
  foreach($x in $s){if($null -ne $x.Value -and $x.SensorType -in @('Temperature','Fan','Load','Clock','Power','Voltage')){
   $rows += [pscustomobject]@{name=$x.Name;id=$x.Identifier;type=$x.SensorType;value=$x.Value;source=$ns}
  }}
 }catch{}
 if($rows.Count -gt 0){break}
}
try{
 foreach($x in (Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -OperationTimeoutSec 3 -ErrorAction Stop)){
  if($x.CurrentTemperature -gt 0){
   $rows += [pscustomobject]@{name='ACPI thermal zone';id=$x.InstanceName;type='Temperature';value=[math]::Round($x.CurrentTemperature/10-273.15,1);source='ACPI (не обязательно CPU)'}
  }
 }
}catch{}
try{
 foreach($d in (Get-PhysicalDisk -ErrorAction Stop)){
  try{$r=$d | Get-StorageReliabilityCounter -ErrorAction Stop
   if($null -ne $r.Temperature -and $r.Temperature -gt 0){$rows += [pscustomobject]@{name=$d.FriendlyName;id='disk/'+$d.DeviceId;type='Temperature';value=$r.Temperature;source='Storage'}}
  }catch{}
 }
}catch{}
ConvertTo-Json -InputObject @($rows) -Depth 4 -Compress
