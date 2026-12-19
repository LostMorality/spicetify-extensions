// Stereo look-ahead peak limiter.
//
// Turning music up past full scale clips it, which is the crackle cheap boosters have. This
// looks 5 ms ahead, eases the level down before a peak arrives and lets it back up slowly.
// Nothing above the ceiling ever leaves it, and quieter passages pass through untouched.
#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <vector>

class Limiter {
public:
    explicit Limiter(double rate, float ceiling = 0.966f, double lookahead = 0.005, double release = 0.2)
        : size_(std::max<std::size_t>(2, static_cast<std::size_t>(rate * lookahead))),
          ceiling_(ceiling),
          release_(1.0 - std::exp(-1.0 / (rate * release))),
          left_(size_), right_(size_), average_(size_, 1.0), sum_(static_cast<double>(size_)),
          minValue_(size_ + 1), minFrame_(size_ + 1) {}

    std::size_t delay() const { return size_ - 1; }

    // Gain applied to the most recent output frame, 1 when the limiter is idle.
    float gain() const { return static_cast<float>(applied_); }

    void process(float& left, float& right) {
        if (!std::isfinite(left)) left = 0;
        if (!std::isfinite(right)) right = 0;
        const double peak = std::max(std::fabs(left), std::fabs(right));
        const double needed = peak > ceiling_ ? ceiling_ / peak : 1.0;

        // Lowest gain any frame in the look-ahead window needs.
        while (count_ && minValue_[slot(count_ - 1)] >= needed) --count_;
        minValue_[slot(count_)] = needed;
        minFrame_[slot(count_)] = frame_;
        ++count_;
        if (minFrame_[head_] + size_ <= frame_) {
            head_ = (head_ + 1) % minValue_.size();
            --count_;
        }
        const double lowest = minValue_[head_];
        envelope_ = lowest < envelope_ ? lowest : envelope_ + (lowest - envelope_) * release_;

        // Averaging over the same window turns the step into a ramp that ends on time.
        sum_ += envelope_ - average_[write_];
        average_[write_] = envelope_;
        left_[write_] = left;
        right_[write_] = right;
        write_ = (write_ + 1) % size_;
        if (write_ == 0) {
            sum_ = 0;
            for (double value : average_) sum_ += value;
        }
        applied_ = std::min(1.0, sum_ / static_cast<double>(size_));
        left = std::clamp(static_cast<float>(left_[write_] * applied_), -ceiling_, ceiling_);
        right = std::clamp(static_cast<float>(right_[write_] * applied_), -ceiling_, ceiling_);
        ++frame_;
    }

private:
    std::size_t slot(std::size_t offset) const { return (head_ + offset) % minValue_.size(); }

    std::size_t size_;
    float ceiling_;
    double release_;
    std::vector<float> left_, right_;
    std::vector<double> average_;
    double sum_;
    std::vector<double> minValue_;
    std::vector<unsigned long long> minFrame_;
    std::size_t head_ = 0, count_ = 0, write_ = 0;
    unsigned long long frame_ = 0;
    double envelope_ = 1.0, applied_ = 1.0;
};
