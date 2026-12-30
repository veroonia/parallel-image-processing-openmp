<div align="center">

# Parallel Image Processing with OpenMP

Gaussian blur and Sobel edge detection in C++, run sequentially and in parallel,<br>
then timed and compared pixel by pixel.

![C++17](https://img.shields.io/badge/C%2B%2B-17-00599C?style=flat-square&logo=cplusplus&logoColor=white)
![OpenMP](https://img.shields.io/badge/OpenMP-parallel-2370CD?style=flat-square)
![OpenCV](https://img.shields.io/badge/OpenCV-image%20I%2FO-5C3EE8?style=flat-square&logo=opencv&logoColor=white)
![CMake 3.20+](https://img.shields.io/badge/CMake-3.20%2B-064F8C?style=flat-square&logo=cmake&logoColor=white)
![Python 3](https://img.shields.io/badge/Python-3-3776AB?style=flat-square&logo=python&logoColor=white)

[Results](#results) •
[How it works](#how-it-works) •
[Getting started](#getting-started) •
[Browser interface](#browser-interface) •
[Tests](#tests)

<img src="docs/images/banner.png" alt="A photo of an open book split into three parts: the original, the Gaussian blur output and the Sobel edge output" width="100%">

</div>

## Overview

This project measures how much OpenMP speeds up two common image filters. Each filter runs once
sequentially, then in parallel with 1, 2, 4 and 8 threads.

- **Filters written from scratch.** The 3×3 convolutions are plain C++. OpenCV only loads, stores and saves images.
- **Verified output.** Every parallel result must match the sequential result exactly, or the program stops with an error.
- **Built-in benchmark.** Each run saves its timings and speedups to a CSV file, and a Python script turns them into a chart.
- **Browser interface.** Upload an image, follow each step, and compare the results on a local page.

## Results

On a 23-megapixel image, 8 threads made Sobel **3.4× faster** and Gaussian blur **2.5× faster**.

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/speedup-dark.svg">
  <img src="docs/images/speedup-light.svg" alt="Line chart of median speedup at 1, 2, 4 and 8 threads. Sobel reaches 3.4 times and Gaussian blur reaches 2.5 times at 8 threads." width="760">
</picture>
</div>

Speedup is the sequential time divided by the parallel time, so higher is better.

| Image | Filter | Sequential time | 1 thread | 2 threads | 4 threads | 8 threads |
|:--|:--|--:|--:|--:|--:|--:|
| Large, 5920 × 3944 | Gaussian blur | 200 ms | 0.87× | 1.14× | 2.04× | **2.52×** |
| Large, 5920 × 3944 | Sobel edges | 368 ms | 0.99× | 1.62× | 2.59× | **3.42×** |
| Sample, 740 × 493 | Gaussian blur | 4.4 ms | 0.93× | 0.94× | **1.36×** | 1.25× |
| Sample, 740 × 493 | Sobel edges | 5.1 ms | 0.96× | 1.46× | 1.54× | **1.55×** |

**Image size matters.** The sample image takes only a few milliseconds to process, so the cost of
managing threads cancels out much of the gain. The large image gives each thread enough work to pay off.

<details>
<summary><b>How these numbers were measured</b></summary>

<br>

- **Hardware:** Intel Core i9-13900H (14 cores, 20 threads), Windows 11
- **Build:** GCC 16.2, CMake Release configuration, OpenCV 5.0
- **Method:** all values are medians, from 11 runs on the large image and 31 on the sample
- **Large image:** the sample image enlarged 8× in each direction

Timings vary between runs. At 8 threads on the large image, individual speedups ranged from 1.7× to 4.1×
for Gaussian blur and from 2.4× to 4.4× for Sobel. Expect different numbers on your machine.

</details>

## How it works

```mermaid
flowchart LR
    A[Input image] --> B[Load as<br>grayscale]
    B --> C[Sequential run]
    B --> D[OpenMP runs<br>1, 2, 4, 8 threads]
    C --> E{Every pixel<br>identical?}
    D --> E
    E -- Yes --> F[Save images<br>and timings]
    E -- No --> G[Stop with<br>an error]
```

### The filters

Both filters compute each output pixel from its 3×3 neighborhood. These close-ups show the effect on a
small area of the sample image:

| Original | Gaussian blur | Sobel edges |
|:--:|:--:|:--:|
| ![Close-up of the original page](docs/images/zoom-original.png) | ![The same area after Gaussian blur](docs/images/zoom-gaussian.png) | ![The same area after Sobel edge detection](docs/images/zoom-sobel.png) |
| Input | Smooths noise and fine detail | Highlights sharp changes in brightness |

Gaussian blur uses the weights $K_G$. Sobel uses $K_x$ and $K_y$ to find the horizontal and vertical
gradients, $g_x$ and $g_y$, then combines them into an edge strength of $\sqrt{g_x^2 + g_y^2}$, capped at 255.

```math
K_G = \frac{1}{16}\begin{bmatrix} 1 & 2 & 1 \\ 2 & 4 & 2 \\ 1 & 2 & 1 \end{bmatrix}
\qquad
K_x = \begin{bmatrix} -1 & 0 & 1 \\ -2 & 0 & 2 \\ -1 & 0 & 1 \end{bmatrix}
\qquad
K_y = \begin{bmatrix} -1 & -2 & -1 \\ 0 & 0 & 0 \\ 1 & 2 & 1 \end{bmatrix}
```

The outermost pixels have no complete neighborhood, so they keep their original values.

### The parallel loop

Each output pixel depends only on the input image, so rows can be processed in any order without locks.
OpenMP divides the rows evenly between the threads:

```cpp
#pragma omp parallel for num_threads(numThreads) schedule(static)
for (int y = 1; y < source.rows - 1; ++y)
{
    for (int x = 1; x < source.cols - 1; ++x)
    {
        output.at<unsigned char>(y, x) = processPixel(source, y, x, filter);
    }
}
```

The full version is in [`src/processor.cpp`](src/processor.cpp).

## Getting started

These instructions are for Windows. Start by cloning the repository:

```powershell
git clone https://github.com/veroonia/parallel-image-processing-openmp.git
cd parallel-image-processing-openmp
```

### Option 1: Visual Studio

1. Install Visual Studio with the **Desktop development with C++** workload.
2. Select **File > Open > Folder** and open the `parallel-image-processing-openmp` folder.
3. Wait for CMake to finish configuring. The first time can take several minutes because it installs OpenCV.
4. From **Select Startup Item**, choose `image_processor.exe`.
5. Click the green **Run** button.

> [!TIP]
> Use a Release configuration when you compare timings. Debug builds are much slower.

If `image_processor.exe` does not appear, select **Project > Delete Cache and Reconfigure**, then wait for
CMake to finish.

### Option 2: MSYS2 UCRT64

Install the tools from an MSYS2 terminal:

```bash
pacman -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-opencv
```

Then build and run from PowerShell, in the project folder:

```powershell
$env:Path = 'C:\msys64\ucrt64\bin;' + $env:Path
cmake -S . -B build/ui -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_TOOLCHAIN_FILE=" "-DCMAKE_PREFIX_PATH=C:/msys64/ucrt64" "-DCMAKE_CXX_COMPILER=C:/msys64/ucrt64/bin/g++.exe"
cmake --build build/ui
.\build\ui\image_processor.exe
```

### Output

The program reads `images/input/img1.png` and writes its results to `images/output`:

| File | Contents |
|:--|:--|
| `gaussian_sequential.png`, `gaussian_parallel.png` | Gaussian blur results |
| `sobel_sequential.png`, `sobel_parallel.png` | Sobel edge detection results |
| `benchmark_results.csv` | Timings, speedups and pixel checks for each thread count |

To process your own image, replace `images/input/img1.png` or use the [browser interface](#browser-interface).

### Performance chart

Create a chart from the latest benchmark with Python 3 and Matplotlib:

```powershell
python -m pip install matplotlib
python scripts\plot_results.py images\output\benchmark_results.csv --output images\output\performance.png
```

If you used MSYS2, run these commands in a new terminal so that `python` is your regular Python installation.

## Browser interface

Image Workbench runs the same C++ program from a local web page. It needs Python 3 and no extra packages.

<img src="docs/images/ui-pipeline.png" alt="Image Workbench with the sample image loaded and all five processing steps marked as done" width="100%">

1. Build `image_processor`, then start the server with the path to your build:

   ```powershell
   python ui/server.py --processor build/ui/image_processor.exe
   ```

2. Open <http://127.0.0.1:8765>.
3. Choose an image, drop one onto the upload area, or select **Use sample**.
4. Select **Run pipeline**.

The page then shows the four output images, a speedup chart and a timing table, which you can download as a CSV.

<details>
<summary><b>See the results page</b></summary>

<br>

<img src="docs/images/ui-results.png" alt="Results page with four output images, a speedup chart and a table of benchmark timings" width="100%">

</details>

- **Privacy:** images are processed on your computer in a temporary folder.
- **Limits:** uploads can be up to 12 MB and 32 megapixels.
- **Formats:** PNG always works. Other formats depend on your OpenCV build.
- **Port:** add `--port` to use a port other than 8765.

## Tests

The tests check both filters against known results. After building with MSYS2, run them from the same terminal:

```powershell
ctest --test-dir build/ui --output-on-failure
```

| Test | What it checks |
|:--|:--|
| `gaussian_test` | The blurred value of a single bright pixel, and a full pass over the sample image |
| `sobel_test` | Flat areas, horizontal and vertical edges, combined gradients, and the 255 limit |

In Visual Studio, run them from **Test > Test Explorer**.

## Project structure

```text
parallel-image-processing-openmp/
├── include/               Header files
├── src/
│   ├── main.cpp           Runs the full pipeline
│   ├── processor.cpp      Sequential and OpenMP loops
│   ├── gaussian.cpp       Gaussian blur for one pixel
│   ├── sobel.cpp          Sobel edge strength for one pixel
│   └── benchmark.cpp      Timing, pixel comparison and CSV export
├── tests/                 Filter tests
├── scripts/
│   └── plot_results.py    Performance chart
├── ui/                    Browser interface and local server
├── images/                Sample input and generated output
├── docs/images/           Images used in this README
├── CMakeLists.txt         Build configuration
└── vcpkg.json             OpenCV dependency for Visual Studio
```

## Authors

Created by **Veronia Sameh** and **Norhan Khaled**.
