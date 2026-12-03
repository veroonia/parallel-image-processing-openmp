# Parallel Image Processing with OpenMP

This project compares sequential and OpenMP implementations of Gaussian blur
and Sobel edge detection.

## How to run

1. Install Visual Studio with the **Desktop development with C++** workload.
2. Open Visual Studio.
3. Select **File > Open > Folder**.
4. Open the `parallel-image-processing-openmp` folder.
5. Wait for CMake to finish configuring the project. The first setup can take
   several minutes because it installs OpenCV.
6. From **Select Startup Item**, choose `image_processor.exe`.
7. Click the green Run button.

If `image_processor.exe` does not appear, select
**Project > Delete Cache and Reconfigure**, then wait for CMake to finish.

## Output

The program saves the processed images and benchmark results in:

```text
images/output
```

To generate the performance chart, open Developer PowerShell in Visual Studio
and run:

```powershell
python scripts\plot_results.py images\output\benchmark_results.csv --output images\output\performance.png
```

The chart will be saved as `images/output/performance.png`.

## Browser interface

Build `image_processor`, then start the local UI with Python 3:

```powershell
python ui/server.py --processor path/to/image_processor.exe
```

Open `http://127.0.0.1:8765`. Choose an image, drop one onto the upload area,
or select **Use sample**. Select **Run pipeline** to see the processing
checklist, four labeled output images, and benchmark timings. You can download
the results as a CSV.

For the MSYS2 UCRT64 setup, these PowerShell commands build and start the UI:

```powershell
$env:Path = 'C:\msys64\ucrt64\bin;' + $env:Path
cmake -S . -B build/ui -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_TOOLCHAIN_FILE=" "-DCMAKE_PREFIX_PATH=C:/msys64/ucrt64" "-DCMAKE_CXX_COMPILER=C:/msys64/ucrt64/bin/g++.exe"
cmake --build build/ui
python ui/server.py --processor build/ui/image_processor.exe
```

The upload limit is 12 MB and 32 megapixels. PNG works with the project's
OpenCV configuration. Other formats depend on the codecs in your OpenCV build.
The UI processes each upload locally in a temporary folder.
