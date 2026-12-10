import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const nativeHelperPath = fileURLToPath(
  new URL("../native/windows/ipp-printer-discovery.cpp", import.meta.url),
);
const nativeHelper = (await readFile(nativeHelperPath, "utf8")).replace(/\r\n/g, "\n");
const buildScriptPath = fileURLToPath(
  new URL("../tools/build-windows-printer-discovery.ps1", import.meta.url),
);
const buildScript = (await readFile(buildScriptPath, "utf8")).replace(/\r\n/g, "\n");

test("reads the Windows AEP printer category as a boxed String array", () => {
  assert.match(nativeHelper, /PropertyType::StringArray/);
  assert.match(nativeHelper, /GetStringArray\(categories\)/);
  assert.match(nativeHelper, /_wcsicmp\(category\.c_str\(\), L"Printer"\)/);
  assert.doesNotMatch(
    nativeHelper,
    /IVectorView<winrt::hstring>/,
    "System.Devices.Aep.Category is a boxed String[] property",
  );
});

test("excludes cached or offline WSD endpoints using the AEP IsPresent property", () => {
  assert.match(nativeHelper, /System\.Devices\.Aep\.IsPresent/);
  assert.match(nativeHelper, /PropertyType::Boolean/);
  assert.match(nativeHelper, /presentProperty\.GetBoolean\(\)/);
});


test("uses the documented IInspectable event argument for DeviceWatcher Stopped callbacks", () => {
  const callbackIndentations = ["            ", "        "];
  for (const indentation of callbackIndentations) {
    const correctSignature =
      "watcher.Stopped(\n" + indentation +
      "[state](DeviceWatcher const&, winrt::Windows::Foundation::IInspectable const&)";
    const incorrectSignature =
      "watcher.Stopped(\n" + indentation +
      "[state](DeviceWatcher const&, DeviceWatcherStoppedEventArgs const&)";

    assert.equal(nativeHelper.split(correctSignature).length - 1, 1);
    assert.equal(nativeHelper.split(incorrectSignature).length - 1, 0);
  }
});
test("uses the WSD protocol selector and waits for initial DeviceWatcher enumeration", () => {
  assert.match(nativeHelper, /782232aa-a2f9-4993-971b-aedc551346b0/);
  assert.match(nativeHelper, /DeviceInformation::CreateWatcher/);
  assert.match(nativeHelper, /DeviceInformationKind::AssociationEndpoint/);
  assert.match(nativeHelper, /watcher\.EnumerationCompleted/);
  assert.match(nativeHelper, /state->enumerationComplete \|\| state->stopped/);
  assert.match(nativeHelper, /DeviceWatcherStatus::EnumerationCompleted/);
});

test("includes the official Windows graphics and spooler declarations for capability queries", () => {
  assert.match(nativeHelper, /#include <wingdi\.h>/);
  assert.match(nativeHelper, /#include <winspool\.h>/);
  assert.match(nativeHelper, /#pragma comment\(lib, "winspool\.lib"\)/);
  const libraryListStart = buildScript.indexOf("foreach ($Library in @(");
  const libraryListEnd = buildScript.indexOf(") {", libraryListStart);
  assert.ok(libraryListStart >= 0 && libraryListEnd > libraryListStart);
  const linkedLibraries = buildScript.slice(libraryListStart, libraryListEnd);
  for (const library of ["dnsapi.lib", "windowsapp.lib", "winspool.lib"]) {
    assert.ok(linkedLibraries.includes(`'${library}'`), `links ${library}`);
  }
});

test("queries installed Windows printer capabilities through DeviceCapabilitiesW", () => {
  assert.match(nativeHelper, /OpenPrinterW\(/);
  assert.match(nativeHelper, /GetPrinterW\(/);
  assert.match(nativeHelper, /DeviceCapabilitiesW\(/);
  assert.match(nativeHelper, /DC_COLORDEVICE/);
  assert.match(nativeHelper, /DC_DUPLEX/);
  assert.match(nativeHelper, /DC_COPIES/);
  assert.match(nativeHelper, /DC_PAPERNAMES/);
  assert.match(nativeHelper, /DC_ENUMRESOLUTIONS/);
  assert.match(nativeHelper, /ClosePrinter\(/);
});

test("exposes a dedicated capabilities command that does not print or alter a queue", () => {
  assert.match(nativeHelper, /wcscmp\(argv\[1\], L"--capabilities"\)/);
  assert.match(nativeHelper, /QueryPrinterCapabilities\(/);
  assert.match(nativeHelper, /Base64UrlDecode\(encodedPrinterName\)/);
});

test("rechecks the selected present WSD printer before Windows pairing", () => {
  assert.match(nativeHelper, /device\.Id\(\) != expectedId \|\| !IsPresentWsdPrinter\(device\)/);
  assert.match(nativeHelper, /pairing\.PairAsync\(\)\.get\(\)/);
  assert.match(nativeHelper, /DevicePairingResultStatus::Paired/);
  assert.match(nativeHelper, /DevicePairingResultStatus::PairingCanceled/);
  assert.match(nativeHelper, /DevicePairingResultStatus::NotReadyToPair/);
});


const pairingImplementation = nativeHelper.slice(
  nativeHelper.indexOf("int PairWsdPrinter"),
  nativeHelper.indexOf("struct Discovery;"),
);

test("does not report an incomplete WSD discovery search as a successful empty result", () => {
  assert.match(nativeHelper, /struct WsdDiscoveryResult/);
  assert.match(nativeHelper, /state->timedOut = !signaled && !state->enumerationComplete/);
  assert.match(nativeHelper, /WINDOWS_PRINTER_DISCOVERY_TIMEOUT/);
  assert.match(nativeHelper, /discovery->HasResults\(\)/);
});

test("does not report WSD pairing as not-found when DeviceWatcher enumeration times out", () => {
  assert.match(nativeHelper, /struct WsdPrinterLookupResult/);
  assert.match(nativeHelper, /state->timedOut = !signaled && !state->selected\.has_value\(\) && !state->enumerationComplete/);
  assert.match(nativeHelper, /WSD_PAIR_RESULT\\tTIMEOUT/);
});


const wsdDiscoveryImplementation = nativeHelper.slice(
  nativeHelper.indexOf("WsdDiscoveryResult DiscoverWsdPrinters"),
  nativeHelper.indexOf("WsdPrinterLookupResult FindPresentWsdPrinter"),
);
const wsdPairingLookupImplementation = nativeHelper.slice(
  nativeHelper.indexOf("WsdPrinterLookupResult FindPresentWsdPrinter"),
  nativeHelper.indexOf("int PairWsdPrinter"),
);

test("keeps DeviceWatcher callback state alive independently of temporary stack frames", () => {
  assert.match(nativeHelper, /struct WsdDiscoveryState/);
  assert.match(nativeHelper, /struct WsdLookupState/);

  assert.match(wsdDiscoveryImplementation, /std::make_shared<WsdDiscoveryState>/);
  assert.match(wsdDiscoveryImplementation, /watcher\.Added\(\s*\[state\]/);
  assert.match(wsdDiscoveryImplementation, /watcher\.EnumerationCompleted\(\s*\[state\]/);
  assert.match(wsdDiscoveryImplementation, /watcher\.Stopped\(\s*\[state\]/);

  assert.match(wsdPairingLookupImplementation, /std::make_shared<WsdLookupState>/);
  assert.match(wsdPairingLookupImplementation, /watcher\.Added\(\s*\[state, expectedId\]/);
  assert.match(wsdPairingLookupImplementation, /watcher\.EnumerationCompleted\(\s*\[state\]/);
  assert.match(wsdPairingLookupImplementation, /watcher\.Stopped\(\s*\[state\]/);

  for (const implementation of [wsdDiscoveryImplementation, wsdPairingLookupImplementation]) {
    assert.doesNotMatch(implementation, /watcher\.(?:Added|EnumerationCompleted|Stopped)\(\s*\[&/);
  }
});

test("rechecks a selected network WSD printer with DeviceWatcher instead of snapshot enumeration", () => {
  assert.match(nativeHelper, /WsdPrinterLookupResult FindPresentWsdPrinter/);
  assert.match(pairingImplementation, /FindPresentWsdPrinter\(expectedId/);
  assert.doesNotMatch(pairingImplementation, /FindAllAsync/);
});


test("does not report pending Windows Bonjour resolutions as a completed empty search", () => {
  const dnsSdDiscovery = nativeHelper.slice(
    nativeHelper.indexOf("class Discovery"),
    nativeHelper.indexOf("} // namespace"),
  );
  const main = nativeHelper.slice(nativeHelper.indexOf("int wmain"));

  assert.match(dnsSdDiscovery, /resolveTimedOut_/);
  assert.match(dnsSdDiscovery, /pendingResolves_\s*>\s*0/);
  assert.match(dnsSdDiscovery, /pendingBrowses_\s*>\s*0/);
  assert.match(dnsSdDiscovery, /DnsServiceBrowseCancel\(&cancel\)/);
  assert.match(dnsSdDiscovery, /FinishBrowse\(context\)/);
  assert.match(dnsSdDiscovery, /browseTimedOut_/);
  assert.match(dnsSdDiscovery, /allBrowsesCompleted/);
  assert.match(main, /discovery->TimedOut\(\)/);
  assert.match(main, /WINDOWS_PRINTER_DISCOVERY_TIMEOUT/);
});


test("waits for Windows DNS-SD browse cancellation callbacks before declaring an empty search", () => {
  const dnsSdDiscovery = nativeHelper.slice(
    nativeHelper.indexOf("class Discovery"),
    nativeHelper.indexOf("} // namespace"),
  );

  assert.match(dnsSdDiscovery, /pendingBrowses_/);
  assert.ok(dnsSdDiscovery.includes("FinishBrowse(BrowseContext* context)"));
  assert.ok(dnsSdDiscovery.includes("FinishBrowse(&browseContexts_[index])"));
  assert.match(dnsSdDiscovery, /DnsServiceBrowseCancel\(&cancel\)/);
  assert.match(dnsSdDiscovery, /allBrowsesCompleted/);
  assert.match(dnsSdDiscovery, /browseTimedOut_/);
});


test("freezes DNS-SD results before delayed resolve callbacks can update status", () => {
  const dnsSdDiscovery = nativeHelper.slice(
    nativeHelper.indexOf("class Discovery"),
    nativeHelper.indexOf("} // namespace"),
  );
  const run = dnsSdDiscovery.slice(
    dnsSdDiscovery.indexOf("void Run(DWORD timeoutMs)"),
    dnsSdDiscovery.indexOf("int ExitCode() const"),
  );
  const resolve = dnsSdDiscovery.slice(
    dnsSdDiscovery.indexOf("void OnResolve"),
    dnsSdDiscovery.indexOf("private:"),
  );
  const hasResults = dnsSdDiscovery.slice(
    dnsSdDiscovery.indexOf("bool HasResults()"),
    dnsSdDiscovery.indexOf("void OnBrowse"),
  );

  assert.ok(run.includes("resultsFinalized_ = true"));
  assert.ok(run.includes("hasResults_ = !results_.empty()"));
  assert.ok(resolve.includes("if (!resultsFinalized_)"));
  assert.ok(hasResults.includes("return hasResults_"));
});


test("uses accurate Windows discovery wording for the native helper smoke test", () => {
  assert.match(buildScript, /The Windows printer discovery helper did not start successfully/);
  assert.doesNotMatch(buildScript, /Windows Bonjour discovery helper did not start successfully/);
});


test("initialises the x64 Visual Studio compiler environment for Windows service jobs", () => {
  assert.match(buildScript, /vswhere\.exe/);
  assert.match(buildScript, /Microsoft\.VisualStudio\.Component\.VC\.Tools\.x86\.x64/);
  assert.match(buildScript, /VsDevCmd\.bat/);
  assert.match(buildScript, /-arch=x64 -host_arch=x64/);
  assert.match(buildScript, /SetEnvironmentVariable\(\$Name/);
  assert.match(buildScript, /WindowsSdkDir/);
  assert.match(buildScript, /WindowsSDKVersion/);
  assert.match(buildScript, /cppwinrt\\winrt\\Windows\.Foundation\.h/);
  assert.match(buildScript, /windowsapp\.lib/);
  assert.match(buildScript, /Get-Command "cl\.exe"/);
  assert.doesNotMatch(buildScript, /Run this script from a Visual Studio Developer PowerShell/);
});

test("emits private-safe Windows build-stage markers for diagnostics", () => {
  for (const stage of [
    "windows-host-confirmed",
    "visual-studio-installation-found",
    "developer-command-found",
    "developer-environment-activated",
    "msvc-x64-tools-verified",
    "windows-sdk-locations-resolved",
    "windows-sdk-include-path-configured",
    "windows-sdk-library-dir-verified",
    "windows-sdk-library-path-configured",
    "windows-sdk-headers-verified",
    "windows-sdk-verified",
    "native-compile-started",
    "native-compile-passed",
    "helper-smoke-started",
    "helper-smoke-passed",
  ]) {
    assert.ok(buildScript.includes(`BRIGHTDESK_PRINTING_BUILD_STAGE:${stage}`));
  }
});

test("builds each selected Windows SDK include path as an independent path expression", () => {
  assert.match(buildScript, /\(Join-Path \$SdkInclude "shared"\)/);
  assert.match(buildScript, /\(Join-Path \$SdkInclude "um"\)/);
  assert.match(buildScript, /\(Join-Path \$SdkInclude "ucrt"\)/);
  assert.match(buildScript, /\(Join-Path \$SdkInclude "cppwinrt"\)/);
  assert.match(buildScript, /windows-sdk-include-dir-verified/);
});

test("adds the selected Windows SDK include and x64 library paths after validating them", () => {
  assert.match(buildScript, /Join-Path \$SdkInclude "shared"/);
  assert.match(buildScript, /Join-Path \$SdkInclude "um"/);
  assert.match(buildScript, /Join-Path \$SdkInclude "ucrt"/);
  assert.match(buildScript, /Join-Path \$SdkInclude "cppwinrt"/);
  assert.match(buildScript, /Test-Path -LiteralPath \$RequiredPath -PathType Container/);
  assert.match(buildScript, /\$env:INCLUDE =/);
  assert.match(buildScript, /\$env:LIB =/);
  assert.match(buildScript, /Normalize-PathForComparison \$SdkLibraries/);
});

test("passes the Windows executable output path as one MSVC /Fe argument", () => {
  assert.match(buildScript, /["']\/Fe:\$Output["']/);
  assert.ok(!buildScript.includes('`"/Fe:$Output"'));
  assert.doesNotMatch(buildScript, /["']\/Fe:["']\s*,\s*\$Output/);
});

test("stores temporary Windows compiler objects outside the packaged helper source tree", () => {
  assert.match(buildScript, /\$TempDir\s*=\s*Join-Path/);
  assert.match(buildScript, /\$Object\s*=\s*Join-Path\s+\$TempDir/);
  assert.match(buildScript, /finally\s*\{/);
  assert.match(buildScript, /Remove-Item\s+-LiteralPath\s+\$TempDir\s+-Recurse\s+-Force/);
  assert.doesNotMatch(buildScript, /\$Object\s*=\s*Join-Path\s+\$NativeDir/);
});


test("limits Windows printer queue names by UTF-16 characters, not UTF-8 bytes", () => {
  const capabilityQuery = nativeHelper.slice(
    nativeHelper.indexOf("int QueryPrinterCapabilities"),
    nativeHelper.indexOf("struct WsdDiscoveryResult"),
  );

  assert.match(capabilityQuery, /const std::wstring printerName = Utf8ToWide\(\*decodedName\)/);
  assert.match(capabilityQuery, /printerName\.size\(\)\s*>\s*255/);
  assert.doesNotMatch(capabilityQuery, /decodedName->size\(\)\s*>\s*255/);
});


test("contains unexpected C++ exceptions inside asynchronous native printer callbacks", () => {
  const dnsDiscovery = nativeHelper.slice(
    nativeHelper.indexOf("class Discovery"),
    nativeHelper.indexOf("} // namespace"),
  );
  const wsdDiscovery = nativeHelper.slice(
    nativeHelper.indexOf("WsdDiscoveryResult DiscoverWsdPrinters"),
    nativeHelper.indexOf("WsdPrinterLookupResult FindPresentWsdPrinter"),
  );
  const wsdLookup = nativeHelper.slice(
    nativeHelper.indexOf("WsdPrinterLookupResult FindPresentWsdPrinter"),
    nativeHelper.indexOf("int PairWsdPrinter"),
  );

  assert.match(dnsDiscovery, /void OnBrowse\([\s\S]*?\) noexcept/);
  assert.match(dnsDiscovery, /void OnResolve\([\s\S]*?\) noexcept/);
  assert.match(dnsDiscovery, /catch \(\.\.\.\)/);
  assert.match(wsdDiscovery, /watcher\.Added\([\s\S]*?catch \(\.\.\.\)/);
  assert.match(wsdLookup, /watcher\.Added\([\s\S]*?catch \(\.\.\.\)/);
});
