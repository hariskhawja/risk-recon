# Risk Recon — High-Performance Portfolio Risk Engine

**Risk Recon** is a multithreaded C++ portfolio risk simulation engine that combines statistical modeling, machine learning, and high-performance computing to estimate financial risk under uncertain market conditions.

The system uses historical equity market data from Yahoo Finance to model asset returns, volatility, and correlations. These estimates are used to generate large-scale Monte Carlo simulations of potential portfolio outcomes, from which risk metrics such as **Value at Risk (VaR)** and **Conditional Value at Risk (CVaR / Expected Shortfall)** are calculated.

To incorporate machine learning, Risk Recon investigates whether data-driven volatility and covariance forecasts improve risk estimation compared to traditional historical estimators. Models are trained in Python and integrated into the C++ simulation pipeline.

A central focus of the project is **low-latency, high-throughput numerical computation**. The simulation engine is implemented in modern C++ using multithreading, cache-efficient memory layouts, SIMD vectorization, and optimized random-number generation. Sequential and parallel implementations are benchmarked to evaluate computational speedup, scalability, and tail latency.

## Core Objectives

1. **Financial Risk Modeling:** Estimate portfolio return distributions and calculate VaR and Expected Shortfall using Monte Carlo simulations.
2. **Machine Learning:** Compare traditional covariance and volatility estimators against ML-based forecasts.
3. **High-Performance C++:** Implement efficient parallel simulations using modern C++, thread-local random-number generators, and cache-aware data structures.
4. **Performance Engineering:** Benchmark simulation throughput, execution latency, parallel scaling, and numerical accuracy.
5. **Quantitative Evaluation:** Backtest risk forecasts against realized portfolio losses using historical market data.

## Technology Stack

- **C++20:** Core simulation engine, numerical computation, multithreading, and performance optimization.
- **Python:** Data acquisition, statistical analysis, ML training, and visualization.
- **NumPy / Pandas / scikit-learn:** Statistical modeling and predictive analysis.
- **Yahoo Finance (yfinance):** Historical equity and ETF market data.
- **CMake:** Build configuration and compilation.
- **Google Benchmark:** Reproducible performance measurements.

## Research Questions

- How effectively can machine learning improve volatility and portfolio risk forecasts compared with classical statistical estimators?
- How does multithreading affect the throughput and scalability of Monte Carlo risk simulations?
- What performance improvements can be achieved through cache optimization, SIMD vectorization, and reduced memory allocations?
- How do the accuracy and computational costs of different risk models compare?

## Expected Deliverables

A reproducible C++ simulation engine capable of evaluating portfolio risk across millions of Monte Carlo scenarios, accompanied by statistical backtesting, performance benchmarks, and an analysis of the trade-offs between predictive accuracy and computational efficiency.

## Additional Notes
RiskForge is primarily a high-throughput computing project rather than a true low-latency trading system. That is a strength, not a weakness. It lets you learn advanced concurrency, performance engineering, numerical methods, and financial risk modeling without recreating QuectoMM's architecture.

A genuinely impressive result would be something like "Achieved X-fold speedup for 10 million correlated portfolio simulations across N threads while maintaining consistent risk estimates" - with X and N determined by actual benchmarks, rather than assumed performance gains.

## Recommended Datasets
Ticker	ETF	                                Exposure
SPY	    SPDR S&P 500 ETF	                Broad US equities
QQQ	    Invesco QQQ Trust	                Nasdaq-100 equities
IWM	    iShares Russell 2000 ETF	        US small-cap equities
TLT	    iShares 20+ Year Treasury Bond ETF	Long-term US Treasuries
GLD	    SPDR Gold Shares	                Gold
