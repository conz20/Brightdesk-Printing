import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PrintingError } from "./printing-error.mjs";

const execFileAsync = promisify(execFile);
const SUPPORTED_PLATFORMS = new Set(["darwin", "linux"]);

function normalizeIPPService(uri) {
  if (typeof uri !== "string" || uri.trim() === "") return null;

  const normalizedURI = uri.trim();
  let parsed;
  try {
    parsed = new URL(normalizedURI);
  } catch {
    return null;
  }

  if (!["ipp:", "ipps:"].includes(parsed.protocol) || !parsed.hostname) return null;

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
    source: "ipp-dns-sd",
    availability: "discovered",
    canPrint: false,
  };
}

async function runSystemCommand(command, args, options) {
  return execFileAsync(command, args, options);
}

/**
 * Finds network IPP services advertised through DNS-SD on macOS and Linux.
 *
 * Discovery is deliberately separate from printer installation: a discovered
 * service is not a configured print queue and cannot be selected for printing
 * until the operating system exposes a usable queue.
 */
export async function discoverIPPPrinters({
  platform = process.platform,
  runCommand = runSystemCommand,
} = {}) {
  if (!SUPPORTED_PLATFORMS.has(platform)) {
    throw new PrintingError(
      "PRINTER_DISCOVERY_UNSUPPORTED",
      `IPP DNS-SD discovery is not implemented for platform "${platform}".`,
    );
  }

  let result;
  try {
    result = await runCommand(
      "ippfind",
      ["-T", "5", "_ipp._tcp", "_ipps._tcp"],
      { timeout: 7000, maxBuffer: 1048576, windowsHide: true },
    );
  } catch (cause) {
    if (cause?.code === "ENOENT") {
      throw new PrintingError(
        "PRINTER_DISCOVERY_UNAVAILABLE",
        "The IPP discovery utility is not available on this computer.",
        { cause },
      );
    }

    // ippfind can return exit code 1 when one requested service type has no match.
    // Preserve any results already written to stdout by the other service type.
    if (cause?.code === 1) {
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
    const printer = normalizeIPPService(line);
    if (printer) discovered.set(printer.id, printer);
  }

  return [...discovered.values()];
}
