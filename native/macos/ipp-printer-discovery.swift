import Foundation
import Darwin

/// Uses Apple's Bonjour APIs to find local IPP/IPPS printer services.
///
/// This helper only discovers advertised services. It never adds a queue,
/// installs a driver, connects to a printer, or sends document data.
final class IPPServiceBrowser: NSObject, NetServiceBrowserDelegate, NetServiceDelegate {
    private let timeout: TimeInterval
    private var browsers: [NetServiceBrowser] = []
    private var services: [ObjectIdentifier: NetService] = [:]
    private var uriByService: [ObjectIdentifier: String] = [:]
    private var results = Set<String>()
    private var searchErrors: [String] = []

    init(timeout: TimeInterval) {
        self.timeout = timeout
    }

    func run() {
        for serviceType in ["_ipp._tcp.", "_ipps._tcp."] {
            let browser = NetServiceBrowser()
            browser.delegate = self
            browsers.append(browser)
            browser.searchForServices(ofType: serviceType, inDomain: "local.")
        }

        RunLoop.current.run(until: Date().addingTimeInterval(timeout))

        browsers.forEach { $0.stop() }
        services.values.forEach { $0.stop() }

        if results.isEmpty && !searchErrors.isEmpty {
            fputs("Bonjour printer discovery failed: \(searchErrors.joined(separator: "; "))\n", stderr)
            exit(EXIT_FAILURE)
        }

        for uri in results.sorted() {
            print(uri)
        }
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        let key = ObjectIdentifier(service)
        services[key] = service
        service.delegate = self
        service.resolve(withTimeout: min(timeout, 3.0))
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didRemove service: NetService, moreComing: Bool) {
        let key = ObjectIdentifier(service)
        if let uri = uriByService.removeValue(forKey: key) {
            results.remove(uri)
        }
        services.removeValue(forKey: key)
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didNotSearch errorDict: [String: NSNumber]) {
        let code = errorDict[NetService.errorCode]?.stringValue ?? "unknown"
        searchErrors.append("service browse error \(code)")
    }

    func netServiceDidResolveAddress(_ sender: NetService) {
        let host = (sender.hostName ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "."))
        guard !host.isEmpty, (1...65535).contains(sender.port) else { return }

        guard
            let recordData = sender.txtRecordData(),
            let txt = try? NetService.dictionary(fromTXTRecord: recordData),
            let resourceData = txt["rp"],
            let resourcePath = String(data: resourceData, encoding: .utf8),
            !resourcePath.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else {
            return
        }

        let scheme = sender.type.lowercased().hasPrefix("_ipps.") ? "ipps" : "ipp"
        var components = URLComponents()
        components.scheme = scheme
        components.host = host
        components.port = sender.port
        let cleanPath = resourcePath.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        components.path = "/" + cleanPath

        guard let uri = components.url?.absoluteString else { return }
        let key = ObjectIdentifier(sender)
        uriByService[key] = uri
        results.insert(uri)
    }

    func netService(_ sender: NetService, didNotResolve errorDict: [String: NSNumber]) {
        services.removeValue(forKey: ObjectIdentifier(sender))
    }
}

if CommandLine.arguments.contains("--version") {
    print("brightdesk-ipp-discovery 0.1.0")
    exit(EXIT_SUCCESS)
}

let arguments = CommandLine.arguments
let timeoutIndex = arguments.firstIndex(of: "--timeout")
let requestedTimeout = timeoutIndex.flatMap { index in
    arguments.indices.contains(index + 1) ? Double(arguments[index + 1]) : nil
} ?? 5.0
let timeout = min(max(requestedTimeout, 1.0), 10.0)

IPPServiceBrowser(timeout: timeout).run()
