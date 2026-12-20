// Discord Status helper for Windows.
//
// A web page cannot talk to the Discord app, and Spotify's window is one, so this small background
// program passes the status on. The extension decides everything that is shown. It talks to the helper
// over http://127.0.0.1:47923 (or the next two ports if that one is taken). Only Spotify's own page, in
// the same Windows session, is answered. Nothing goes over the internet, and no sign-in is involved.
//
// Processes: "--background" is a guardian that starts "--worker" again if it ever dies. Run without
// arguments it installs itself for the current user.

#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <tlhelp32.h>

#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstring>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "discord.hpp"
#include "handle.hpp"
#include "json.hpp"
#include "version.h"

namespace {

constexpr unsigned short kPort = 47923;
constexpr unsigned short kPorts = 3;
constexpr std::size_t kMaxBody = 8192;
constexpr char kOrigin[] = "https://xpui.app.spotify.com";
// The extension asks for the status every few seconds, or once a minute while Spotify is minimized.
constexpr ULONGLONG kLease = 180000;

constexpr wchar_t kName[] = L"Discord Status";
constexpr wchar_t kExe[] = L"DiscordStatus.exe";
constexpr wchar_t kMutex[] = L"Local\\SpotifyDiscordStatus.Helper";
constexpr wchar_t kQuitEvent[] = L"Local\\SpotifyDiscordStatus.Quit";
constexpr wchar_t kRunKey[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
constexpr wchar_t kRunValue[] = L"SpotifyDiscordStatus";
constexpr wchar_t kUninstallKey[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SpotifyDiscordStatus";

/* ---------- small helpers ---------- */

std::wstring takeString(LPWSTR text) {
    std::wstring copy = text ? text : L"";
    CoTaskMemFree(text);
    return copy;
}

std::wstring ownPath() {
    std::wstring path(32768, L'\0');
    path.resize(GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size())));
    return path;
}

bool launch(const std::wstring& exe, const std::wstring& arguments, PROCESS_INFORMATION* info = nullptr,
            bool inherit = false) {
    std::wstring command = L"\"" + exe + L"\" " + arguments;
    STARTUPINFOW startup{};
    startup.cb = sizeof startup;
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, inherit, CREATE_NO_WINDOW, nullptr,
                        nullptr, &startup, &process))
        return false;
    CloseHandle(process.hThread);
    if (info) *info = process;
    else CloseHandle(process.hProcess);
    return true;
}

ULONGLONG startTime(DWORD pid) {
    Handle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
    FILETIME created{}, exited, kernel, user;
    if (!process || !GetProcessTimes(process.get(), &created, &exited, &kernel, &user)) return 0;
    return static_cast<ULONGLONG>(created.dwHighDateTime) << 32 | created.dwLowDateTime;
}

// Spotify is a family of processes with one name. Given any of them, finds the one that started the rest.
DWORD firstOfFamily(DWORD pid) {
    Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    if (!snapshot) return pid;
    std::map<DWORD, PROCESSENTRY32W> all;
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof entry;
    for (BOOL more = Process32FirstW(snapshot.get(), &entry); more; more = Process32NextW(snapshot.get(), &entry))
        all[entry.th32ProcessID] = entry;
    if (!all.count(pid)) return pid;
    for (int depth = 0; depth < 32; ++depth) {
        const auto parent = all.find(all[pid].th32ParentProcessID);
        if (parent == all.end() || parent->first == pid ||
            _wcsicmp(parent->second.szExeFile, all[pid].szExeFile) != 0 ||
            startTime(parent->first) > startTime(pid))  // Windows reuses process numbers
            break;
        pid = parent->first;
    }
    return pid;
}

/* ---------- what is shown ---------- */

// Takes the status away when Spotify closes or the extension goes silent.
class Status {
public:
    void show(const std::string& client, const std::string& activity, DWORD caller) {
        std::lock_guard lock(mutex_);
        if (caller != caller_ || !spotify_) {
            const DWORD first = firstOfFamily(caller);
            spotify_.reset(OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, first));
            pid_ = first;
            caller_ = caller;
        }
        heard_ = GetTickCount64();
        discord.show(client, activity, pid_);
    }

    void heard() { heard_ = GetTickCount64(); }

    void tick() {
        std::lock_guard lock(mutex_);
        const bool closed = spotify_ && WaitForSingleObject(spotify_.get(), 0) == WAIT_OBJECT_0;
        if (closed) spotify_.reset();
        if ((closed || GetTickCount64() - heard_ > kLease) && discord.active()) discord.show("", "", 0);
    }

    Discord discord;

private:
    std::mutex mutex_;
    std::atomic<ULONGLONG> heard_{0};
    Handle spotify_;
    DWORD caller_ = 0, pid_ = 0;
};

/* ---------- local connection to the extension ---------- */

class Server {
public:
    explicit Server(Status& status) : status_(status) {}
    ~Server() {
        stopping_ = true;
        if (listener_ != INVALID_SOCKET) closesocket(listener_);
        for (std::thread& thread : threads_) thread.join();
    }

    bool start() {
        for (port_ = kPort; port_ < kPort + kPorts; ++port_)
            if (listen()) break;
        if (listener_ == INVALID_SOCKET) return false;
        // Browsers open connections ahead of time and leave them idle, so one must not hold up the rest.
        for (int i = 0; i < 4; ++i) threads_.emplace_back([this] {
            while (!stopping_) {
                const SOCKET client = accept(listener_, nullptr, nullptr);
                if (client == INVALID_SOCKET) {
                    if (!stopping_) Sleep(50);
                    continue;
                }
                serve(client);
                // Letting the other side hang up first keeps the port free for a quick restart.
                char rest[256];
                const ULONGLONG deadline = GetTickCount64() + 1000;
                while (recv(client, rest, sizeof rest, 0) > 0 && GetTickCount64() < deadline) {}
                closesocket(client);
            }
        });
        return true;
    }

private:
    bool listen() {
        listener_ = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
        if (listener_ == INVALID_SOCKET) return false;
        const BOOL exclusive = TRUE;
        setsockopt(listener_, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, reinterpret_cast<const char*>(&exclusive),
                   sizeof exclusive);
        sockaddr_in address{};
        address.sin_family = AF_INET;
        address.sin_port = htons(port_);
        address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        if (!bind(listener_, reinterpret_cast<sockaddr*>(&address), sizeof address) && !::listen(listener_, 16))
            return true;
        closesocket(listener_);
        listener_ = INVALID_SOCKET;
        return false;
    }

    // Ports are shared by everyone signed in to the PC, so ask Windows whose connection this is.
    static DWORD callerOf(SOCKET client) {
        sockaddr_in here{}, there{};
        int size = sizeof here;
        if (getsockname(client, reinterpret_cast<sockaddr*>(&here), &size)) return 0;
        size = sizeof there;
        if (getpeername(client, reinterpret_cast<sockaddr*>(&there), &size)) return 0;
        std::vector<BYTE> buffer(65536);
        DWORD bytes = static_cast<DWORD>(buffer.size());
        DWORD result;
        while ((result = GetExtendedTcpTable(buffer.data(), &bytes, FALSE, AF_INET, TCP_TABLE_OWNER_PID_CONNECTIONS,
                                             0)) == ERROR_INSUFFICIENT_BUFFER)
            buffer.resize(bytes += 4096);
        if (result != NO_ERROR) return 0;
        const auto* table = reinterpret_cast<const MIB_TCPTABLE_OWNER_PID*>(buffer.data());
        for (DWORD i = 0; i < table->dwNumEntries; ++i) {
            const MIB_TCPROW_OWNER_PID& row = table->table[i];
            if (row.dwLocalAddr == there.sin_addr.s_addr && static_cast<u_short>(row.dwLocalPort) == there.sin_port &&
                row.dwRemoteAddr == here.sin_addr.s_addr && static_cast<u_short>(row.dwRemotePort) == here.sin_port)
                return inThisSession(row.dwOwningPid) ? row.dwOwningPid : 0;
        }
        return 0;
    }

    static std::string header(const std::string& request, const char* name) {
        const std::size_t length = std::strlen(name);
        for (std::size_t at = request.find("\r\n"); at != std::string::npos; at = request.find("\r\n", at)) {
            at += 2;
            if (_strnicmp(request.c_str() + at, name, length) == 0 && request[at + length] == ':') {
                std::size_t from = at + length + 1;
                while (request[from] == ' ') ++from;
                return request.substr(from, request.find("\r\n", from) - from);
            }
        }
        return {};
    }

    void serve(SOCKET client) {
        const DWORD timeout = 1000;
        setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&timeout), sizeof timeout);
        setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<const char*>(&timeout), sizeof timeout);
        std::string request;
        char chunk[4096];
        const ULONGLONG deadline = GetTickCount64() + 1500;
        const auto more = [&] {
            const int got = recv(client, chunk, sizeof chunk, 0);
            if (got <= 0 || request.size() + got > 16384 + kMaxBody || GetTickCount64() > deadline) return false;
            request.append(chunk, got);
            return true;
        };
        std::size_t split;
        while ((split = request.find("\r\n\r\n")) == std::string::npos)
            if (!more()) return;
        std::string body = request.substr(split + 4);
        request.resize(split + 2);

        // Other websites and other host names (DNS rebinding) get nothing.
        const std::string host = "127.0.0.1:" + std::to_string(port_);
        const bool known = header(request, "Origin") == kOrigin && header(request, "Host") == host;
        const DWORD caller = known ? callerOf(client) : 0;
        if (!caller) return reply(client, "403 Forbidden", "{\"error\":\"forbidden\"}", false);

        const std::string line = request.substr(0, request.find("\r\n"));
        if (line.rfind("OPTIONS ", 0) == 0) return reply(client, "204 No Content", "", true);
        if (line.rfind("GET /v1/status ", 0) == 0) {
            status_.heard();
            return reply(client, "200 OK", status(), true);
        }
        // The body is the activity as Discord takes it. Without one, nothing is shown any more.
        constexpr char route[] = "POST /v1/activity?app=";
        if (line.rfind(route, 0) == 0) {
            const std::size_t from = sizeof route - 1, length = line.find(' ', from) - from;
            const std::string app = line.substr(from, length);
            const std::string size = header(request, "Content-Length");
            const std::size_t expected = size.empty() ? 0 : std::strtoul(size.c_str(), nullptr, 10);
            if (expected > kMaxBody) return reply(client, "413 Content Too Large", "{\"error\":\"too long\"}", true);
            request.clear();
            std::swap(request, body);
            while (request.size() < expected)
                if (!more()) return;
            request.resize(expected);
            if (app.size() < 15 || app.size() > 24 || app.find_first_not_of("0123456789") != std::string::npos)
                return reply(client, "400 Bad Request", "{\"error\":\"app must be a Discord application ID\"}", true);
            if (!request.empty() && !json::isObject(request))
                return reply(client, "400 Bad Request", "{\"error\":\"not a JSON object\"}", true);
            status_.show(app, request, caller);
            return reply(client, "200 OK", status(), true);
        }
        reply(client, "404 Not Found", "{\"error\":\"not found\"}", true);
    }

    std::string status() {
        constexpr const char* names[] = {"idle", "missing", "refused", "connected"};
        Discord& discord = status_.discord;
        return std::string("{\"app\":\"discord-status\",\"version\":\"" DS_VERSION "\",\"discord\":\"") +
               names[discord.state] + "\",\"active\":" + (discord.active() ? "true" : "false") +
               ",\"rejected\":" + (discord.rejected ? "true" : "false") + "}";
    }

    static void reply(SOCKET client, const char* code, const std::string& body, bool allowed) {
        std::string text = std::string("HTTP/1.1 ") + code + "\r\nConnection: close\r\nCache-Control: no-store\r\n" +
                           "Content-Type: application/json\r\nContent-Length: " + std::to_string(body.size()) + "\r\n";
        if (allowed)
            text += std::string("Vary: Origin\r\nAccess-Control-Allow-Origin: ") + kOrigin +
                    "\r\nAccess-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Private-Network: true\r\n";
        text += "\r\n" + body;
        for (std::size_t sent = 0; sent < text.size();) {
            const int now = send(client, text.data() + sent, static_cast<int>(text.size() - sent), 0);
            if (now <= 0) return;
            sent += now;
        }
    }

    Status& status_;
    std::atomic<SOCKET> listener_{INVALID_SOCKET};
    std::atomic<bool> stopping_{false};
    unsigned short port_ = kPort;
    std::vector<std::thread> threads_;
};

/* ---------- process roles ---------- */

int runWorker(DWORD guardianPid) {
    WSADATA winsock;
    if (WSAStartup(MAKEWORD(2, 2), &winsock)) return 1;
    Handle guardian(OpenProcess(SYNCHRONIZE, FALSE, guardianPid));
    Handle quit(CreateEventW(nullptr, TRUE, FALSE, kQuitEvent));
    if (!guardian || !quit) return 1;
    {
        Status status;
        Server server(status);
        if (!server.start()) return 2;
        HANDLE events[] = {quit.get(), guardian.get()};
        while (WaitForMultipleObjects(2, events, FALSE, 2000) == WAIT_TIMEOUT) status.tick();
    }
    WSACleanup();
    return 0;
}

int runGuardian() {
    Handle mutex(CreateMutexW(nullptr, TRUE, kMutex));
    if (!mutex || GetLastError() == ERROR_ALREADY_EXISTS) return 0;
    Handle quit(CreateEventW(nullptr, TRUE, FALSE, kQuitEvent));
    if (!quit) return 1;
    DWORD pause = 1000;
    while (WaitForSingleObject(quit.get(), 0) != WAIT_OBJECT_0) {
        PROCESS_INFORMATION info{};
        const ULONGLONG started = GetTickCount64();
        if (launch(ownPath(), L"--worker " + std::to_wstring(GetCurrentProcessId()), &info)) {
            WaitForSingleObject(info.hProcess, INFINITE);
            CloseHandle(info.hProcess);
        }
        pause = GetTickCount64() - started > 60000 ? 1000 : std::min<DWORD>(pause * 2, 60000);
        if (WaitForSingleObject(quit.get(), pause) == WAIT_OBJECT_0) break;
    }
    return 0;
}

// Asks a running copy to stop and waits until it is gone.
bool stopRunning() {
    Handle quit(OpenEventW(EVENT_MODIFY_STATE, FALSE, kQuitEvent));
    if (!quit) return true;
    SetEvent(quit.get());
    for (int i = 0; i < 100; ++i) {
        Handle mutex(OpenMutexW(SYNCHRONIZE, FALSE, kMutex));
        if (!mutex) return true;
        Sleep(100);
    }
    return false;
}

std::wstring installFolder() {
    LPWSTR path = nullptr;
    if (FAILED(SHGetKnownFolderPath(FOLDERID_UserProgramFiles, KF_FLAG_CREATE, nullptr, &path))) {
        CoTaskMemFree(path);
        return {};
    }
    return takeString(path) + L"\\Discord Status";
}

bool setText(const wchar_t* key, const wchar_t* name, const std::wstring& value) {
    return RegSetKeyValueW(HKEY_CURRENT_USER, key, name, REG_SZ, value.c_str(),
                           static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t))) == ERROR_SUCCESS;
}

int say(bool quiet, const std::wstring& text, UINT icon) {
    if (!quiet) MessageBoxW(nullptr, text.c_str(), kName, MB_OK | MB_SETFOREGROUND | icon);
    return icon == MB_ICONERROR ? 1 : 0;
}

int install(bool quiet) {
    const std::wstring folder = installFolder(), target = folder + L"\\" + kExe;
    if (folder.empty()) return say(quiet, L"Windows did not give a folder to install to.", MB_ICONERROR);
    if (!stopRunning())
        return say(quiet, L"The copy that is running did not close. Restart the PC and try again.", MB_ICONERROR);
    CreateDirectoryW(folder.c_str(), nullptr);
    if (_wcsicmp(ownPath().c_str(), target.c_str()) != 0) {
        BOOL copied = FALSE;
        // The old worker can need a moment to let go of the file.
        for (int i = 0; i < 20 && !(copied = CopyFileW(ownPath().c_str(), target.c_str(), FALSE)); ++i) Sleep(100);
        if (!copied) return say(quiet, L"Could not copy the helper to:\n" + target, MB_ICONERROR);
        // The copy must not carry the "downloaded from the internet" mark into startup.
        DeleteFileW((target + L":Zone.Identifier").c_str());
    }
    const DWORD one = 1;
    const bool registered = setText(kRunKey, kRunValue, L"\"" + target + L"\" --background") &&
                            setText(kUninstallKey, L"DisplayName", L"Discord Status for Spotify (helper)") &&
                            setText(kUninstallKey, L"DisplayVersion", L"" DS_VERSION) &&
                            setText(kUninstallKey, L"Publisher", L"Pops") &&
                            setText(kUninstallKey, L"DisplayIcon", target) &&
                            setText(kUninstallKey, L"InstallLocation", folder) &&
                            setText(kUninstallKey, L"UninstallString", L"\"" + target + L"\" --uninstall");
    RegSetKeyValueW(HKEY_CURRENT_USER, kUninstallKey, L"NoModify", REG_DWORD, &one, sizeof one);
    RegSetKeyValueW(HKEY_CURRENT_USER, kUninstallKey, L"NoRepair", REG_DWORD, &one, sizeof one);
    if (!registered || !launch(target, L"--background"))
        return say(quiet, L"The helper was copied but could not be started.", MB_ICONERROR);
    return say(quiet, L"Discord Status is ready.\n\nPlay a song in Spotify and it shows on your Discord profile.",
               MB_ICONINFORMATION);
}

// Windows cannot delete a running program, so a temporary copy finishes the job.
int uninstall(bool quiet) {
    wchar_t temp[MAX_PATH + 1];
    if (!GetTempPathW(MAX_PATH, temp)) return 1;
    const std::wstring copy = std::wstring(temp) + L"DiscordStatusUninstall.exe";
    if (!CopyFileW(ownPath().c_str(), copy.c_str(), FALSE))
        return say(quiet, L"Could not start the uninstaller.", MB_ICONERROR);
    // Windows deletes the file when the last copy of this handle closes. finishRemoval() sees to that.
    SECURITY_ATTRIBUTES shared{sizeof shared, nullptr, TRUE};
    const Handle cleanup(CreateFileW(copy.c_str(), DELETE, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                                     &shared, OPEN_EXISTING, FILE_FLAG_DELETE_ON_CLOSE, nullptr));
    if (!launch(copy, quiet ? L"--remove --quiet" : L"--remove", nullptr, true))
        return say(quiet, L"Could not start the uninstaller.", MB_ICONERROR);
    return 0;
}

// The cleanup handle has to outlast this program, or Windows still counts the file as in use and keeps it.
// A small tool that comes with Windows inherits it and closes two seconds later.
void finishRemoval() {
    wchar_t system[MAX_PATH + 1];
    const UINT length = GetSystemDirectoryW(system, MAX_PATH);
    if (length && length < MAX_PATH)
        launch(std::wstring(system) + L"\\waitfor.exe", L"/t 2 DiscordStatusUninstalled", nullptr, true);
}

int removeFiles(bool quiet) {
    const std::wstring folder = installFolder(), target = folder + L"\\" + kExe;
    if (folder.empty() || !stopRunning())
        return say(quiet, L"The helper did not close. Restart the PC and try again.", MB_ICONERROR);
    RegDeleteKeyValueW(HKEY_CURRENT_USER, kRunKey, kRunValue);
    BOOL gone = FALSE;
    for (int i = 0; i < 50 && !gone; ++i) {
        gone = DeleteFileW(target.c_str()) || GetLastError() == ERROR_FILE_NOT_FOUND ||
               GetLastError() == ERROR_PATH_NOT_FOUND;
        if (!gone) Sleep(100);
    }
    if (!gone) return say(quiet, L"Could not delete:\n" + target, MB_ICONERROR);
    RemoveDirectoryW(folder.c_str());
    RegDeleteTreeW(HKEY_CURRENT_USER, kUninstallKey);
    return say(quiet, L"Discord Status was removed.", MB_ICONINFORMATION);
}

}  // namespace

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
    SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX);
    // Staying in the folder it was started from would keep that folder from being deleted.
    wchar_t system[MAX_PATH];
    if (GetSystemDirectoryW(system, MAX_PATH)) SetCurrentDirectoryW(system);
    int count = 0;
    LPWSTR* arguments = CommandLineToArgvW(GetCommandLineW(), &count);
    if (!arguments) return 1;
    std::wstring mode;
    DWORD guardian = 0;
    bool quiet = false;
    for (int i = 1; i < count; ++i) {
        const std::wstring argument = arguments[i];
        if (argument == L"--quiet") quiet = true;
        else if (mode == L"--worker") guardian = wcstoul(argument.c_str(), nullptr, 10);
        else mode = argument;
    }
    LocalFree(arguments);
    if (mode.empty()) return install(quiet);
    if (mode == L"--background") return runGuardian();
    if (mode == L"--worker") return runWorker(guardian);
    if (mode == L"--uninstall") return uninstall(quiet);
    if (mode == L"--remove") {
        const int result = removeFiles(quiet);
        finishRemoval();
        return result;
    }
    return 1;
}
