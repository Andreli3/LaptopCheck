# Optional tools (not bundled with the source repository)
LaptopCheck itself uses the standard Node.js library. Some Windows features call separate executables. Obtain them from their official releases if you need those features, and keep their accompanying notices. No automatic download, installation, or privilege elevation is performed by the source launcher.

| Tool | Version used in portable v1.9 | License in original distribution | Expected path |
|---|---|---|---|
| [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/tag/v0.9.6) | 0.9.6 | MPL-2.0 plus third-party notices | `optional/LibreHardwareMonitor/LibreHardwareMonitor.exe` (extract the entire official package) |
| [smartmontools](https://github.com/smartmontools/smartmontools/releases/tag/RELEASE_7_5) | 7.5 | GPL-2.0; see upstream COPYING | `optional/smartmontools/bin/smartctl.exe` and adjacent drive database |
| [memtest_vulkan](https://github.com/GpuZelenograd/memtest_vulkan/releases/tag/v0.5.0) | 0.5.0 | zlib | `optional/memtest_vulkan/memtest_vulkan-v0.5.0.exe` |
| [vkpeak](https://github.com/nihui/vkpeak/releases/tag/20260527) | 20260527 | MIT, with ncnn/glslang notices | `optional/vkpeak/vkpeak.exe` |
| [Node.js](https://nodejs.org/en/download) | 24 x64 | MIT and third-party notices | Installed on PATH, or official portable `runtime/node.exe` |

This source repository does not redistribute these binaries, their third-party source archives, or their runtime dependencies. The preceding license descriptions come from notices present in the original v1.9 package. For any future bundled release, review the complete upstream licensing and source-distribution obligations first. Missing utilities or unsupported drivers must be reported as unavailable, not healthy.
