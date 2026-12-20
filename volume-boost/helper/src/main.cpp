// Volume Boost helper for Windows.
//
// Spotify cannot play above 100%, so this small background program does it:
//   1. Spotify's own level in the Windows mixer is turned down to 1/4096.
//   2. The helper listens to Spotify only (Windows process loopback) and undoes that.
//   3. The requested boost and a look-ahead limiter are applied, and the result is played on
//      the same output device.
// Back at 100% or less, Spotify gets its own output back at the next quiet moment, so the
// switch is never heard. Until then the helper passes the sound on as it is.
//
// The extension talks to it over http://127.0.0.1:47913 (or the next two ports if that one is
// taken). Only Spotify's own page, in the same Windows session, is answered.
//
// Processes: "--background" is a guardian that starts "--worker" and puts Spotify's level back
// if the worker ever dies. Run without arguments it installs itself for the current user.

#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <avrt.h>
#include <mmdeviceapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <tlhelp32.h>

#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <map>
#include <memory>
#include <string>
#include <thread>
#include <vector>

#include "limiter.hpp"
#include "version.h"

namespace {

constexpr unsigned short kPort = 47913;
constexpr unsigned short kPorts = 3;
constexpr char kOrigin[] = "https://xpui.app.spotify.com";
constexpr float kMaxGain = 2.0f;
constexpr float kDuck = 1.0f / 4096.0f;

// Keeps the listening side out of the helper's own slider in the Windows mixer.
constexpr GUID kCaptureSession = {0x5d0f7a3c, 0x2b1e, 0x4c55, {0x9a, 0x41, 0x7e, 0x0c, 0x6b, 0xd2, 0x18, 0xf3}};

constexpr wchar_t kName[] = L"Volume Boost";
constexpr wchar_t kExe[] = L"VolumeBoost.exe";
constexpr wchar_t kMutex[] = L"Local\\VolumeBoost.Helper";
constexpr wchar_t kQuitEvent[] = L"Local\\VolumeBoost.Quit";
constexpr wchar_t kRunKey[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
constexpr wchar_t kRunValue[] = L"VolumeBoost";
constexpr wchar_t kUninstallKey[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\VolumeBoost";
constexpr wchar_t kRecordKey[] = L"Software\\VolumeBoost\\SpotifyLevel";

/* ---------- small helpers ---------- */

template <class T>
class Com {
public:
    Com() = default;
    Com(const Com& other) : ptr_(other.ptr_) { if (ptr_) ptr_->AddRef(); }
    Com(Com&& other) noexcept : ptr_(other.ptr_) { other.ptr_ = nullptr; }
    Com& operator=(Com other) noexcept { std::swap(ptr_, other.ptr_); return *this; }
    ~Com() { reset(); }
    void reset() { if (ptr_) { ptr_->Release(); ptr_ = nullptr; } }
    T** put() { reset(); return &ptr_; }
    void** putVoid() { return reinterpret_cast<void**>(put()); }
    T* get() const { return ptr_; }
    T* operator->() const { return ptr_; }
    explicit operator bool() const { return ptr_ != nullptr; }

private:
    T* ptr_ = nullptr;
};

class Handle {
public:
    explicit Handle(HANDLE handle = nullptr) : handle_(handle == INVALID_HANDLE_VALUE ? nullptr : handle) {}
    Handle(const Handle&) = delete;
    Handle& operator=(const Handle&) = delete;
    ~Handle() { reset(); }
    void reset(HANDLE handle = nullptr) { if (handle_) CloseHandle(handle_); handle_ = handle; }
    HANDLE get() const { return handle_; }
    explicit operator bool() const { return handle_ != nullptr; }

private:
    HANDLE handle_;
};

struct ComScope {
    HRESULT result = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    ~ComScope() { if (SUCCEEDED(result)) CoUninitialize(); }
};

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

/* ---------- finding Spotify ---------- */

bool isSpotify(DWORD pid) {
    Handle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
    if (!process) return false;
    wchar_t path[1024];
    DWORD length = 1024;
    if (!QueryFullProcessImageNameW(process.get(), 0, path, &length)) return false;
    const wchar_t* name = wcsrchr(path, L'\\');
    return _wcsicmp(name ? name + 1 : path, L"Spotify.exe") == 0;
}

// Several people can be signed in to one PC at a time.
bool inThisSession(DWORD pid) {
    DWORD own = 0, other = 0;
    return ProcessIdToSessionId(GetCurrentProcessId(), &own) && ProcessIdToSessionId(pid, &other) && own == other;
}

// Spotify's first process; the others are its children. Given one of them, finds the first
// process of that same family, as a crash can leave a stray Spotify process behind.
DWORD findSpotify(DWORD member = 0) {
    Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    if (!snapshot) return 0;
    std::map<DWORD, DWORD> parents;
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof entry;
    for (BOOL more = Process32FirstW(snapshot.get(), &entry); more; more = Process32NextW(snapshot.get(), &entry)) {
        if (_wcsicmp(entry.szExeFile, L"Spotify.exe") == 0 && inThisSession(entry.th32ProcessID))
            parents[entry.th32ProcessID] = entry.th32ParentProcessID;
    }
    if (parents.count(member)) {
        for (std::size_t i = 0; i < parents.size() && parents.count(parents[member]); ++i) member = parents[member];
        return member;
    }
    for (const auto& [pid, parent] : parents)
        if (!parents.count(parent)) return pid;
    return 0;
}

ULONGLONG startTime(DWORD pid) {
    Handle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
    FILETIME created{}, exited, kernel, user;
    if (!process || !GetProcessTimes(process.get(), &created, &exited, &kernel, &user)) return 0;
    return static_cast<ULONGLONG>(created.dwHighDateTime) << 32 | created.dwLowDateTime;
}

// Whether a program was started by another one, directly or through others in between.
bool startedBy(DWORD pid, DWORD ancestor) {
    Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    if (!snapshot) return false;
    std::map<DWORD, DWORD> parents;
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof entry;
    for (BOOL more = Process32FirstW(snapshot.get(), &entry); more; more = Process32NextW(snapshot.get(), &entry))
        parents[entry.th32ProcessID] = entry.th32ParentProcessID;
    for (int depth = 0; depth < 32; ++depth) {
        const auto found = parents.find(pid);
        if (found == parents.end() || !found->second) return false;
        // Windows reuses process numbers: a parent younger than its child is somebody else.
        if (startTime(found->second) > startTime(pid)) return false;
        pid = found->second;
        if (pid == ancestor) return true;
    }
    return false;
}

/* ---------- Spotify's level in the Windows mixer ---------- */

// The level to go back to is written down before it is changed, so a crash or a power cut
// cannot leave Spotify silent: the next start finds the note and puts it right.
namespace records {

bool read(const std::wstring& id, float& level) {
    DWORD size = sizeof level;
    return RegGetValueW(HKEY_CURRENT_USER, kRecordKey, id.c_str(), RRF_RT_REG_BINARY, nullptr, &level, &size) ==
               ERROR_SUCCESS &&
           size == sizeof level && level >= 0.0f && level <= 1.0f;
}

bool write(const std::wstring& id, float level) {
    return RegSetKeyValueW(HKEY_CURRENT_USER, kRecordKey, id.c_str(), REG_BINARY, &level, sizeof level) ==
           ERROR_SUCCESS;
}

void erase(const std::wstring& id) { RegDeleteKeyValueW(HKEY_CURRENT_USER, kRecordKey, id.c_str()); }

std::vector<std::wstring> all() {
    std::vector<std::wstring> ids;
    HKEY key = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, kRecordKey, 0, KEY_READ, &key) != ERROR_SUCCESS) return ids;
    std::wstring name(16384, L'\0');
    for (DWORD i = 0;; ++i) {
        DWORD length = static_cast<DWORD>(name.size());
        if (RegEnumValueW(key, i, name.data(), &length, nullptr, nullptr, nullptr, nullptr) != ERROR_SUCCESS) break;
        ids.push_back(name.substr(0, length));
    }
    RegCloseKey(key);
    return ids;
}

}  // namespace records

struct Session {
    Com<ISimpleAudioVolume> volume;
    std::wstring id;        // stays the same across restarts of Spotify
    std::wstring instance;  // unique to this one
    std::wstring device;
    DWORD pid = 0;
    DWORD root = 0;  // Spotify's first process, see findSpotify
    bool active = false;
};

// Whether a level is one the helper turned down. Anything else was set by the user.
bool isDucked(float now, float original) { return now > 0.0f && std::fabs(now / kDuck - original) <= original * 0.5f; }

// Whether a level is so low that only the helper can have left it there, so it can be put right even
// when its note is lost. The Windows mixer itself goes down in steps of one hundredth.
bool isForgotten(float now) { return now > 0.0f && now <= kDuck * 1.02f; }
float beforeDuck(float now) { return std::min(1.0f, now / kDuck); }

class Mixer {
public:
    std::vector<Session> scan() {
        std::vector<Session> found;
        std::map<DWORD, DWORD> roots;
        others_.clear();
        if (!enumerator_ && FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                                                    __uuidof(IMMDeviceEnumerator), enumerator_.putVoid())))
            return found;
        Com<IMMDeviceCollection> devices;
        UINT deviceCount = 0;
        if (FAILED(enumerator_->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, devices.put())) ||
            FAILED(devices->GetCount(&deviceCount)))
            return found;
        for (UINT d = 0; d < deviceCount; ++d) {
            Com<IMMDevice> device;
            Com<IAudioSessionManager2> manager;
            Com<IAudioSessionEnumerator> sessions;
            LPWSTR deviceId = nullptr;
            int sessionCount = 0;
            if (FAILED(devices->Item(d, device.put())) || FAILED(device->GetId(&deviceId))) continue;
            const std::wstring deviceName = takeString(deviceId);
            if (FAILED(device->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL, nullptr, manager.putVoid())) ||
                FAILED(manager->GetSessionEnumerator(sessions.put())) || FAILED(sessions->GetCount(&sessionCount)))
                continue;
            for (int s = 0; s < sessionCount; ++s) {
                Com<IAudioSessionControl> control;
                Com<IAudioSessionControl2> details;
                Session session;
                DWORD pid = 0;
                LPWSTR id = nullptr, instance = nullptr;
                AudioSessionState state = AudioSessionStateInactive;
                if (FAILED(sessions->GetSession(s, control.put())) ||
                    FAILED(control->QueryInterface(__uuidof(IAudioSessionControl2), details.putVoid())) ||
                    FAILED(details->GetProcessId(&pid)) || !pid || FAILED(control->GetState(&state)) ||
                    state == AudioSessionStateExpired)
                    continue;
                if (pid != GetCurrentProcessId() && !isSpotify(pid)) {
                    if (state == AudioSessionStateActive) others_.push_back(pid);
                    continue;
                }
                if (FAILED(control->QueryInterface(__uuidof(ISimpleAudioVolume), session.volume.putVoid())) ||
                    FAILED(details->GetSessionIdentifier(&id)))
                    continue;
                session.id = takeString(id);
                if (pid == GetCurrentProcessId()) {
                    keepCaptureFull(session);
                    continue;
                }
                if (FAILED(details->GetSessionInstanceIdentifier(&instance))) continue;
                session.instance = takeString(instance);
                session.device = deviceName;
                session.pid = pid;
                if (!roots.count(pid)) roots[pid] = findSpotify(pid);
                session.root = roots[pid];
                session.active = state == AudioSessionStateActive;
                found.push_back(std::move(session));
            }
        }
        return found;
    }

    // Windows hands over the sound of a program together with everything that program started, so a
    // browser opened from Spotify would be boosted too. True while such a program is playing.
    bool mixedWithOthers(DWORD spotify) {
        if (spotify != relatedTo_) related_.clear();
        relatedTo_ = spotify;
        std::map<DWORD, bool> checked;
        bool mixed = false;
        for (const DWORD pid : others_) {
            const auto known = related_.find(pid);
            checked[pid] = known != related_.end() ? known->second : startedBy(pid, spotify);
            mixed = mixed || checked[pid];
        }
        related_ = std::move(checked);
        return mixed;
    }

    // Turns every session of this Spotify down: S_OK if one had to be changed, S_FALSE if none had to.
    // A second Spotify that is open keeps its level, as its sound is not being boosted.
    HRESULT duck(const std::vector<Session>& sessions, DWORD spotify) {
        HRESULT result = S_FALSE, failed = S_OK;
        for (const Session& session : sessions) {
            if (session.root != spotify) continue;
            float now = 0;
            if (const HRESULT got = session.volume->GetMasterVolume(&now); FAILED(got)) {
                failed = got;
                continue;
            }
            const auto known = levels_.find(session.instance);
            float original = now;
            if (known != levels_.end()) {
                const float expected = known->second * kDuck;
                if (std::fabs(now - expected) <= expected * 0.02f + 1e-7f) continue;
                // Someone moved Spotify in the Windows mixer: take that as its new level.
            } else if (float noted; records::read(session.id, noted) && isDucked(now, noted)) {
                original = noted;
            } else if (isForgotten(now)) {
                original = beforeDuck(now);
            }
            if (!records::write(session.id, original)) {
                failed = E_ACCESSDENIED;
                continue;
            }
            const HRESULT set = session.volume->SetMasterVolume(original * kDuck, nullptr);
            if (FAILED(set)) {
                failed = set;
                continue;
            }
            levels_[session.instance] = original;
            result = S_OK;
        }
        return FAILED(failed) ? failed : result;
    }

    // Also looks for a level that was left down without a note, as Windows remembers it for good.
    void restore() {
        for (const Session& session : scan()) {
            float now = 0, original = 0;
            if (FAILED(session.volume->GetMasterVolume(&now))) continue;
            const auto known = levels_.find(session.instance);
            bool noted = true;
            if (known != levels_.end()) original = known->second;
            else noted = records::read(session.id, original);
            bool down = noted && isDucked(now, original);
            if (!down && isForgotten(now)) {
                original = beforeDuck(now);
                down = true;
            }
            if (down && FAILED(session.volume->SetMasterVolume(original, nullptr))) continue;
            if (noted) restored_.push_back(session.id);
        }
        for (const std::wstring& id : restored_) records::erase(id);
        restored_.clear();
        levels_.clear();
    }

    // Notes about a device that is unplugged or switched off; only that device can clear them.
    bool onlyMissingDevices(const std::vector<std::wstring>& notes) {
        for (const std::wstring& note : notes) {
            Com<IMMDevice> device;
            DWORD state = 0;
            const std::wstring id = note.substr(0, note.find(L'|'));
            if (!enumerator_ || (SUCCEEDED(enumerator_->GetDevice(id.c_str(), device.put())) &&
                                 SUCCEEDED(device->GetState(&state)) && state == DEVICE_STATE_ACTIVE))
                return false;
        }
        return true;
    }

    std::wstring defaultDevice() {
        Com<IMMDevice> device;
        LPWSTR id = nullptr;
        if (!enumerator_ || FAILED(enumerator_->GetDefaultAudioEndpoint(eRender, eConsole, device.put())) ||
            FAILED(device->GetId(&id)))
            return {};
        return takeString(id);
    }

private:
    // The Windows mixer moves both of the helper's sessions at once, which would count twice.
    static void keepCaptureFull(const Session& session) {
        wchar_t guid[40];
        float level = 1;
        if (StringFromGUID2(kCaptureSession, guid, 40) && StrStrIW(session.id.c_str(), guid) &&
            SUCCEEDED(session.volume->GetMasterVolume(&level)) && level != 1.0f)
            session.volume->SetMasterVolume(1.0f, nullptr);
    }

    Com<IMMDeviceEnumerator> enumerator_;
    std::map<std::wstring, float> levels_;
    std::vector<std::wstring> restored_;
    std::vector<DWORD> others_;      // other programs playing sound at the last scan
    std::map<DWORD, bool> related_;  // which of those Spotify started
    DWORD relatedTo_ = 0;
};

/* ---------- listening to Spotify only ---------- */

// From audioclientactivationparams.h, which MinGW does not ship.
constexpr wchar_t kProcessLoopback[] = L"VAD\\Process_Loopback";
struct LoopbackParams {
    int activationType = 0;  // 1 = process loopback
    DWORD targetProcessId = 0;
    int mode = 0;  // 0 = the process and its children
};

class Activation final : public IActivateAudioInterfaceCompletionHandler, public IAgileObject {
public:
    Handle done{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    HRESULT result = E_FAIL;
    Com<IAudioClient> client;

    ULONG STDMETHODCALLTYPE AddRef() override { return ++references_; }
    ULONG STDMETHODCALLTYPE Release() override {
        const ULONG left = --references_;
        if (!left) delete this;
        return left;
    }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** object) override {
        if (id == __uuidof(IUnknown) || id == __uuidof(IActivateAudioInterfaceCompletionHandler))
            *object = static_cast<IActivateAudioInterfaceCompletionHandler*>(this);
        else if (id == __uuidof(IAgileObject)) *object = static_cast<IAgileObject*>(this);
        else {
            *object = nullptr;
            return E_NOINTERFACE;
        }
        AddRef();
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE ActivateCompleted(IActivateAudioInterfaceAsyncOperation* operation) override {
        Com<IUnknown> unknown;
        HRESULT activated = E_FAIL;
        result = operation->GetActivateResult(&activated, unknown.put());
        if (SUCCEEDED(result)) result = activated;
        if (SUCCEEDED(result)) result = unknown->QueryInterface(__uuidof(IAudioClient), client.putVoid());
        SetEvent(done.get());
        return S_OK;
    }

private:
    ~Activation() = default;
    std::atomic<ULONG> references_{1};
};

HRESULT openLoopback(DWORD pid, Com<IAudioClient>& client) {
    LoopbackParams params{1, pid, 0};
    PROPVARIANT variant{};
    variant.vt = VT_BLOB;
    variant.blob.cbSize = sizeof params;
    variant.blob.pBlobData = reinterpret_cast<BYTE*>(&params);
    Com<Activation> handler;
    *handler.put() = new Activation;
    Com<IActivateAudioInterfaceAsyncOperation> operation;
    const HRESULT started =
        ActivateAudioInterfaceAsync(kProcessLoopback, __uuidof(IAudioClient), &variant, handler.get(), operation.put());
    if (FAILED(started)) return started;
    if (WaitForSingleObject(handler->done.get(), 5000) != WAIT_OBJECT_0) return HRESULT_FROM_WIN32(ERROR_TIMEOUT);
    if (SUCCEEDED(handler->result)) client = handler->client;
    return handler->result;
}

/* ---------- the sound path ---------- */

class Stream {
public:
    Stream(DWORD pid, std::wstring device, std::atomic<float>& gain, HANDLE resync)
        : pid_(pid), device_(std::move(device)), gain_(gain), resync_(resync) {
        thread_ = std::thread([this] { run(); });
    }
    ~Stream() {
        SetEvent(stop_.get());
        thread_.join();
    }

    const std::wstring& device() const { return device_; }
    bool waitReady() {
        HANDLE events[] = {ready_.get(), finished_.get()};
        return WaitForMultipleObjects(2, events, FALSE, 8000) == WAIT_OBJECT_0;
    }
    bool running() const { return WaitForSingleObject(finished_.get(), 0) != WAIT_OBJECT_0; }
    HRESULT error() const { return error_; }
    float reduction() const { return reduction_; }
    ULONGLONG silentSince() const { return silentSince_; }

    // Silences the output until Spotify's turned-down sound has arrived.
    void flush() { flush_ = true; }
    void setOpen(bool open) { open_ = open; }

private:
    void run() {
        ComScope com;
        DWORD task = 0;
        const HANDLE priority = AvSetMmThreadCharacteristicsW(L"Pro Audio", &task);
        error_ = play();
        if (priority) AvRevertMmThreadCharacteristics(priority);
        SetEvent(finished_.get());
    }

    HRESULT play() {
        Com<IMMDeviceEnumerator> enumerator;
        Com<IMMDevice> device;
        Com<IAudioClient> output, input;
        Com<IAudioRenderClient> render;
        Com<IAudioCaptureClient> capture;
        HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof(IMMDeviceEnumerator),
                                      enumerator.putVoid());
        if (SUCCEEDED(hr)) hr = enumerator->GetDevice(device_.c_str(), device.put());
        if (SUCCEEDED(hr)) hr = device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, output.putVoid());
        WAVEFORMATEX* mix = nullptr;
        if (SUCCEEDED(hr)) hr = output->GetMixFormat(&mix);
        if (FAILED(hr)) return hr;

        // Same rate as the device, so nothing is resampled on the way.
        WAVEFORMATEX format{};
        format.wFormatTag = WAVE_FORMAT_IEEE_FLOAT;
        format.nChannels = 2;
        format.nSamplesPerSec = mix->nSamplesPerSec;
        format.wBitsPerSample = 32;
        format.nBlockAlign = 8;
        format.nAvgBytesPerSec = format.nSamplesPerSec * 8;
        CoTaskMemFree(mix);
        const double rate = format.nSamplesPerSec;

        constexpr DWORD common = AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM |
                                 AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
        Handle inputReady(CreateEventW(nullptr, FALSE, FALSE, nullptr));
        Handle outputReady(CreateEventW(nullptr, FALSE, FALSE, nullptr));
        hr = openLoopback(pid_, input);
        if (SUCCEEDED(hr))
            hr = input->Initialize(AUDCLNT_SHAREMODE_SHARED, common | AUDCLNT_STREAMFLAGS_LOOPBACK, 400000, 0, &format,
                                   &kCaptureSession);
        if (SUCCEEDED(hr)) hr = input->SetEventHandle(inputReady.get());
        if (SUCCEEDED(hr)) hr = input->GetService(__uuidof(IAudioCaptureClient), capture.putVoid());
        if (SUCCEEDED(hr))
            hr = output->Initialize(AUDCLNT_SHAREMODE_SHARED, common, 300000, 0, &format, nullptr);
        if (SUCCEEDED(hr)) hr = output->SetEventHandle(outputReady.get());
        if (SUCCEEDED(hr)) hr = output->GetService(__uuidof(IAudioRenderClient), render.putVoid());
        UINT32 outputFrames = 0;
        if (SUCCEEDED(hr)) hr = output->GetBufferSize(&outputFrames);
        if (FAILED(hr)) return hr;

        Com<IAudioSessionControl> control;
        if (SUCCEEDED(output->GetService(__uuidof(IAudioSessionControl), control.putVoid())))
            control->SetDisplayName(kName, nullptr);

        BYTE* data = nullptr;
        if (SUCCEEDED(render->GetBuffer(outputFrames, &data)))
            render->ReleaseBuffer(outputFrames, AUDCLNT_BUFFERFLAGS_SILENT);
        hr = input->Start();
        if (SUCCEEDED(hr)) hr = output->Start();
        if (FAILED(hr)) return hr;

        Queue queue(rate);
        Limiter limiter(rate);
        smooth_ = std::max(1.0f, gain_.load());
        silentSince_ = GetTickCount64();
        SetEvent(ready_.get());

        HANDLE events[] = {stop_.get(), outputReady.get(), inputReady.get()};
        ULONGLONG lastOutput = GetTickCount64();
        for (;;) {
            const DWORD woke = WaitForMultipleObjects(3, events, FALSE, 500);
            if (woke == WAIT_OBJECT_0) break;
            if (woke == WAIT_FAILED) {
                hr = HRESULT_FROM_WIN32(GetLastError());
                break;
            }
            if (FAILED(hr = readInput(capture.get(), queue))) break;
            if (woke != WAIT_OBJECT_0 + 1) {
                // A device that stops asking for sound (a headset dropping out) may never report it.
                if (GetTickCount64() - lastOutput < 1500) continue;
                hr = AUDCLNT_E_DEVICE_INVALIDATED;
                break;
            }
            lastOutput = GetTickCount64();
            UINT32 waiting = 0;
            if (FAILED(hr = output->GetCurrentPadding(&waiting))) break;
            const UINT32 frames = outputFrames - waiting;
            if (!frames) continue;
            if (FAILED(hr = render->GetBuffer(frames, &data))) break;
            fill(reinterpret_cast<float*>(data), frames, rate, queue, limiter);
            if (FAILED(hr = render->ReleaseBuffer(frames, 0))) break;
        }
        output->Stop();
        input->Stop();
        return hr;
    }

    // Sound waiting between input and output. Both run on the same clock in practice; if they
    // drift apart the read speed shifts by up to 0.1% until the queue is back to its target.
    class Queue {
    public:
        explicit Queue(double rate)
            : data_(kSize * 2), target_(rate * 0.015), slack_(rate * 0.008), overflow_(rate * 0.12),
              average_(target_), settle_(1.0 / 400.0) {}

        void push(const float* frames, UINT32 count) {
            for (UINT32 i = 0; i < count; ++i, ++write_) {
                const std::size_t at = (write_ % kSize) * 2;
                data_[at] = frames ? frames[i * 2] : 0.0f;
                data_[at + 1] = frames ? frames[i * 2 + 1] : 0.0f;
            }
            if (level() > overflow_) read_ = write_ - static_cast<unsigned long long>(target_);
        }

        // Called once per output block.
        void begin(UINT32 frames) {
            if (!primed_) {
                primed_ = level() >= target_ + frames;
                average_ = target_;
                return;
            }
            average_ += (level() - frames - average_) * settle_;
            if (speed_ == 1.0 && std::fabs(average_ - target_) > slack_) speed_ = average_ > target_ ? 1.001 : 0.999;
            else if (speed_ != 1.0 && std::fabs(average_ - target_) < slack_ * 0.2) ending_ = true;
        }

        bool pop(float& left, float& right) {
            if (!primed_) return false;
            if (level() < 4) {
                primed_ = false;
                return false;
            }
            if (phase_ == 0.0 && speed_ == 1.0) {
                left = at(0, 0);
                right = at(0, 1);
                ++read_;
                return true;
            }
            left = between(0);
            right = between(1);
            phase_ += speed_;
            const double whole = std::floor(phase_);
            read_ += static_cast<unsigned long long>(whole);
            phase_ -= whole;
            if (ending_ && (phase_ < 0.0011 || phase_ > 0.9989)) {
                if (phase_ > 0.5) ++read_;
                phase_ = 0.0;
                speed_ = 1.0;
                ending_ = false;
            }
            return true;
        }

    private:
        static constexpr std::size_t kSize = 1 << 16;
        double level() const { return static_cast<double>(write_ - read_); }
        float at(int offset, int channel) const {
            const unsigned long long frame = read_ + static_cast<unsigned long long>(static_cast<long long>(offset));
            return data_[(frame % kSize) * 2 + channel];
        }
        float between(int channel) const {
            const double a = read_ ? at(-1, channel) : 0.0, b = at(0, channel), c = at(1, channel), d = at(2, channel);
            const double t = phase_;
            return static_cast<float>(
                b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))));
        }

        std::vector<float> data_;
        unsigned long long read_ = 0, write_ = 0;
        double target_, slack_, overflow_, average_, settle_;
        double phase_ = 0.0, speed_ = 1.0;
        bool primed_ = false, ending_ = false;
    };

    HRESULT readInput(IAudioCaptureClient* capture, Queue& queue) {
        UINT32 packet = 0;
        HRESULT hr;
        while (SUCCEEDED(hr = capture->GetNextPacketSize(&packet)) && packet) {
            BYTE* data = nullptr;
            UINT32 frames = 0;
            DWORD flags = 0;
            if (FAILED(hr = capture->GetBuffer(&data, &frames, &flags, nullptr, nullptr))) return hr;
            queue.push(flags & AUDCLNT_BUFFERFLAGS_SILENT ? nullptr : reinterpret_cast<const float*>(data), frames);
            if (FAILED(hr = capture->ReleaseBuffer(frames))) return hr;
        }
        return hr;
    }

    void fill(float* out, UINT32 frames, double rate, Queue& queue, Limiter& limiter) {
        const float target = std::clamp(gain_.load(), 0.0f, kMaxGain);
        const float follow = static_cast<float>(1.0 - std::exp(-1.0 / (rate * 0.015)));
        const float up = static_cast<float>(1.0 / (rate * 0.03)), down = static_cast<float>(1.0 / (rate * 0.008));
        if (flush_.exchange(false)) hold_ = static_cast<long long>(rate * 0.06);
        const bool open = open_;
        float loudest = 0, lowest = 1;
        queue.begin(frames);
        for (UINT32 i = 0; i < frames; ++i) {
            float left = 0, right = 0;
            queue.pop(left, right);
            left /= kDuck;
            right /= kDuck;
            const float peak = std::max(std::fabs(left), std::fabs(right));
            loudest = std::max(loudest, peak);
            // Far above full scale means a Spotify session is not turned down yet.
            if (!(peak <= 4.0f)) {
                fade_ = 0;
                hold_ = static_cast<long long>(rate * 0.06);
                SetEvent(resync_);
            }
            if (hold_ > 0) --hold_;
            fade_ = open && hold_ == 0 ? std::min(1.0f, fade_ + up) : std::max(0.0f, fade_ - down);
            smooth_ += (target - smooth_) * follow;
            left *= smooth_ * fade_;
            right *= smooth_ * fade_;
            limiter.process(left, right);
            lowest = std::min(lowest, limiter.gain());
            out[i * 2] = left;
            out[i * 2 + 1] = right;
        }
        if (loudest > 1e-4f) silentSince_ = GetTickCount64();
        reduction_ = lowest < 1.0f ? -20.0f * std::log10(lowest) : 0.0f;
    }

    DWORD pid_;
    std::wstring device_;
    std::atomic<float>& gain_;
    HANDLE resync_;
    Handle stop_{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    Handle ready_{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    Handle finished_{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    std::atomic<bool> open_{false}, flush_{false};
    std::atomic<float> reduction_{0};
    std::atomic<ULONGLONG> silentSince_{0};
    std::atomic<HRESULT> error_{S_OK};
    float smooth_ = 1, fade_ = 0;
    long long hold_ = 0;
    std::thread thread_;
};

/* ---------- worker: decides when to boost ---------- */

class Worker {
    static constexpr ULONGLONG kRestAfter = 60000;
    static constexpr ULONGLONG kLookEvery = 10000;
    // Reported while a program that Spotify started is playing sound of its own.
    static constexpr HRESULT kMixed = static_cast<HRESULT>(0x800700AA);  // ERROR_BUSY

public:
    std::atomic<float> gain{1.0f};
    std::atomic<bool> boosting{false}, spotify{false};
    std::atomic<float> reduction{0};
    std::atomic<HRESULT> error{S_OK};
    Handle wake{CreateEventW(nullptr, FALSE, FALSE, nullptr)};
    Handle resync{CreateEventW(nullptr, FALSE, FALSE, nullptr)};

    DWORD interval() const { return stream_ || (process_ && gain.load() > 1.0005f) ? 250 : 2000; }

    void tick() {
        if (closing_) return;
        if (process_ && WaitForSingleObject(process_.get(), 0) == WAIT_OBJECT_0) {
            // Spotify closed. It comes back at its normal level, so the boost starts over.
            release();
            process_.reset();
            pid_ = 0;
            gain = 1.0f;
        }
        if (!process_) follow(findSpotify());
        spotify = static_cast<bool>(process_);
        if (!process_) return;

        const bool wanted = gain.load() > 1.0005f;
        if (!stream_) {
            if (wanted && GetTickCount64() >= retryAt_) engage();
            else if (!wanted) {
                // Without a note there is rarely anything to repair, so the search runs less often.
                if (const ULONGLONG now = GetTickCount64(); now >= lookAt_ || !records::all().empty()) {
                    mixer_.restore();
                    lookAt_ = now + kLookEvery;
                }
                resting_ = false;
                error = S_OK;
            }
            return;
        }
        reduction = stream_->reduction();
        if (!stream_->running()) {
            error = stream_->error();
            release();
            retryAt_ = GetTickCount64() + 500;
            return;
        }
        const std::vector<Session> sessions = mixer_.scan();
        if (mixer_.mixedWithOthers(pid_)) {
            release();
            error = kMixed;
            return;
        }
        const std::wstring device = chooseDevice(sessions, stream_->device());
        const DWORD owner = source(sessions, device);
        if (device != stream_->device() || (owner && owner != pid_)) {
            release();
            if (wanted) engage();
            return;
        }
        const HRESULT turned = mixer_.duck(sessions, pid_);
        if (turned != S_FALSE) stream_->flush();
        // One miss can be a session that was just closing. A mixer that keeps refusing ends the boost for now.
        misses_ = FAILED(turned) ? misses_ + 1 : 0;
        if (misses_ >= 4) {
            release();
            error = turned;
            retryAt_ = GetTickCount64() + 5000;
            return;
        }
        // Going back to Spotify's own output waits for a quiet moment, so it is never heard.
        const ULONGLONG since = stream_->silentSince();  // before the clock, as it can move on in between
        const ULONGLONG silent = GetTickCount64() - since;
        if (!wanted && silent > 1500) release();
        // An open stream keeps the PC awake, so after a long pause it waits for the music to return.
        else if (silent > kRestAfter && !playing(sessions)) {
            release();
            resting_ = true;
        }
    }

    void release() {
        if (stream_) {
            stream_->setOpen(false);
            if (stream_->running()) Sleep(45);
        }
        mixer_.restore();
        stream_.reset();
        boosting = false;
        reduction = 0;
    }

    // Windows is signing out: put Spotify back and stay out of the way.
    void close() {
        closing_ = true;
        release();
    }

private:
    void follow(DWORD pid) {
        pid_ = pid;
        lookAt_ = 0;
        process_.reset(pid ? OpenProcess(SYNCHRONIZE, FALSE, pid) : nullptr);
    }

    static bool playing(const std::vector<Session>& sessions) {
        return std::any_of(sessions.begin(), sessions.end(), [](const Session& session) { return session.active; });
    }

    // The Spotify that owns the sound on this device; a playing session says more than an idle one.
    static DWORD source(const std::vector<Session>& sessions, const std::wstring& device) {
        DWORD idle = 0;
        for (const Session& session : sessions) {
            if (session.device != device) continue;
            if (session.active) return session.root;
            idle = session.root;
        }
        return idle;
    }

    void engage() {
        const std::vector<Session> sessions = mixer_.scan();
        if (sessions.empty() || (resting_ && !playing(sessions))) return;
        resting_ = false;
        const std::wstring device = chooseDevice(sessions, {});
        if (const DWORD owner = source(sessions, device); owner && owner != pid_) follow(owner);
        if (mixer_.mixedWithOthers(pid_)) {
            error = kMixed;
            return;
        }
        stream_ = std::make_unique<Stream>(pid_, device, gain, resync.get());
        if (!stream_->waitReady()) {
            error = FAILED(stream_->error()) ? stream_->error() : HRESULT_FROM_WIN32(ERROR_TIMEOUT);
            stream_.reset();
            retryAt_ = GetTickCount64() + 5000;
            return;
        }
        // The volume may have gone back down while the stream was starting.
        if (gain.load() <= 1.0005f) {
            stream_.reset();
            return;
        }
        // Sessions may have come and gone as well, so this looks again.
        if (const HRESULT turned = mixer_.duck(mixer_.scan(), pid_); FAILED(turned)) {
            release();
            error = turned;
            retryAt_ = GetTickCount64() + 5000;
            return;
        }
        misses_ = 0;
        stream_->flush();
        stream_->setOpen(true);
        error = S_OK;
        boosting = true;
    }

    // Wherever Spotify is playing right now; otherwise stay put.
    std::wstring chooseDevice(const std::vector<Session>& sessions, const std::wstring& current) {
        std::wstring active, present;
        for (const Session& session : sessions) {
            if (session.active && session.device == current) return current;
            if (session.active && active.empty()) active = session.device;
            if (session.device == current) present = current;
        }
        if (!active.empty()) return active;
        if (!present.empty()) return present;
        const std::wstring standard = mixer_.defaultDevice();
        for (const Session& session : sessions)
            if (session.device == standard) return standard;
        return sessions.empty() ? (current.empty() ? standard : current) : sessions.front().device;
    }

    Mixer mixer_;
    std::unique_ptr<Stream> stream_;
    Handle process_;
    DWORD pid_ = 0;
    ULONGLONG retryAt_ = 0;
    ULONGLONG lookAt_ = 0;  // next search for a level that was left down
    int misses_ = 0;
    bool closing_ = false, resting_ = false;
};

/* ---------- local connection to the extension ---------- */

class Server {
public:
    explicit Server(Worker& worker) : worker_(worker) {}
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
    static bool fromThisSession(SOCKET client) {
        sockaddr_in here{}, there{};
        int size = sizeof here;
        if (getsockname(client, reinterpret_cast<sockaddr*>(&here), &size)) return false;
        size = sizeof there;
        if (getpeername(client, reinterpret_cast<sockaddr*>(&there), &size)) return false;
        std::vector<BYTE> buffer(65536);
        DWORD bytes = static_cast<DWORD>(buffer.size());
        DWORD result;
        while ((result = GetExtendedTcpTable(buffer.data(), &bytes, FALSE, AF_INET, TCP_TABLE_OWNER_PID_CONNECTIONS,
                                             0)) == ERROR_INSUFFICIENT_BUFFER)
            buffer.resize(bytes += 4096);
        if (result != NO_ERROR) return false;
        const auto* table = reinterpret_cast<const MIB_TCPTABLE_OWNER_PID*>(buffer.data());
        for (DWORD i = 0; i < table->dwNumEntries; ++i) {
            const MIB_TCPROW_OWNER_PID& row = table->table[i];
            if (row.dwLocalAddr == there.sin_addr.s_addr && static_cast<u_short>(row.dwLocalPort) == there.sin_port &&
                row.dwRemoteAddr == here.sin_addr.s_addr && static_cast<u_short>(row.dwRemotePort) == here.sin_port)
                return inThisSession(row.dwOwningPid);
        }
        return false;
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
        char chunk[2048];
        const ULONGLONG deadline = GetTickCount64() + 1500;
        while (request.find("\r\n\r\n") == std::string::npos) {
            const int got = recv(client, chunk, sizeof chunk, 0);
            if (got <= 0 || request.size() + got > 16384 || GetTickCount64() > deadline) return;
            request.append(chunk, got);
        }
        // Other websites and other host names (DNS rebinding) get nothing.
        const std::string host = "127.0.0.1:" + std::to_string(port_);
        if (header(request, "Origin") != kOrigin || header(request, "Host") != host ||
            !fromThisSession(client))
            return reply(client, "403 Forbidden", "{\"error\":\"forbidden\"}", false);

        const std::string line = request.substr(0, request.find("\r\n"));
        if (line.rfind("OPTIONS ", 0) == 0) return reply(client, "204 No Content", "", true);
        if (line.rfind("GET /v1/status ", 0) == 0) return reply(client, "200 OK", status(), true);
        constexpr char route[] = "POST /v1/gain?value=";
        if (line.rfind(route, 0) == 0) {
            const char* text = line.c_str() + sizeof route - 1;
            char* end = nullptr;
            const float value = std::strtof(text, &end);
            if (end == text || *end != ' ' || !std::isfinite(value) || value < 0.0f || value > kMaxGain)
                return reply(client, "400 Bad Request", "{\"error\":\"value must be 0 to 2\"}", true);
            worker_.gain = value;
            SetEvent(worker_.wake.get());
            return reply(client, "200 OK", status(), true);
        }
        reply(client, "404 Not Found", "{\"error\":\"not found\"}", true);
    }

    std::string status() const {
        char text[256];
        std::snprintf(text, sizeof text,
                      "{\"app\":\"volume-boost\",\"version\":\"%s\",\"gain\":%.4f,\"boosting\":%s,\"spotify\":%s,"
                      "\"reduction\":%.1f,\"error\":\"%s%08lX\"}",
                      VB_VERSION, worker_.gain.load(), worker_.boosting ? "true" : "false",
                      worker_.spotify ? "true" : "false", worker_.reduction.load(), "0x",
                      static_cast<unsigned long>(worker_.error.load()));
        return text;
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

    Worker& worker_;
    std::atomic<SOCKET> listener_{INVALID_SOCKET};
    std::atomic<bool> stopping_{false};
    unsigned short port_ = kPort;
    std::vector<std::thread> threads_;
};

/* ---------- process roles ---------- */

Worker* g_worker = nullptr;

// Signing out or shutting down must not leave Spotify turned down.
LRESULT CALLBACK windowProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    if (message == WM_ENDSESSION && wparam && g_worker) g_worker->close();
    return DefWindowProcW(window, message, wparam, lparam);
}

int runWorker(DWORD guardianPid) {
    ComScope com;
    WSADATA winsock;
    if (FAILED(com.result) || WSAStartup(MAKEWORD(2, 2), &winsock)) return 1;
    Handle guardian(OpenProcess(SYNCHRONIZE, FALSE, guardianPid));
    Handle quit(CreateEventW(nullptr, TRUE, FALSE, kQuitEvent));
    if (!guardian || !quit) return 1;

    WNDCLASSW type{};
    type.lpfnWndProc = windowProc;
    type.hInstance = GetModuleHandleW(nullptr);
    type.lpszClassName = L"VolumeBoostWorker";
    RegisterClassW(&type);
    CreateWindowExW(0, type.lpszClassName, kName, 0, 0, 0, 0, 0, nullptr, nullptr, type.hInstance, nullptr);

    Worker worker;
    g_worker = &worker;
    {
        Server server(worker);
        if (!server.start()) return 2;
        for (;;) {
            worker.tick();
            HANDLE events[] = {quit.get(), guardian.get(), worker.resync.get(), worker.wake.get()};
            const DWORD woke =
                MsgWaitForMultipleObjects(4, events, FALSE, worker.interval(), QS_ALLINPUT);
            if (woke == WAIT_OBJECT_0 || woke == WAIT_OBJECT_0 + 1 || woke == WAIT_FAILED) break;
            MSG message;
            while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&message);
        }
    }
    worker.release();
    g_worker = nullptr;
    WSACleanup();
    return 0;
}

int runGuardian() {
    Handle mutex(CreateMutexW(nullptr, TRUE, kMutex));
    if (!mutex || GetLastError() == ERROR_ALREADY_EXISTS) return 0;
    Handle quit(CreateEventW(nullptr, TRUE, FALSE, kQuitEvent));
    if (!quit) return 1;
    ComScope com;
    DWORD pause = 1000;
    while (WaitForSingleObject(quit.get(), 0) != WAIT_OBJECT_0) {
        PROCESS_INFORMATION info{};
        const ULONGLONG started = GetTickCount64();
        if (launch(ownPath(), L"--worker " + std::to_wstring(GetCurrentProcessId()), &info)) {
            WaitForSingleObject(info.hProcess, INFINITE);
            CloseHandle(info.hProcess);
            Mixer().restore();
        }
        pause = GetTickCount64() - started > 60000 ? 1000 : std::min<DWORD>(pause * 2, 60000);
        if (WaitForSingleObject(quit.get(), pause) == WAIT_OBJECT_0) break;
    }
    return 0;
}

// Asks a running copy to stop and waits until it has put Spotify back.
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
    return takeString(path) + L"\\Volume Boost";
}

bool setText(const wchar_t* key, const wchar_t* name, const std::wstring& value) {
    return RegSetKeyValueW(HKEY_CURRENT_USER, key, name, REG_SZ, value.c_str(),
                           static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t))) == ERROR_SUCCESS;
}

int say(bool quiet, const std::wstring& text, UINT icon) {
    if (!quiet) MessageBoxW(nullptr, text.c_str(), kName, MB_OK | MB_SETFOREGROUND | icon);
    return icon == MB_ICONERROR ? 1 : 0;
}

// Listening to one program only came with Windows 10 version 2004.
bool windowsTooOld() {
    const HMODULE module = GetModuleHandleW(L"ntdll.dll");
    const auto version = module ? reinterpret_cast<LONG(WINAPI*)(OSVERSIONINFOW*)>(
                                      reinterpret_cast<void*>(GetProcAddress(module, "RtlGetVersion")))
                                : nullptr;
    OSVERSIONINFOW info{};
    info.dwOSVersionInfoSize = sizeof info;
    return version && version(&info) == 0 && info.dwBuildNumber < 19041;
}

int install(bool quiet) {
    if (windowsTooOld())
        return say(quiet, L"Volume Boost needs Windows 10 version 2004 or newer.\n\nNothing was installed.", MB_ICONERROR);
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
                            setText(kUninstallKey, L"DisplayName", L"Volume Boost for Spotify (helper)") &&
                            setText(kUninstallKey, L"DisplayVersion", L"" VB_VERSION) &&
                            setText(kUninstallKey, L"Publisher", L"Pops") &&
                            setText(kUninstallKey, L"DisplayIcon", target) &&
                            setText(kUninstallKey, L"InstallLocation", folder) &&
                            setText(kUninstallKey, L"UninstallString", L"\"" + target + L"\" --uninstall");
    RegSetKeyValueW(HKEY_CURRENT_USER, kUninstallKey, L"NoModify", REG_DWORD, &one, sizeof one);
    RegSetKeyValueW(HKEY_CURRENT_USER, kUninstallKey, L"NoRepair", REG_DWORD, &one, sizeof one);
    if (!registered || !launch(target, L"--background"))
        return say(quiet, L"The helper was copied but could not be started.", MB_ICONERROR);
    return say(quiet, L"Volume Boost is ready.\n\nGo back to Spotify and turn the volume past 100%.",
               MB_ICONINFORMATION);
}

// Windows cannot delete a running program, so a temporary copy finishes the job.
int uninstall(bool quiet) {
    wchar_t temp[MAX_PATH + 1];
    if (!GetTempPathW(MAX_PATH, temp)) return 1;
    const std::wstring copy = std::wstring(temp) + L"VolumeBoostUninstall.exe";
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
        launch(std::wstring(system) + L"\\waitfor.exe", L"/t 2 VolumeBoostUninstalled", nullptr, true);
}

int removeFiles(bool quiet) {
    ComScope com;
    const std::wstring folder = installFolder(), target = folder + L"\\" + kExe;
    if (folder.empty() || !stopRunning())
        return say(quiet, L"The helper did not close. Restart the PC and try again.", MB_ICONERROR);
    // Windows only lets a program's level be changed while that program is open.
    for (;;) {
        Mixer mixer;
        mixer.restore();
        const std::vector<std::wstring> notes = records::all();
        if (notes.empty()) break;
        const bool missing = mixer.onlyMissingDevices(notes);
        if (quiet && missing) break;  // nobody is there to plug it in
        const std::wstring steps =
            missing ? L"Spotify's volume still has to be put back on a sound device that is not connected.\n\n"
                      L"Connect it, play any song in Spotify on it, then choose Yes."
                    : L"Spotify's volume still has to be put back.\n\nOpen Spotify, play any song, then choose Yes.";
        const int answer =
            quiet ? IDCANCEL
                  : MessageBoxW(nullptr,
                                (steps + L"\n\nYes: try again\nNo: remove anyway (Spotify can stay very quiet "
                                         L"there in the Windows volume mixer)\nCancel: keep Volume Boost")
                                    .c_str(),
                                kName, MB_YESNOCANCEL | MB_SETFOREGROUND | MB_ICONWARNING);
        if (answer == IDNO) break;
        if (answer != IDYES) {
            launch(target, L"--background");
            return 2;
        }
    }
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
    RegDeleteTreeW(HKEY_CURRENT_USER, L"Software\\VolumeBoost");
    return say(quiet, L"Volume Boost was removed.", MB_ICONINFORMATION);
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
