# Human & Hardware Release Gates

This document formalizes the release verification gates that require human evaluation and physical hardware before production binary sign-off. Automated CI and CTest suites cover bit-exact signal integrity and headless logic, but a green suite is not a substitute for the physical gates below; they must be exercised by a release engineer.

---

## Gate 1: Physical ASIO / CoreAudio Audio Recording Pass
- **Category:** Audio Capture & Device Drivers
- **Target Department:** Recording (100% closeout)
- **Equipment Needed:** Physical multi-channel audio interface with XLR/line inputs (e.g. Focusrite Scarlett, Universal Audio Apollo, RME Babyface).
- **Procedure:**
  1. Launch `NCSound Music Hub.exe`.
  2. Open Settings -> Audio Devices. Select the ASIO driver and map inputs 1 & 2.
  3. Arm Track 1 for audio recording.
  4. Verify the input level meter responds in real time to input signal.
  5. Hit Record on the transport; perform 3 to 10 seconds of speech or instrumentation.
  6. Stop recording.
- **Acceptance Criteria:**
  - Recorded take appears on the timeline as a valid audio clip.
  - Non-zero peak waveform renders accurately on the clip surface.
  - Playback of the take reproduces the recorded audio without latency drift, glitching, or buffer under-runs (`recordOverflows == 0`).
- **Sign-off Location:** Record date, audio interface model, buffer size, and engineer sign-off in `DAW_WORK_LOG.md`.

---

## Gate 2: Interactive Modal File Chooser Round-Trip
- **Category:** Session Management & OS Integration
- **Target Department:** Session & Export
- **Procedure:**
  1. Create a session with 4 tracks, custom track names, custom fader levels (-4.5 dB), and 2 hosted inserts.
  2. Select `FILE -> Save Session As...`.
  3. Use the native Windows Explorer / macOS file dialog to pick an external directory and name the project `ReleaseCheck.ncproj`.
  4. Save the file. Verify that the shell status displays `SESSION / saved`.
  5. Quit the application completely (`Alt+F4` or window close).
  6. Launch the application and select `FILE -> Open Session...`. Select `ReleaseCheck.ncproj`.
- **Acceptance Criteria:**
  - Session loads completely with identical track count (4), identical names, fader positions, and insert rack configuration.
  - Cancelling the chooser at any point leaves the current session state strictly untouched with status reporting `SESSION / cancelled`.

---

## Gate 3: End-to-End NSIS Windows Installer Verification
- **Category:** Distribution & Setup
- **Target Department:** Packaging & Distribution
- **Prerequisites:** `makensis` (NSIS 3.x) installed or configured via `NC_MAKENSIS`, and a clean Windows 10/11 VM with neither the VC++ 2015-2022 x64 redistributable nor the WebView2 Evergreen Runtime pre-installed (to prove the installer handles both). For signed release artifacts, provide a signing command via `NC_CODESIGN_COMMAND` (e.g. `signtool sign /fd SHA256 /tr ... /td SHA256 /a`).
- **Procedure:**
  1. Build a Release tree including `NCSoundHub`, `NCChopStation`, `NCEightOHeight`.
  2. Run `cpack --config build/CPackConfig.cmake -G NSIS64 -B build/pkg`.
  3. Run the generated installer `ncsound-daw-*.exe` on a clean Windows virtual machine or test machine.
  4. Complete standard installation to `C:\Program Files\NCSound DAW\`.
  5. Verify Start Menu shortcut and installed binaries (`NCSound Music Hub.exe`, VST3 bundles in `Common Files\VST3`, documentation and licenses), plus the VC++ redistributable and WebView2 Runtime prerequisites.
  6. Launch the installed application from the Start Menu shortcut.
  7. Confirm the signature on the installer and the application (`signtool verify /pa`).
  8. Uninstall the application via Windows Add/Remove Programs.
- **Acceptance Criteria:**
  - Installer completes without elevation errors or unhandled file locks.
  - The app launches and a plug-in loads on a machine that had no VC++ redistributable or WebView2 Runtime.
  - VST3 bundles are visible to a host from `Common Files\VST3`.
  - Both binaries are signed by the release certificate.
  - Uninstaller cleanly removes all installed files and directories without leaving residual registry entries.
- **Current status (2026-12-01 code pass + local NSIS validation):** OPEN (clean VM/signing still required). Code-side mitigations landed in `cmake/Packaging.cmake`: `app` component is installed (`app/CMakeLists.txt`), MSVC runtime DLLs are installed via `InstallRequiredSystemLibraries`, NSIS extra install commands copy VST3 bundles to `$COMMONFILES64\VST3` and can run bundled `redist/vc_redist.x64.exe` / `redist/MicrosoftEdgeWebview2Setup.exe` when present, uninstall removes the Common Files VST3 bundles, and `NC_CODESIGN_COMMAND` is documented as a release-machine signing hook (CPack has no built-in NSIS signing variable; sign with `signtool` after packaging). `tools/verify-package.sh` now asserts the app, LICENSE, notices, and MSVC runtime DLLs. **Validated in this environment:** portable NSIS 3.10 placed under `tools/nsis/` (gitignored), build reconfigured, `cpack --config build/CPackConfig.cmake -G NSIS64 -C Release -B build/pkg` generated `ncsound-daw-0.1.0-AMD64.exe`, and the generated `project.nsi` contains the expected CommonFiles64 VST3 copy, vc_redist/WebView2 install checks, uninstall RMDir cleanup, finish-page run, and Start Menu shortcut. Release ZIP also generated and passed `tools/verify-package.sh`. **Still unproven:** clean Win10/11 VM install/prerequisite behavior, VST3 discovery from `Common Files\VST3` on a clean machine, Authenticode signing (`signtool` not present here), and uninstall/registry cleanup on real Windows.

---

## Gate 4: Hosted Third-Party Plugin Soak Run
- **Category:** Stability & Memory Safety
- **Target Department:** Stability & Performance
- **Procedure:**
  1. On the target production machine, populate the system VST3 directory (`C:\Program Files\Common Files\VST3`) with third-party instruments and effects (e.g. FabFilter, Serum, Kontakt).
  2. Run `node scripts/soak.mjs --minutes 30 --out build/soak-report.txt`.
- **Acceptance Criteria:**
  - All 30 minutes (approx. 168,750 blocks @ 48kHz/512) execute continuously.
  - Zero crashes, zero memory leaks, and zero audio callback buffer overflows (`recordOverflows == 0`).
  - Report saved to `build/soak-report.txt`.
- **Current status (2026-12-01 local validation):** PARTIAL PASS (this machine). `SoakTests.cpp` and `scripts/soak.mjs` were extended to support real VST3s via `NC_SOAK_VST3_DIR` / `--vst3-dir` and `NC_SOAK_VST3_LIMIT` / `--vst3-limit`. A 1-minute smoke soak passed with 8 loaded hosted inserts (`build/soak-report-vsts-1min.txt`). A 30-minute real-VST3 soak completed successfully on this machine using `C:\Users\hh\Desktop\VST AUDIT\VSTS\.build`, **11 hosted inserts loaded, 168750 blocks @ 48kHz/512, `recordOverflows == 0`, exit 0** (report: `build/soak-report-vsts-30min.txt`). **Still required for gate closure:** repeat/record on target production hardware with the intended third-party production VST3 set (and confirm no leaks/crashes in that environment).

---

## Gate 5: Critical Critical Listening & DSP Load Sanity Pass
- **Category:** Audio Quality & Usability
- **Target Department:** Audio Engine & Usability
- **Procedure:**
  1. Load the full factory demo project with 8 active tracks, synth instruments, and overlay mix racks.
  2. Set playback loop across bars 1 to 32.
  3. Audition playback on reference studio monitors and headphones for 5 uninterrupted minutes.
  4. Monitor CPU / DSP load indicator in the HeaderBar.
- **Acceptance Criteria:**
  - DSP meter remains stable at nominal load (< 0.50).
  - Absolutely zero audio artifacts, clicks, pops, zipper noise on parameter changes, or denormal spikes.
