#include "sobel.hpp"

#include <algorithm>
#include <array>
#include <iostream>

namespace
{
struct TestCase
{
    const char *name;
    std::array<unsigned char, 9> pixels;
    int expected;
};
}

int main()
{
    const TestCase cases[] = {
        {"uniform image", {50, 50, 50, 50, 50, 50, 50, 50, 50}, 0},
        // A horizontal brightness change of 40 produces a gradient of 4 * 40.
        {"vertical edge", {0, 0, 40, 0, 0, 40, 0, 0, 40}, 160},
        {"horizontal edge", {0, 0, 0, 0, 0, 0, 30, 30, 30}, 120},
        // The two gradients are 160 and 120, so their magnitude is 200.
        {"change in both directions", {0, 20, 40, 15, 35, 55, 30, 50, 70}, 200},
        {"high-contrast edge", {255, 0, 0, 255, 0, 0, 255, 0, 0}, 255},
    };

    for (const TestCase &test : cases)
    {
        cv::Mat image(3, 3, CV_8UC1);
        std::copy(test.pixels.begin(), test.pixels.end(), image.ptr<unsigned char>());
        const int actual = sobelPixel(image, 1, 1);
        if (actual != test.expected)
        {
            std::cerr << test.name << ": expected " << test.expected
                      << ", got " << actual << '\n';
            return 1;
        }
    }
    return 0;
}
