#!/usr/bin/env python3
"""Simulate ETF portfolio returns from the exported model."""

import argparse
import json
from pathlib import Path
from time import perf_counter

import numpy as np

def simulate(means, cholesky, weights, paths, days, seed):
    rng = np.random.default_rng(seed)
    wealth = np.ones(paths)

    for _ in range(days):
        shocks = rng.standard_normal((paths, len(means)))
        asset_returns = means + shocks @ cholesky.T

        if not np.isfinite(asset_returns).all() or (asset_returns < -1.0).any():
            raise ValueError("Normal model generated an invalid ETF return.")
        
        wealth *= 1.0 + asset_returns @ weights

    if not np.isfinite(wealth).all() or (wealth < 0.0).any():
        raise ValueError("Simulation generated invalid terminal wealth.")
    
    return wealth - 1.0

def main():
    model_directory = Path(__file__).resolve().parents[1] / "analysis/exports"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_directory", nargs="?", type=Path, default=model_directory)
    parser.add_argument("paths", nargs="?", type=int)
    parser.add_argument("days", nargs="?", type=int)
    parser.add_argument("seed", nargs="?", type=int)
    args = parser.parse_args()

    try:
        model = json.loads((args.model_directory / "model.json").read_text(encoding="utf-8"))
        settings = model["simulation"]
        paths = settings["paths"] if args.paths is None else args.paths
        days = settings["trading_days"] if args.days is None else args.days
        seed = settings["seed"] if args.seed is None else args.seed
        
        if paths < 1 or days < 1 or seed < 0:
            parser.error("path and day counts must be positive, and seed must be nonnegative")

        means = np.asarray(model["mean_daily_returns"])
        cholesky = np.asarray(model["cholesky_lower"])
        weights = np.asarray(model["weights"])
        start = perf_counter()
        returns = simulate(means, cholesky, weights, paths, days, seed)
        elapsed = perf_counter() - start

    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")

    losses = -returns
    var = np.quantile(losses, 0.95)
    shortfall = var + np.maximum(losses - var, 0).mean() / 0.05

    print("Simulator: Python Simulator")
    print(f"{paths} paths x {days} trading days (seed {seed})")
    print(f"Mean Cumulative Return: {returns.mean():.4%}")
    print(f"Probability of Loss: {(returns < 0).mean():.4%}")
    print(f"95% VaR: {var:.4%}")
    print(f"95% Expected Shortfall: {shortfall:.4%}")
    print(f"Simulation Only: {elapsed:.4f} Seconds ({paths / elapsed:.0f} paths/second)")


if __name__ == "__main__":
    main()
