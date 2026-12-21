# Risk Recon (In Progress)

## Python simulator

Run the Monte Carlo simulation from the terminal:

```powershell
python scripts/simulator-base.py
python scripts/simulator-base.py analysis/exports 10000 252 42
```

The script needs NumPy. With no arguments it loads the defaults from the notebook's exported model. The optional positional arguments are the model directory, path count, trading days, and seed. Like C++, it prints terminal risk metrics and simulation time without writing files. Plots, daily percentiles, and precision checks stay in the notebook.

## C++ simulators

Build with CMake and a C++20 compiler, then run from the repository root:

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
```

From PowerShell with Ninja or MinGW Makefiles, the executables are under `build/`. With Visual Studio or Ninja Multi-Config, they are under `build/Release/` instead.

[Simulator I](src/simulator-I.cpp) uses vectors for the means and weights, string references for argument parsing, and copies completed CSV rows into storage. [Simulator II](src/simulator-II.cpp) uses fixed-size arrays, string views, and constructs rows in place. [Simulator III](src/simulator-III.cpp) builds on II and replaces the standard-library normal sampler with Ziggurat. III uses the same portfolio model, but does not reproduce I and II's individual paths even with the same seed.
[Simulator IV](src/simulator-IV.cpp) builds on III and splits independent paths across workers. Each worker has its own random generator and writes directly to its slice of the terminal returns. Risk metrics are computed after all workers finish.

The default run uses 1,000,000 paths, 252 trading days, and seed 42. For a quick Ninja or MinGW run:

```powershell
.\build\risk-recon-I.exe analysis/exports 10000 252 42
.\build\risk-recon-II.exe analysis/exports 10000 252 42
.\build\risk-recon-III.exe analysis/exports 10000 252 42
.\build\risk-recon-IV.exe analysis/exports 10000 252 42 4
```

The optional positional arguments are the model directory, path count, horizon in trading days, and seed. Simulator IV accepts a fifth argument, `[workers]`, which defaults to `4`. The worker count must be positive and is capped at the number of paths. One-worker mode preserves III's random sequence. Using more workers changes the random sample; rerunning with the same seed and worker count reproduces it for the same build and inputs.

The executable reads the notebook's labeled mean, Cholesky, and portfolio weight CSVs in [analysis/exports](analysis/exports). It reports mean cumulative return, probability of loss, 95% VaR, 95% expected shortfall, and simulation-only throughput. It keeps terminal returns, not the daily path histories. The C++ random stream differs from NumPy's, so compare risk estimates within sampling error rather than expecting identical paths.

### Comparing timings

All timers start after model loading and stop when terminal returns are ready. They include RNG setup, simulation allocations, draws, and wealth updates (plus thread startup and joining when IV uses multiple workers), but not summary statistics or printing. C++ loops over paths first; NumPy loops over days first and its BLAS library may use multiple threads. For a one-thread comparison, run IV with `1` worker and set and verify the appropriate BLAS thread limit before launching Python.

To measure how IV scales, keep the model, path count, horizon, and seed fixed and vary only the worker count (`1`, `2`, `4`, and so on). Use a Release build, run each configuration several times, and compare median simulation times.
