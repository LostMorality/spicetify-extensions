// The connection to the Discord app on this PC.
//
// Discord listens on the named pipe discord-ipc-0 (up to 9 when several are open). Each message is
// two little-endian numbers, the kind and the length, followed by JSON.
#pragma once
#include <windows.h>

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <utility>

#include "handle.hpp"

class Pipe {
public:
    enum Kind : std::uint32_t { Handshake, Frame, Close, Ping, Pong };

    ~Pipe() { close(); }

    bool open(int number) {
        close();
        const std::wstring name = L"\\\\?\\pipe\\discord-ipc-" + std::to_wstring(number);
        // Whoever made the pipe may see who we are, but not act as us.
        file_.reset(CreateFileW(name.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
                                FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr));
        if (!file_) return false;
        // Pipes are shared by everyone signed in to the PC.
        ULONG pid = 0;
        if (!GetNamedPipeServerProcessId(file_.get(), &pid) || !inThisSession(pid)) {
            file_.reset();
            return false;
        }
        server_ = pid;
        received_.clear();
        return listen();
    }

    void close() {
        if (!file_) return;
        if (reading_) {
            DWORD bytes = 0;
            CancelIoEx(file_.get(), &read_);
            GetOverlappedResult(file_.get(), &read_, &bytes, TRUE);
            reading_ = false;
        }
        file_.reset();
    }

    explicit operator bool() const { return static_cast<bool>(file_); }
    HANDLE readable() const { return readEvent_.get(); }
    // The process at the other end.
    ULONG server() const { return server_; }

    bool send(Kind kind, const std::string& body) {
        if (!file_) return false;
        const std::uint32_t head[] = {kind, static_cast<std::uint32_t>(body.size())};
        std::string message(reinterpret_cast<const char*>(head), sizeof head);
        message += body;
        OVERLAPPED write{};
        write.hEvent = writeEvent_.get();
        DWORD bytes = 0;
        if (!WriteFile(file_.get(), message.data(), static_cast<DWORD>(message.size()), nullptr, &write) &&
            GetLastError() != ERROR_IO_PENDING)
            return false;
        // A Discord that hangs must not hang the helper too.
        if (WaitForSingleObject(write.hEvent, 3000) != WAIT_OBJECT_0) CancelIoEx(file_.get(), &write);
        return GetOverlappedResult(file_.get(), &write, &bytes, TRUE) && bytes == message.size();
    }

    // To be called when readable() is set. False means the connection is gone.
    bool receive() {
        DWORD bytes = 0;
        reading_ = false;
        if (!GetOverlappedResult(file_.get(), &read_, &bytes, TRUE) || !bytes) return false;
        received_.append(chunk_, bytes);
        return listen();
    }

    // Takes the next complete message. False means there is none yet.
    bool next(std::uint32_t& kind, std::string& body, bool& broken) {
        std::uint32_t head[2];
        if (received_.size() < sizeof head) return false;
        std::memcpy(head, received_.data(), sizeof head);
        broken = head[1] > 1024 * 1024;
        if (broken || received_.size() < sizeof head + head[1]) return false;
        kind = head[0];
        body = received_.substr(sizeof head, head[1]);
        received_.erase(0, sizeof head + head[1]);
        return true;
    }

private:
    bool listen() {
        read_ = {};
        read_.hEvent = readEvent_.get();
        reading_ = ReadFile(file_.get(), chunk_, sizeof chunk_, nullptr, &read_) || GetLastError() == ERROR_IO_PENDING;
        return reading_;
    }

    Handle file_;
    ULONG server_ = 0;
    Handle readEvent_{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    Handle writeEvent_{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    OVERLAPPED read_{};
    bool reading_ = false;
    char chunk_[4096];
    std::string received_;
};

class Discord {
public:
    enum State { Idle, Missing, Refused, Connected };

    Discord() : thread_([this] { run(); }) {}
    ~Discord() {
        SetEvent(stop_.get());
        thread_.join();
    }

    // The newest activity wins. An empty one takes the status away.
    void show(const std::string& client, const std::string& activity, DWORD pid) {
        {
            std::lock_guard lock(mutex_);
            if (client == client_ && activity == activity_ && pid == pid_) return;
            client_ = client;
            activity_ = activity;
            pid_ = pid;
            ++wanted_;
            rejected = false;
        }
        SetEvent(changed_.get());
    }

    bool active() {
        std::lock_guard lock(mutex_);
        return !activity_.empty();
    }

    std::atomic<State> state{Idle};
    std::atomic<bool> rejected{false};

private:
    // Discord ignores more than 5 changes in 20 seconds. Waiting here keeps the last one from getting lost.
    static constexpr std::size_t kBurst = 5;
    static constexpr ULONGLONG kWindow = 20500;
    static constexpr ULONGLONG kRetry = 5000;
    static constexpr ULONGLONG kLinger = 60000;
    static constexpr ULONGLONG kAnswer = 8000;

    void run() {
        ULONGLONG retryAt = 0, quietSince = 0;
        for (;;) {
            std::string client, activity;
            DWORD pid = 0;
            unsigned long long wanted = 0;
            {
                std::lock_guard lock(mutex_);
                client = client_, activity = activity_, pid = pid_, wanted = wanted_;
            }
            const ULONGLONG now = GetTickCount64();
            if (pipe_ && client != connectedAs_) drop(Idle);
            // It hangs, or is stuck while closing. Another Discord may be fine, so that one goes first.
            if (pipe_ && !asked_.empty() && now - asked_.front().second >= kAnswer) {
                avoid_ = number_;
                drop(Missing);
                retryAt = 0;
            }

            ULONGLONG wake = now + 3600000;
            if (activity.empty()) {
                if (!pipe_) {
                    state = Idle;
                    sent_ = wanted;
                } else if (sent_ == wanted) {
                    if (!quietSince) quietSince = now;
                    if (now - quietSince >= kLinger) drop(Idle);
                    else wake = quietSince + kLinger;
                }
            } else {
                quietSince = 0;
                if (!pipe_) {
                    if (now >= retryAt) {
                        if (connect(client)) continue;
                        retryAt = GetTickCount64() + kRetry;
                    }
                    wake = retryAt;
                }
            }
            if (pipe_ && sent_ != wanted) {
                auto& times = times_[{number_, server_}];
                while (!times.empty() && now - times.front() >= kWindow) times.pop_front();
                if (times.size() < kBurst) {
                    times.push_back(now);
                    sent_ = wanted;
                    if (answers_) asked_.emplace_back(wanted, now);
                    if (!pipe_.send(Pipe::Frame, "{\"cmd\":\"SET_ACTIVITY\",\"args\":{\"pid\":" + std::to_string(pid) +
                                                     ",\"activity\":" + (activity.empty() ? "null" : activity) +
                                                     "},\"nonce\":\"" + std::to_string(wanted) + "\"}"))
                        drop(Missing);
                    continue;
                }
                wake = times.front() + kWindow;
            }
            if (pipe_ && !asked_.empty()) wake = std::min(wake, asked_.front().second + kAnswer);

            HANDLE events[] = {stop_.get(), changed_.get(), pipe_.readable()};
            const ULONGLONG from = GetTickCount64();
            const DWORD woke = WaitForMultipleObjects(pipe_ ? 3 : 2, events, FALSE,
                                                      wake > from ? static_cast<DWORD>(wake - from) : 0);
            if (woke == WAIT_OBJECT_0 || woke == WAIT_FAILED) break;
            if (woke == WAIT_OBJECT_0 + 2) {
                bool ready = false;
                if (!pipe_.receive() || !handle(ready)) {
                    drop(Missing);
                    retryAt = GetTickCount64() + 1000;
                }
            }
        }
        // Closing the connection takes the status away.
        pipe_.close();
    }

    void drop(State next) {
        pipe_.close();
        connectedAs_.clear();
        sent_ = 0;
        asked_.clear();
        answers_ = false;
        state = next;
    }

    bool connect(const std::string& client) {
        State result = Missing;
        for (int turn = 0; turn <= 10; ++turn) {
            const int number = turn < 10 ? turn : avoid_;
            if (number < 0 || (turn < 10 && number == avoid_) || !pipe_.open(number)) continue;
            if (greet(client)) {
                const ULONGLONG now = GetTickCount64();
                std::erase_if(times_, [now](const auto& one) {
                    return one.second.empty() || now - one.second.back() >= kWindow;
                });
                number_ = number;
                server_ = pipe_.server();
                avoid_ = -1;
                connectedAs_ = client;
                sent_ = 0;
                state = Connected;
                return true;
            }
            result = Refused;
            pipe_.close();
            if (WaitForSingleObject(stop_.get(), 0) == WAIT_OBJECT_0) break;
        }
        state = result;
        return false;
    }

    bool greet(const std::string& client) {
        if (!pipe_.send(Pipe::Handshake, "{\"v\":1,\"client_id\":\"" + client + "\"}")) return false;
        const ULONGLONG deadline = GetTickCount64() + 5000;
        for (bool ready = false; !ready;) {
            const ULONGLONG now = GetTickCount64();
            HANDLE events[] = {stop_.get(), pipe_.readable()};
            if (now >= deadline || WaitForMultipleObjects(2, events, FALSE, static_cast<DWORD>(deadline - now)) !=
                                       WAIT_OBJECT_0 + 1)
                return false;
            if (!pipe_.receive() || !handle(ready)) return false;
        }
        return true;
    }

    // Quotes inside song titles arrive escaped, so these exact texts only ever come from Discord itself.
    bool handle(bool& ready) {
        std::uint32_t kind = 0;
        std::string body;
        bool broken = false;
        while (pipe_.next(kind, body, broken)) {
            if (kind == Pipe::Close) return false;
            if (kind == Pipe::Ping && !pipe_.send(Pipe::Pong, body)) return false;
            if (kind != Pipe::Frame) continue;
            if (const auto at = body.find("\"nonce\":\""); at != std::string::npos) {
                // Answers come in order, so this one also settles everything asked before it.
                const auto answered = std::strtoull(body.c_str() + at + 9, nullptr, 10);
                while (!asked_.empty() && asked_.front().first <= answered) asked_.pop_front();
                answers_ = true;
            }
            if (body.find("\"evt\":\"READY\"") != std::string::npos) ready = true;
            if (body.find("\"evt\":\"ERROR\"") != std::string::npos) {
                std::lock_guard lock(mutex_);
                if (body.find("\"nonce\":\"" + std::to_string(wanted_) + "\"") != std::string::npos) rejected = true;
            }
        }
        return !broken;
    }

    std::mutex mutex_;
    std::string client_, activity_;
    DWORD pid_ = 0;
    unsigned long long wanted_ = 1;

    Pipe pipe_;
    std::string connectedAs_;
    unsigned long long sent_ = 0;
    // Each Discord counts the changes for itself, also while another one is in use.
    std::map<std::pair<int, ULONG>, std::deque<ULONGLONG>> times_;
    // The Discord in use, and one to try last.
    int number_ = -1, avoid_ = -1;
    ULONG server_ = 0;
    // Number and time of each change it has not answered yet. Only kept for one that does answer.
    std::deque<std::pair<unsigned long long, ULONGLONG>> asked_;
    bool answers_ = false;

    Handle stop_{CreateEventW(nullptr, TRUE, FALSE, nullptr)};
    Handle changed_{CreateEventW(nullptr, FALSE, FALSE, nullptr)};
    std::thread thread_;
};
