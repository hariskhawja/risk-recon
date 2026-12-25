# Risk Recon

Risk Recon estimates the downside risk of an equal-weight ETF portfolio and benchmarks four C++ implementations of the same Monte Carlo model. **Simulator IV with 12 workers reached 272,499 paths/s versus NumPy’s 43,196 paths/s — a 6.31× speedup** on this workload and machine.

## 1. Portfolio risk analysis

The [historical analysis](analysis/data.ipynb) used 4,232 daily return observations for GLD, IWM, QQQ, SPY, and TLT. The strongest positive correlations were **QQQ–SPY (0.930)**, **IWM–SPY (0.881)**, and **IWM–QQQ (0.792)**. TLT was negatively correlated with those three equity ETFs (−0.217 to −0.283) in the sample.

![Heatmap of historical ETF daily return correlations](analysis/etf-correlations.png)

The [simulation notebook](analysis/simulation.ipynb) uses a Cholesky factor of the historical covariance matrix to turn five independent normal shocks into correlated shocks. Adding the historical means gives five simulated ETF returns per day. The portfolio applies a fixed **20% weight per ETF** daily and compounds returns over **252 trading days** on each of **1,000,000 independent paths** (seed 42).

![Simulated portfolio paths and terminal return distribution](analysis/portfolio-simulation.png)

| 252-day portfolio metric | Estimate | 95% Monte Carlo margin | Target margin |
| --- | ---: | ---: | ---: |
| Mean cumulative return | 12.331% | 0.026 pp | 0.100 pp |
| Probability of a loss | 18.018% | 0.075 pp | 0.500 pp |
| 95% Value at Risk (VaR) | 8.380% | 0.047 pp | 0.200 pp |
| 95% Expected Shortfall (ES) | 12.745% | 0.050 pp | 0.200 pp |

VaR is the loss cutoff for the worst 5% of terminal outcomes; expected shortfall is the average loss in that tail. At one million paths, all four estimates met their precision targets. The margins are in percentage points and measure **simulation noise under the fitted model**, not uncertainty about future markets.

## 2. Monte Carlo optimization

1. **[NumPy baseline](scripts/simulator-base.py):** Vectorizes across paths one day at a time. Normal draws and array operations run in compiled native code, and matrix products can use an optimized BLAS backend. This is a comparison against vectorized NumPy, not a Python loop over paths.
2. **[Simulator I](src/simulator-I.cpp) → [Simulator II](src/simulator-II.cpp):** Ported the model to C++20, then used AI-assisted review to improve the implementation. II uses fixed-size arrays for means and weights, string views to avoid temporary strings during argument parsing, and in-place construction for CSV rows. The C++ simulation processes one path at a time, reusing a five-element vector for the independent normal draws on each trading day rather than building daily arrays for all paths.
3. **[Simulator III](src/simulator-III.cpp):** Profiling showed that normal sampling and RNG took **62.6%** of II’s instrumented runtime. III switched from `std::normal_distribution` to Ziggurat, which uses precomputed tables and cheap acceptance checks for most draws, reserving expensive transcendental calculations for less common cases.
4. **[Simulator IV](src/simulator-IV.cpp):** Splits independent paths among workers. Each worker reads the shared model, owns its RNG, and writes to its own slice of the terminal-return vector. The benchmark compares **6, 8, 10, and 12 workers**.

![Simulator II profile showing time spent on normal sampling, portfolio calculations, and other costs](analysis/profile/simulator-II-profile.svg)

See also the [Simulator III profile](analysis/profile/simulator-III-profile.svg). The profiles show time allocation within instrumented runs; the throughput benchmark uses uninstrumented runs.

![Median simulation throughput for NumPy and C++ simulators across five trials per configuration](analysis/profile/simulator-benchmark.svg)

The [benchmark data](analysis/profile/simulator-benchmark.json) records five trials per configuration, run sequentially and alternating forward and reverse order between rounds. Each trial used 1,000,000 paths, 252 days, and seed 42. The chart compares median **simulation-only** throughput, excluding model loading and summary statistics. On this benchmark, Simulator IV with 12 workers outperformed the vectorized NumPy baseline by 6.31× in median simulation throughput.

## Run locally

### Python simulator

Run the Monte Carlo simulation from the terminal:

```powershell
python scripts/simulator-base.py
python scripts/simulator-base.py analysis/exports 10000 252 42
```

The script needs NumPy. With no arguments it loads the defaults from the notebook's exported model. The optional positional arguments are the model directory, path count, trading days, and seed. Like C++, it prints terminal risk metrics and simulation time without writing files. Plots, daily percentiles, and precision checks stay in the notebook.

### C++ simulators

Build with CMake and a C++20 compiler, then run from the repository root:

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
```

From PowerShell with Ninja or MinGW Makefiles, the executables are under `build/`. With Visual Studio or Ninja Multi-Config, they are under `build/Release/` instead.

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
