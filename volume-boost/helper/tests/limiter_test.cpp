// Checks the two promises the limiter makes: it never lets a peak through, and it leaves
// anything below the ceiling exactly as it was.
#include <cmath>
#include <cstdio>
#include <limits>
#include <random>

#include "limiter.hpp"

static int failures = 0;
static void check(bool passed, const char* name, double value) {
    std::printf("%s  %s (%.6f)\n", passed ? "ok  " : "FAIL", name, value);
    failures += !passed;
}

int main() {
    constexpr double pi = 3.14159265358979323846;
    for (double rate : {44100.0, 48000.0, 96000.0, 192000.0}) {
        std::printf("%.0f Hz\n", rate);
        const int total = static_cast<int>(rate) * 4;
        std::mt19937 random(7);
        std::uniform_real_distribution<float> noise(-1.0f, 1.0f);

        float highest = 0;
        Limiter loud(rate);
        for (int i = 0; i < total; ++i) {
            const float burst = (i / 3000) % 3 == 0 ? 2.0f : 0.3f;
            float left = noise(random) * burst, right = i % 9973 == 0 ? 4.0f : noise(random) * burst;
            loud.process(left, right);
            highest = std::max({highest, std::fabs(left), std::fabs(right)});
        }
        check(highest <= 0.966f, "peaks stay under the ceiling", highest);

        Limiter quiet(rate);
        std::vector<float> sent;
        float worst = 0;
        for (int i = 0; i < total; ++i) {
            float left = noise(random) * 0.96f, right = left;
            sent.push_back(left);
            quiet.process(left, right);
            if (i >= static_cast<int>(quiet.delay())) worst = std::max(worst, std::fabs(left - sent[i - quiet.delay()]));
        }
        check(worst == 0.0f, "quiet sound is untouched", worst);

        // A 60 Hz tone at +6 dB, compared with the best matching pure tone.
        Limiter bass(rate);
        double in = 0, sine = 0, cosine = 0;
        int counted = 0;
        for (int i = 0; i < total; ++i) {
            const double angle = 2 * pi * 60 * i / rate;
            float left = static_cast<float>(2.0 * std::sin(angle)), right = left;
            bass.process(left, right);
            if (i < total / 2) continue;
            in += left * left;
            sine += left * std::sin(angle);
            cosine += left * std::cos(angle);
            ++counted;
        }
        const double tone = 2 * (sine * sine + cosine * cosine) / counted;
        const double distortion = std::sqrt(std::max(0.0, in - tone) / tone) * 100;
        check(distortion < 1.0, "bass distortion at +6 dB, percent", distortion);

        Limiter broken(rate);
        float bad = 0;
        for (int i = 0; i < 2000; ++i) {
            float left = i == 100 ? std::numeric_limits<float>::quiet_NaN() : 0.5f, right = i == 200 ? INFINITY : 0.5f;
            broken.process(left, right);
            if (!std::isfinite(left) || !std::isfinite(right)) bad = 1;
        }
        check(bad == 0, "bad samples are dropped", bad);
    }
    return failures ? 1 : 0;
}
