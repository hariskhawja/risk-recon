cmake_minimum_required(VERSION 3.20)
project(risk_recon LANGUAGES CXX)

add_executable(risk-recon-I src/simulator-I.cpp)
add_executable(risk-recon-II src/simulator-II.cpp)
add_executable(risk-recon-III src/simulator-III.cpp)
add_executable(risk-recon-IV src/simulator-IV.cpp)
target_include_directories(risk-recon-III PRIVATE include)
target_include_directories(risk-recon-IV PRIVATE include)
find_package(Threads REQUIRED)
target_link_libraries(risk-recon-IV PRIVATE Threads::Threads)

foreach(simulator IN ITEMS risk-recon-I risk-recon-II risk-recon-III risk-recon-IV)
    target_compile_features(${simulator} PRIVATE cxx_std_20)
    set_target_properties(${simulator} PROPERTIES CXX_EXTENSIONS OFF)

    # Avoid loading a different MinGW runtime from an activated Conda environment.
    if(MINGW AND CMAKE_CXX_COMPILER_ID STREQUAL "GNU")
        target_link_options(${simulator} PRIVATE -static)
    endif()
endforeach()
