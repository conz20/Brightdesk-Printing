import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { PrintingError } from "./printing-error.mjs";

const execFileAsync = promisify(execFile);
const SUPPORTED_PLATFORMS = new Set(["darwin", "linux", "win32"]);
const MACOS_BONJOUR_HELPER = fileURLToPath(
  new URL("../native/macos/brightdesk-ipp-discovery", import.meta.url),
);
const WINDOWS_BONJOUR_HELPER = fileURLToPath(
  new URL("../native/windows/brightdesk-ipp-discovery.exe", import.meta.url),
);

function normalizePrinterService(uri) {
  if (typeof uri !== "string" || uri.trim() === "") return null;

  const normalizedURI = uri.trim();
  let parsed;
  try {
    parsed = new URL(normalizedURI);
  } catch {
    return null;
  }

  if (!["ipp:", "ipps:", "lpd:"].includes(parsed.protocol) || !parsed.hostname) return null;

  const authority = normalizedURI.match(/^[a-z][a-z0-9+.-]*:\/\/([^/:?#]+)/i)?.[1] ?? parsed.hostname;
  let displayName;
  try {
    displayName = decodeURIComponent(authority)
      .replace(/\.local\.?$/i, "")
      .replaceAll("-", " ")
      .trim();
  } catch {
    displayName = parsed.hostname;
  }

  return {
    id: normalizedURI,
    displayName: displayName || "Network printer",
    uri: normalizedURI,
    source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  };
}

async function runSystemCommand(command, args, options) {
  return execFileAsync(command, args, options);
}

function getDiscoveryCommand(platform) {
  if (platform === "darwin") {
    return {
      command: MACOS_BONJOUR_HELPER,
      args: ["--timeout", "10"],
    };
  }

  if (platform === "win32") {
    return {
      command: WINDOWS_BONJOUR_HELPER,
      args: ["--timeout", "5"],
    };
  }

  return {
    command: "ippfind",
    args: ["-T", "5", "_ipp._tcp", "_ipps._tcp", "_printer._tcp"],
  };
}

/**
 * Finds IPP/IPPS and legacy LPD services advertised through DNS-SD on macOS, Windows and Linux.
 *
 * macOS and Windows use small helpers built against each platform's native
 * Bonjour/DNS-SD APIs. Linux uses CUPS' ippfind utility. Discovery never installs
 * a queue or driver.
 * A discovered service remains non-printable until the OS exposes a usable queue.
 */
export async function discoverNetworkPrinterServices({
  platform = process.platform,
  runCommand = runSystemCommand,
} = {}) {
  if (!SUPPORTED_PLATFORMS.has(platform)) {
    throw new PrintingError(
      "PRINTER_DISCOVERY_UNSUPPORTED",
      `Network printer DNS-SD discovery is not implemented for platform "${platform}".`,
    );
  }

  const { command, args } = getDiscoveryCommand(platform);
  let result;
  try {
    result = await runCommand(command, args, {
      timeout: 15000,
      maxBuffer: 1048576,
      windowsHide: true,
    });
  } catch (cause) {
    if (cause?.code === "ENOENT") {
      if (platform === "linux") {
        throw new PrintingError(
          "PRINTER_DISCOVERY_UNAVAILABLE",
          "CUPS ippfind is not installed or available. You can still use configured printers; open your Linux printer settings to add a device, then refresh Brightdesk.",
          { cause },
        );
      }

      const utility = platform === "darwin"
        ? "Brightdesk's bundled macOS Bonjour helper"
        : "Brightdesk's bundled Windows Bonjour helper";
      throw new PrintingError(
        "PRINTER_DISCOVERY_UNAVAILABLE",
        `${utility} is not available. Rebuild or repair the Brightdesk Printing component, then try again.`,
        { cause },
      );
    }

    if (platform === "win32" && String(cause?.stderr ?? "").includes("WINDOWS_PRINTER_DISCOVERY_FAILED")) {
      throw new PrintingError(
        "PRINTER_DISCOVERY_FAILED",
        "Windows could not complete network printer service discovery. Check that the computer is connected to the network and that local network discovery is allowed.",
        { cause },
      );
    }

    if (platform === "darwin" && String(cause?.stderr ?? "").includes("LOCAL_NETWORK_ACCESS_DENIED")) {
      throw new PrintingError(
        "PRINTER_DISCOVERY_PERMISSION_REQUIRED",
        "Allow Brightdesk to discover printers on your local network in System Settings > Privacy & Security > Local Network, then try again.",
        { cause },
      );
    }

    // ippfind may exit 1 when one service type has no matches. Keep results
    // already returned for the other service types rather than discarding them.
    if (platform === "linux" && cause?.code === 1) {
      result = { stdout: cause.stdout ?? "" };
    } else {
      throw new PrintingError(
        "PRINTER_DISCOVERY_FAILED",
        "Network printer discovery could not be completed.",
        { cause },
      );
    }
  }

  const discovered = new Map();
  for (const line of String(result?.stdout ?? "").split(/\r?\n/)) {
    const printer = normalizePrinterService(line);
    if (printer) discovered.set(printer.id, printer);
  }

  return [...discovered.values()];
}

// Retain the original export name for early adopters of the draft package.
export const discoverIPPPrinters = discoverNetworkPrinterServices;
