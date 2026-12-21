#include <algorithm>
#include <array>
#include <charconv>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <exception>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <random>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include <ziggurat.hpp>

namespace {
using csv = std::vector<std::vector<std::string>>;

// Optimization: use of std::array instead of std::vector for fixed-sized containerization
struct Model {
    static constexpr std::size_t asset_count = 5;
    std::array<double, asset_count> means{};
    std::array<double, asset_count> weights{};
    std::vector<std::vector<double>> cholesky;
};

csv read_csv(const std::filesystem::path& path) {
    std::ifstream input(path);

    if (!input) {
        throw std::runtime_error("Cannot open " + path.string());
    }

    csv rows;

    for (std::string line; std::getline(input, line);) {
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        
        // Read from string as if it was a file
        std::istringstream fields(line);

        // Optimization: each csv row is created in-place of the csv container
        auto& row = rows.emplace_back(); // Create blank vector and return ref

        for (std::string field; std::getline(fields, field, ',');) {
            row.push_back(field);
        }
    }

    if (!input.eof()) {
        throw std::runtime_error("Cannot read " + path.string());
    }

    return rows;
}

double number(const std::string& field) {
    double value;

    const auto [end, error] = std::from_chars(field.data(), field.data() + field.size(), value);

    if (error != std::errc{} || end != field.data() + field.size() || !std::isfinite(value)) {
        throw std::runtime_error("Invalid model number: " + field);
    }

    return value;
}

Model load_model(const std::filesystem::path& directory) {
    const auto means = read_csv(directory / "mean_returns.csv");
    const auto weights = read_csv(directory / "portfolio_weights.csv");
    const auto cholesky = read_csv(directory / "cholesky.csv");

    if (means.size() != Model::asset_count + 1 ||
        means[0] != csv::value_type{"ticker", "mean_daily_return"} ||
        weights.size() != means.size() || weights[0] != csv::value_type{"ticker", "weight"} ||
        cholesky.size() != means.size() || cholesky[0].size() != means.size() ||
        cholesky[0][0] != "ticker") {
        throw std::runtime_error("Invalid model CSV headers or dimensions");
    }

    Model model;

    for (std::size_t i = 1; i < means.size(); ++i) {
        if (means[i].size() != 2 || weights[i].size() != 2 ||
            cholesky[i].size() != means.size() || means[i][0].empty() ||
            means[i][0] != weights[i][0] || means[i][0] != cholesky[i][0] ||
            means[i][0] != cholesky[0][i]) {
            throw std::runtime_error("Model CSVs must have matching ticker order and dimensions");
        }

        // The CSV has a header at row 0; the first ETF goes in array slot 0
        const std::size_t asset = i - 1;
        model.means[asset] = number(means[i][1]);
        model.weights[asset] = number(weights[i][1]);

        if (model.weights[asset] < 0.0) {
            throw std::runtime_error("Portfolio weights must be nonnegative");
        }

        // Optimization: each row is created in-place of the cholesky matrix
        auto& row = model.cholesky.emplace_back();
        
        // Validate Cholesky matrix
        for (std::size_t j = 1; j < means.size(); ++j) {
            const double value = number(cholesky[i][j]);
            
            if ((j > i && value != 0.0) || (j == i && value <= 0.0)) {
                throw std::runtime_error("Expected a lower-triangular Cholesky factor with positive diagonal");
            }
            if (j <= i) {
                row.push_back(value);
            }
        }
    }

    // Validate portfolio weights
    const double weight_sum = std::accumulate(model.weights.begin(), model.weights.end(), 0.0);
    if (std::abs(weight_sum - 1.0) > 1e-12) {
        throw std::runtime_error("Portfolio weights must sum to one");
    }

    return model;
}

// Optimization: utilizes multithreading to distribute path generation 
// Main entrypoint to call workers
void simulate_chunk(const Model& model, double* returns, std::size_t count,
                    std::size_t days, std::mt19937_64& rng);

std::vector<double> simulate(const Model& model, std::size_t paths,
                             std::size_t days, unsigned long long seed,
                             std::size_t worker_count) {
    std::vector<double> returns(paths);

    // Clamp worker count within legal range
    worker_count = std::clamp(worker_count, std::size_t{1}, paths);

    // Preserve the original random sequence in one-worker mode
    if (worker_count == 1) {
        std::mt19937_64 rng(seed);
        simulate_chunk(model, returns.data(), returns.size(), days, rng);
        return returns;
    }

    // One error slot per worker
    // Declaring it before the threads ensures it outlives them if starting a later thread throws
    // Note: local variables cleaned up in reverse declaration order (worker could try to write to destroyed error slot)
    std::vector<std::exception_ptr> errors(worker_count);
    std::vector<std::thread> threads;
    threads.reserve(worker_count);

    // Divide paths amongst workers
    const std::size_t base_size = paths / worker_count;
    const std::size_t extra = paths % worker_count;
    std::size_t start = 0;

    for (std::size_t worker = 0; worker < worker_count; ++worker) {
        const std::size_t count = base_size + (worker < extra ? 1 : 0); // Distribute +1 extra if necessary
        double* const chunk = returns.data() + start;

        // Initialize each thread, and launch implicitly via emplace_back()
        threads.emplace_back([&model, &errors, chunk, count, days, seed, worker] {
            try {
                // Ensure that each worker is random from each other
                // Otherwise will generate the same sequence of random numbers
                std::seed_seq worker_seed{
                    static_cast<std::uint32_t>(seed),
                    static_cast<std::uint32_t>(seed >> 32),
                    static_cast<std::uint32_t>(worker)
                };
                std::mt19937_64 rng(worker_seed);
                simulate_chunk(model, chunk, count, days, rng);
            } catch (...) {
                errors[worker] = std::current_exception();
            }
        });

        start += count;
    }

    // Wait for all threads to complete
    for (auto& thread : threads) {
        thread.join();
    }

    // Verify no errors
    for (const auto& error : errors) {
        if (error) {
            std::rethrow_exception(error);
        }
    }

    return returns;
}

// POV/batch for worker to complete
// The pointer and count describe a worker's slice of the output vector
void simulate_chunk(const Model& model, double* returns, std::size_t count,
                    std::size_t days, std::mt19937_64& rng) {
    
    cxx::ziggurat_normal_distribution<double> standard_normal;
    std::vector<double> shocks(model.means.size());
    
    // For each of the 1,000,000 paths
    for (std::size_t path = 0; path < count; ++path) {
        double& terminal_return = returns[path];
        double wealth = 1.0;

        // For each of its 252 days
        for (std::size_t day = 0; day < days; ++day) {
            // Draw 5 shocks
            for (double& shock : shocks) {
                shock = standard_normal(rng);
            }

            double portfolio_return = 0.0;

            // Calculate the day's return
            for (std::size_t i = 0; i < shocks.size(); ++i) {
                const auto& row = model.cholesky[i];
                const double asset_return = std::inner_product(row.begin(), row.end(), shocks.begin(), model.means[i]);
            
                if (!std::isfinite(asset_return) || asset_return < -1.0) {
                    throw std::runtime_error("Normal model generated an invalid ETF return");
                }

                // Fixed start-of-day target weights; no holdings or trades are tracked
                portfolio_return += model.weights[i] * asset_return;
            }

            wealth *= 1.0 + portfolio_return;
        }

        if (!std::isfinite(wealth) || wealth < 0.0) {
            throw std::runtime_error("Simulation generated invalid terminal wealth");
        }

        terminal_return = wealth - 1.0;
    }
}

void print_metrics(std::vector<double>& returns) {
    const double count = static_cast<double>(returns.size());
    const double mean = std::accumulate(returns.begin(), returns.end(), 0.0) / count;
    const double loss_probability = std::count_if(
        returns.begin(), returns.end(), [](double r) { return r < 0.0; }) / count;

    // Convert to losses and use the same linear quantile interpolation as NumPy
    for (double& value : returns) {
        value = -value;
    }

    std::sort(returns.begin(), returns.end());
    
    constexpr double confidence = 0.95;
    const double rank = confidence * (count - 1.0);
    const auto low = static_cast<std::size_t>(rank);
    const auto high = std::min(low + 1, returns.size() - 1);
    const double fraction = rank - low;
    const double var = returns[low] + fraction * (returns[high] - returns[low]);
    double excess = 0.0;
    
    for (const double loss : returns) {
        excess += std::max(loss - var, 0.0);
    }

    const double es = var + excess / (count * (1.0 - confidence));

    std::cout << std::fixed << std::setprecision(4)
              << "Mean Cumulative Return: " << 100.0 * mean << "%\n"
              << "Probability of Loss: " << 100.0 * loss_probability << "%\n"
              << "95% VaR: " << 100.0 * var << "%\n"
              << "95% Expected Shortfall: " << 100.0 * es << "%\n";
}

// Helper to easily encapsulate parse success logic
// Optimization: std::string_view as a ref to original char* location (argv) in memory
// Note: otherwise, C++ converts char* to std::string, then passes const ref
template <typename Integer>
Integer integer(std::string_view input, std::string_view label) {
    Integer value{};

    const auto [end, error] = std::from_chars(input.data(), input.data() + input.size(), value);

    if (error != std::errc{} || end != input.data() + input.size()) {
        throw std::invalid_argument("Invalid " + std::string(label));
    }

    return value;
}
} // namespace


int main(int argc, char* argv[]) {
    try {
        if (argc > 6) {
            throw std::invalid_argument("Too many arguments");
        }

        const std::filesystem::path directory = argc > 1 ? argv[1] : "analysis/exports";
        const auto paths = argc > 2 ? integer<std::size_t>(argv[2], "path count") : 1'000'000;
        const auto days = argc > 3 ? integer<std::size_t>(argv[3], "day count") : 252;
        const auto seed = argc > 4 ? integer<unsigned long long>(argv[4], "seed") : 42;
        const auto workers = argc > 5 ? integer<std::size_t>(argv[5], "worker count") : std::size_t{4};

        if (paths == 0 || days == 0 || workers == 0) {
            throw std::invalid_argument("Path, day, and worker counts must be positive");
        }

        const auto model = load_model(directory);
        const auto start = std::chrono::steady_clock::now();
        auto returns = simulate(model, paths, days, seed, workers);
        const std::chrono::duration<double> elapsed = std::chrono::steady_clock::now() - start;

        std::cout << "Simulator: C++ Simulator-IV\n"
                  << paths << " paths x " << days << " trading days (seed " << seed << ")\n";
        std::cout << "Workers: " << std::min(workers, paths) << "\n";
        
        print_metrics(returns);

        std::cout << "Simulation Only: " << elapsed.count() << " Seconds ("
                  << std::setprecision(0) << paths / elapsed.count() << " paths/second)\n";

    } catch (const std::exception& error) {
        std::cerr << "Error: " << error.what() << "\n"
                  << "Usage: risk-recon-IV [model-directory] [paths] [days] [seed] [workers]\n";
        return 1;
    }
}
