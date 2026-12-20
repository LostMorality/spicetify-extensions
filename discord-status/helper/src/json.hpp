// Checks that a text is one complete JSON object, so it can be placed inside a larger message as it is.
#pragma once
#include <cstddef>
#include <cstring>
#include <string>

namespace json {

class Checker {
public:
    explicit Checker(const std::string& text) : text_(text) {}
    bool object() {
        space();
        if (peek() != '{' || !value(0)) return false;
        space();
        return at_ == text_.size();
    }

private:
    char peek() const { return at_ < text_.size() ? text_[at_] : '\0'; }
    bool take(char wanted) {
        if (peek() != wanted) return false;
        ++at_;
        return true;
    }
    void space() {
        while (at_ < text_.size() && std::strchr(" \t\r\n", text_[at_]) && text_[at_]) ++at_;
    }
    bool word(const char* wanted) {
        const std::size_t length = std::strlen(wanted);
        if (text_.compare(at_, length, wanted) != 0) return false;
        at_ += length;
        return true;
    }
    bool digits() {
        const std::size_t from = at_;
        while (peek() >= '0' && peek() <= '9') ++at_;
        return at_ > from;
    }
    bool number() {
        take('-');
        if (!take('0') && !digits()) return false;
        if (take('.') && !digits()) return false;
        if (peek() == 'e' || peek() == 'E') {
            ++at_;
            if (!take('+')) take('-');
            return digits();
        }
        return true;
    }
    bool string() {
        if (!take('"')) return false;
        while (at_ < text_.size()) {
            const unsigned char c = static_cast<unsigned char>(text_[at_++]);
            if (c == '"') return true;
            if (c < 0x20) return false;
            if (c != '\\') continue;
            const char escape = peek();
            if (!escape || !std::strchr("\"\\/bfnrtu", escape)) return false;
            ++at_;
            if (escape != 'u') continue;
            for (int i = 0; i < 4; ++i, ++at_)
                if (!peek() || !std::strchr("0123456789abcdefABCDEF", peek())) return false;
        }
        return false;
    }
    bool list(char close, bool named, int depth) {
        ++at_;
        space();
        if (take(close)) return true;
        do {
            space();
            if (named) {
                if (!string()) return false;
                space();
                if (!take(':')) return false;
            }
            if (!value(depth + 1)) return false;
            space();
        } while (take(','));
        return take(close);
    }
    bool value(int depth) {
        if (depth > 16) return false;
        space();
        switch (peek()) {
            case '{': return list('}', true, depth);
            case '[': return list(']', false, depth);
            case '"': return string();
            case 't': return word("true");
            case 'f': return word("false");
            case 'n': return word("null");
            default: return number();
        }
    }

    const std::string& text_;
    std::size_t at_ = 0;
};

inline bool isObject(const std::string& text) { return Checker(text).object(); }

}  // namespace json
