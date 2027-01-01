$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$out=[ordered]@{
 powerLine='Unknown';windowsPercent=$null;present=$null;critical=$null;charging=$null;
 status=$null;rate=$null;remaining=$null;full=$null;design=$null;estimatedSeconds=$null;
 voltages=@();errors=@()
}
try {
 Add-Type -AssemblyName System.Windows.Forms
 $p=[System.Windows.Forms.SystemInformation]::PowerStatus
 $out.powerLine=[string]$p.PowerLineStatus
 $flags=[int]$p.BatteryChargeStatus
 if($flags -ne 255){
  $out.present= (($flags -band 128) -eq 0)
  if($out.present){
   $percent=[double]$p.BatteryLifePercent
   if($percent -ge 0 -and $percent -le 1){$out.windowsPercent=[int][Math]::Round($percent*100)}
   $out.critical=(($flags -band 4) -ne 0)
   $out.charging=(($flags -band 8) -ne 0)
   if($out.powerLine -eq 'Offline' -and $p.BatteryLifeRemaining -ge 0){$out.estimatedSeconds=$p.BatteryLifeRemaining}
  }
 }
}catch{$out.errors+= 'Состояние питания Windows недоступно.'}
try{
 # WinRT BatteryReport has nullable milliwatt/milliwatt-hour fields.
 $aggregate=[Windows.Devices.Power.Battery,Windows.Devices.Power,ContentType=WindowsRuntime]::AggregateBattery
 $report=$aggregate.GetReport()
 $out.status=[string]$report.Status
 $out.rate=$report.ChargeRateInMilliwatts
 $out.remaining=$report.RemainingCapacityInMilliwattHours
 $out.full=$report.FullChargeCapacityInMilliwattHours
 $out.design=$report.DesignCapacityInMilliwattHours
 if($out.status -eq 'NotPresent'){$out.present=$false}
 elseif($null -eq $out.present -and $out.status -in @('Charging','Discharging','Idle')){$out.present=$true}
}catch{$out.errors+='WinRT не предоставил данные энергии/мощности.'}
try{
 # BatteryStatus voltage is per battery in mV. Do not mix or expose instance identifiers.
 $out.voltages=@(Get-CimInstance -Namespace root/wmi -ClassName BatteryStatus -OperationTimeoutSec 3 | Where-Object {$_.Active -ne $false -and $null -ne $_.Voltage} | Select-Object -First 8 | ForEach-Object {$_.Voltage})
}catch{}
$out | ConvertTo-Json -Compress -Depth 4
