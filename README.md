# LaptopCheck

A local, portable-first Windows 10/11 laptop inspection utility designed for second-hand buying and routine hardware checks. The interface currently uses Russian. It helps organize a short inspection, records observations and produces a report; it does not certify hardware health.

## Features
- Battery design/full capacity, estimated wear, charge and cycle count when reported by firmware.
- Component inventory, comparison with an advertised configuration, and available drive health indicators.
- Read-only SMART data and sensor readings when supported.
- Bounded CPU/RAM/GPU checks, automatic sequence with explicit consent and cancellation.
- Manual display/pixel, keyboard, touchpad, microphone, camera and physical-port inspection.
- Local reports in JSON and HTML; no account or external service required.

## Run from source
Requires Windows 10/11 x64 and Node.js 24. Install Node.js from its official distribution or place the official portable x64 executable at `runtime/node.exe`. Run `START.cmd` from the extracted folder, or `npm start` with Node.js on PATH. The console displays a local browser URL if automatic launch fails. Keep the console open while testing.

Optional extensions are deliberately not bundled; see [optional tools and licensing](docs/optional-tools.md). If a device or sensor is missing, its result is unknown. A Linux machine can run the JavaScript tests and local API, but cannot validate Windows hardware readings.

## Safety and privacy
Only run hardware load tests with the computer owner's permission, on a stable surface with appropriate power and cooling. Save work beforehand. Stop if readings are concerning, the computer becomes unstable, or sensors are unreliable. Software temperature readings may lag or be absent; automatic stop thresholds are not a guarantee of hardware protection. The RAM test uses a bounded allocation, not all memory; a brief GPU test is not a full stability benchmark.

The app binds to loopback, uses a random session token, and does not upload data. Reports are saved by the user. Microphone and camera are access-on-request, without media upload. Treat exported reports as potentially sensitive; review before sharing. No firmware changes or automatic driver installation.

## Development
Node.js 24; no runtime npm dependencies.
```sh
npm test
npm run test:api
```
The second command includes short CPU/RAM exercises in the local test environment. Do not run it on a seller's laptop. Automated tests cover calculation, parsing, state transitions and localhost API behavior; real Windows devices, batteries, graphics hardware and physical inspection still require manual validation.

Russian user guide for the original portable distribution: [docs/portable-v1.9-ru.txt](docs/portable-v1.9-ru.txt). That historical guide references bundled tools which are NOT bundled in this source-only tree.

## Contributing
Feedback, reproducible non-sensitive diagnostics, translated UI improvements and device compatibility fixes are welcome. Do not include personal data, authentication tokens, serial numbers, or unredacted diagnostic exports in issues. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

LaptopCheck source code is released under the [MIT License](LICENSE). Separate optional tools have their own licenses and are not distributed in this source tree.
