#include "json.hpp"

#include <cstdio>

int main() {
    const char* good[] = {
        "{}", " { } ", R"({"a":1})", R"({"a":-0.5e+3,"b":[1,"x",{"c":null}],"d":true})", R"({"a":"\"},{\u00e9\\"})",
        "{\"a\":\"\xc3\xa9\xf0\x9f\x8e\xb5\"}", "{\r\n\t\"a\" : [ ] }", R"({"a":0})",
    };
    const char* bad[] = {
        "", "null", "[]", "1", "{", "}", "{}}", "{}{}", R"({"a":1},"pid":2,"x":{"b":1})", R"({"a"})", R"({"a":})",
        R"({"a":1,})", R"({a:1})", R"({"a":"x)", R"({"a":"\x"})", R"({"a":"\u12g4"})", "{\"a\":\"\n\"}", R"({"a":01})",
        R"({"a":1.})", R"({"a":.5})", R"({"a":tru})", R"({"a":[1,2})", R"({"a":1]})", R"({"a":-})", R"({"a":1e})",
    };
    int failed = 0;
    for (const char* text : good)
        if (!json::isObject(text)) ++failed, std::printf("should pass: %s\n", text);
    for (const char* text : bad)
        if (json::isObject(text)) ++failed, std::printf("should fail: %s\n", text);
    std::string deep;
    for (int i = 0; i < 100000; ++i) deep += "{\"a\":";
    if (json::isObject(deep)) ++failed, std::printf("deep nesting should fail\n");
    if (json::isObject(std::string("{\0}", 3))) ++failed, std::printf("zero byte should fail\n");
    std::printf(failed ? "%d failed\n" : "all passed\n", failed);
    return failed ? 1 : 0;
}
