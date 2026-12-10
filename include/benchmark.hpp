#pragma once

#include "processor.hpp"

#include <opencv2/core.hpp>

#include <string>
#include <vector>

struct BenchmarkResult
{
    Filter filter;
    int numThreads;
    double sequentialMilliseconds;
    double parallelMilliseconds;
    double speedup;
    bool outputsEquivalent;
};

struct FilterBenchmark
{
    std::vector<BenchmarkResult> results;
    cv::Mat sequentialOutput;
    cv::Mat lastParallelOutput;
};

std::vector<int> defaultThreadCounts();

FilterBenchmark benchmarkThreadCounts(
    const cv::Mat &input,
    Filter filter,
    const std::vector<int> &threadCounts);

void writeBenchmarkResults(
    const std::string &filePath,
    const std::vector<BenchmarkResult> &results);
