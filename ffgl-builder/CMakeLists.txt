cmake_minimum_required(VERSION 3.15)
project(VJ_Workspace_FFGL_Builder LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 14)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

list(PREPEND CMAKE_MODULE_PATH "${CMAKE_CURRENT_SOURCE_DIR}/cmake")

set(FFGL_BUILD_EXAMPLE_PLUGINS OFF CACHE BOOL "" FORCE)
add_subdirectory(ffgl)

find_package(GLEW REQUIRED)

function(add_ffgl_plugin TARGET_NAME)
    cmake_parse_arguments(ARG "" "" "SOURCES" ${ARGN})
    add_library(${TARGET_NAME} SHARED
        ${ARG_SOURCES}
        "${CMAKE_SOURCE_DIR}/ffgl/build/windows/FFGLPlugins.def"
    )
    target_link_libraries(${TARGET_NAME} PRIVATE ffgl::sdk GLEW::GLEW)
    if(MINGW)
        target_link_options(${TARGET_NAME} PRIVATE -static -static-libgcc -static-libstdc++ -Wl,--kill-at)
    endif()
    set_target_properties(${TARGET_NAME} PROPERTIES
        OUTPUT_NAME "${TARGET_NAME}"
        PREFIX ""
        SUFFIX ".dll"
        RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/bin"
    )
endfunction()

file(GLOB PLUGIN_DIRS RELATIVE "${CMAKE_CURRENT_SOURCE_DIR}/plugins" "${CMAKE_CURRENT_SOURCE_DIR}/plugins/*")
foreach(PLUGIN_DIR ${PLUGIN_DIRS})
    if(IS_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/plugins/${PLUGIN_DIR}")
        if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/plugins/${PLUGIN_DIR}/CMakeLists.txt")
            add_subdirectory("plugins/${PLUGIN_DIR}")
        endif()
    endif()
endforeach()
