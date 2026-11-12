#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <windns.h>

#include <algorithm>
#include <array>
#include <cctype>
#include <chrono>
#include <cstdlib>
#include <cwchar>
#include <condition_variable>
#include <cstdint>
#include <iostream>
#include <memory>
#include <mutex>
#include <set>
#include <string>
#include <vector>
#include <utility>

#pragma comment(lib, "dnsapi.lib")

namespace {

std::string WideToUtf8(const std::wstring& value) {
    if (value.empty()) return {};
    const int length = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS,
        value.data(), static_cast<int>(value.size()), nullptr, 0, nullptr, nullptr);
    if (length <= 0) return {};
    std::string output(static_cast<size_t>(length), '\0');
    if (WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value.data(),
        static_cast<int>(value.size()), output.data(), length, nullptr, nullptr) != length) {
        return {};
    }
    return output;
}

std::string EscapePath(const std::wstring& path) {
    const std::string utf8 = WideToUtf8(path);
    static constexpr char HEX[] = "0123456789ABCDEF";
    std::string output;
    output.reserve(utf8.size());
    for (unsigned char value : utf8) {
        const bool safe =
            (value >= 'a' && value <= 'z') ||
            (value >= 'A' && value <= 'Z') ||
            (value >= '0' && value <= '9') ||
            value == '/' || value == '-' || value == '.' || value == '_' || value == '~' ||
            value == '!' || value == '$' || value == '&' || value == '\'' || value == '(' ||
            value == ')' || value == '*' || value == '+' || value == ',' || value == ';' ||
            value == '=' || value == ':' || value == '@';
        if (safe) {
            output.push_back(static_cast<char>(value));
        } else {
            output.push_back('%');
            output.push_back(HEX[value >> 4]);
            output.push_back(HEX[value & 0x0F]);
        }
    }
    return output;
}

struct Discovery;

struct BrowseContext {
    Discovery* owner = nullptr;
    std::string scheme;
};

struct ResolveContext {
    Discovery* owner = nullptr;
    std::wstring serviceName;
    std::string scheme;
    DNS_SERVICE_CANCEL cancel{};
};

class Discovery {
public:
    void Run(DWORD timeoutMs) {
        browseContexts_[0] = { this, "ipp" };
        browseContexts_[1] = { this, "ipps" };
        browseContexts_[2] = { this, "lpd" };

        const std::array<std::wstring, 3> queryNames = {
            L"_ipp._tcp.local",
            L"_ipps._tcp.local",
            L"_printer._tcp.local"
        };

        for (size_t index = 0; index < queryNames.size(); ++index) {
            DNS_SERVICE_BROWSE_REQUEST request{};
            request.Version = DNS_QUERY_REQUEST_VERSION1;
            request.InterfaceIndex = 0;
            request.QueryName = const_cast<PWSTR>(queryNames[index].c_str());
            request.pBrowseCallback = &Discovery::BrowseCallback;
            request.pQueryContext = &browseContexts_[index];

            const DNS_STATUS status = DnsServiceBrowse(&request, &browseCancels_[index]);
            if (status != DNS_REQUEST_PENDING) {
                AddError(L"DnsServiceBrowse failed with status " + std::to_wstring(status));
            }
        }

        Sleep(timeoutMs);

        for (auto& cancel : browseCancels_) {
            if (cancel.reserved != nullptr) {
                DnsServiceBrowseCancel(&cancel);
            }
        }

        {
            std::unique_lock<std::mutex> lock(mutex_);
            resolveCompleted_.wait_for(lock, std::chrono::seconds(2), [this] {
                return pendingResolves_ == 0;
            });
        }

        std::vector<std::string> output;
        std::vector<std::wstring> errors;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            output.assign(results_.begin(), results_.end());
            errors = errors_;
        }

        if (output.empty() && !errors.empty()) {
            std::wcerr << L"WINDOWS_PRINTER_DISCOVERY_FAILED: ";
            for (size_t index = 0; index < errors.size(); ++index) {
                if (index) std::wcerr << L"; ";
                std::wcerr << errors[index];
            }
            std::wcerr << std::endl;
            exitCode_ = 1;
            return;
        }

        for (const auto& uri : output) {
            std::cout << uri << '\n';
        }
    }

    int ExitCode() const { return exitCode_; }

    void OnBrowse(DWORD status, const BrowseContext* context, PDNS_RECORD records) {
        if (status == ERROR_SUCCESS && records != nullptr) {
            for (PDNS_RECORD record = records; record != nullptr; record = record->pNext) {
                if (record->wType != DNS_TYPE_PTR) continue;
                const wchar_t* instance = record->Data.PTR.pNameHost;
                if (instance == nullptr || *instance == L'\0') continue;
                Resolve(instance, context->scheme);
            }
        } else if (status != ERROR_SUCCESS && status != ERROR_CANCELLED) {
            AddError(L"Bonjour browse callback returned status " + std::to_wstring(status));
        }

        if (records != nullptr) {
            DnsRecordListFree(records, DnsFreeRecordList);
        }
    }

    void OnResolve(DWORD status, ResolveContext* context, PDNS_SERVICE_INSTANCE instance) {
        if (status == ERROR_SUCCESS && instance != nullptr &&
            instance->pszHostName != nullptr && instance->wPort > 0) {
            std::wstring resourcePath;
            for (DWORD index = 0; index < instance->dwPropertyCount; ++index) {
                if (instance->keys == nullptr || instance->values == nullptr ||
                    instance->keys[index] == nullptr || instance->values[index] == nullptr) {
                    continue;
                }
                if (_wcsicmp(instance->keys[index], L"rp") == 0) {
                    resourcePath = instance->values[index];
                    break;
                }
            }

            if (resourcePath.empty() && context->scheme == "lpd") {
                // CUPS' LPD discovery uses "/" when the TXT record omits rp.
                resourcePath = L"/";
            }

            if (!resourcePath.empty()) {
                std::wstring host(instance->pszHostName);
                while (!host.empty() && host.back() == L'.') host.pop_back();
                std::string hostUtf8 = WideToUtf8(host);
                std::string escapedPath = EscapePath(resourcePath);
                if (!hostUtf8.empty() && !escapedPath.empty()) {
                    std::string uri = context->scheme + "://" + hostUtf8 + ":" +
                        std::to_string(instance->wPort);
                    if (escapedPath.front() != '/') uri.push_back('/');
                    uri += escapedPath;
                    std::lock_guard<std::mutex> lock(mutex_);
                    results_.insert(std::move(uri));
                }
            }
        } else if (status != ERROR_SUCCESS && status != ERROR_CANCELLED) {
            AddError(L"Bonjour service resolve returned status " + std::to_wstring(status));
        }

        if (instance != nullptr) {
            DnsServiceFreeInstance(instance);
        }

        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (pendingResolves_ > 0) --pendingResolves_;
        }
        resolveCompleted_.notify_all();
    }

private:
    static VOID WINAPI BrowseCallback(DWORD status, PVOID queryContext, PDNS_RECORD records) {
        auto* context = static_cast<BrowseContext*>(queryContext);
        if (context != nullptr && context->owner != nullptr) {
            context->owner->OnBrowse(status, context, records);
        } else if (records != nullptr) {
            DnsRecordListFree(records, DnsFreeRecordList);
        }
    }

    static VOID WINAPI ResolveCallback(DWORD status, PVOID queryContext, PDNS_SERVICE_INSTANCE instance) {
        auto* context = static_cast<ResolveContext*>(queryContext);
        if (context != nullptr && context->owner != nullptr) {
            context->owner->OnResolve(status, context, instance);
        } else if (instance != nullptr) {
            DnsServiceFreeInstance(instance);
        }
    }

    void Resolve(const std::wstring& serviceName, const std::string& scheme) {
        auto context = std::make_unique<ResolveContext>();
        context->owner = this;
        context->serviceName = serviceName;
        context->scheme = scheme;
        ResolveContext* rawContext = context.get();

        {
            std::lock_guard<std::mutex> lock(mutex_);
            resolveContexts_.push_back(std::move(context));
            ++pendingResolves_;
        }

        DNS_SERVICE_RESOLVE_REQUEST request{};
        request.Version = DNS_QUERY_REQUEST_VERSION1;
        request.InterfaceIndex = 0;
        request.QueryName = const_cast<PWSTR>(rawContext->serviceName.c_str());
        request.pResolveCompletionCallback = &Discovery::ResolveCallback;
        request.pQueryContext = rawContext;

        const DNS_STATUS status = DnsServiceResolve(&request, &rawContext->cancel);
        if (status != DNS_REQUEST_PENDING) {
            AddError(L"DnsServiceResolve failed with status " + std::to_wstring(status));
            {
                std::lock_guard<std::mutex> lock(mutex_);
                if (pendingResolves_ > 0) --pendingResolves_;
            }
            resolveCompleted_.notify_all();
        }
    }

    void AddError(const std::wstring& message) {
        std::lock_guard<std::mutex> lock(mutex_);
        errors_.push_back(message);
    }

    std::array<BrowseContext, 3> browseContexts_{};
    std::array<DNS_SERVICE_CANCEL, 2> browseCancels_{};
    std::vector<std::unique_ptr<ResolveContext>> resolveContexts_;
    std::mutex mutex_;
    std::condition_variable resolveCompleted_;
    size_t pendingResolves_ = 0;
    std::set<std::string> results_;
    std::vector<std::wstring> errors_;
    int exitCode_ = 0;
};

} // namespace

int wmain(int argc, wchar_t** argv) {
    if (argc >= 2 && wcscmp(argv[1], L"--version") == 0) {
        std::wcout << L"brightdesk-ipp-discovery 0.1.0" << std::endl;
        return 0;
    }

    DWORD timeoutMs = 5000;
    for (int index = 1; index + 1 < argc; ++index) {
        if (wcscmp(argv[index], L"--timeout") == 0) {
            try {
                timeoutMs = static_cast<DWORD>(std::stoul(argv[index + 1]) * 1000UL);
            } catch (...) {
                timeoutMs = 5000;
            }
            break;
        }
    }
    timeoutMs = (std::max<DWORD>)(1000, (std::min<DWORD>)(timeoutMs, 30000));

    // The process remains alive while WinDNS invokes its asynchronous callbacks.
    auto* discovery = new Discovery();
    discovery->Run(timeoutMs);
    return discovery->ExitCode();
}
