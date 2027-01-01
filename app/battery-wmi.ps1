$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$out=[ordered]@{battery=@();batteryCapacity=@();batteryErrors=[ordered]@{}}
try { $out.battery=@(Get-CimInstance Win32_Battery -OperationTimeoutSec 5 | Select-Object Name,EstimatedChargeRemaining,BatteryStatus,Status) } catch { $out["batteryErrors"]["status"]=$_.Exception.Message }
$static=@();$full=@();$cycles=@()
try { $static=@(Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData -OperationTimeoutSec 5) } catch { $out["batteryErrors"]["design"]=$_.Exception.Message }
try { $full=@(Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity -OperationTimeoutSec 5) } catch { $out["batteryErrors"]["full"]=$_.Exception.Message }
try { $cycles=@(Get-CimInstance -Namespace root/wmi -ClassName BatteryCycleCount -OperationTimeoutSec 5) } catch { $out["batteryErrors"]["cycles"]=$_.Exception.Message }
# Combine only identical WMI instances. Do not send instance identifiers.
$out.batteryCapacity=@(foreach($d in $static){
 $f=$full | Where-Object {$_.InstanceName -eq $d.InstanceName} | Select-Object -First 1
 $c=$cycles | Where-Object {$_.InstanceName -eq $d.InstanceName} | Select-Object -First 1
 [pscustomobject]@{Name=$d.DeviceName;DesignCapacity=$d.DesignedCapacity;FullChargeCapacity=$f.FullChargedCapacity;Cycles=$c.CycleCount}
})
$out | ConvertTo-Json -Depth 5 -Compress
