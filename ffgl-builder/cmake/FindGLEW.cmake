# FindGLEW.cmake - Uses bundled GLEW in resolume/ffgl deps/glew-2.1.0
set(FFGL_GLEW_ROOT "${CMAKE_CURRENT_LIST_DIR}/../ffgl/deps/glew-2.1.0")

if(EXISTS "${FFGL_GLEW_ROOT}/include/GL/glew.h" AND EXISTS "${FFGL_GLEW_ROOT}/lib/Release/x64/glew32s.lib")
    set(GLEW_FOUND TRUE)
    set(GLEW_INCLUDE_DIRS "${FFGL_GLEW_ROOT}/include")
    set(GLEW_LIBRARIES "${FFGL_GLEW_ROOT}/lib/Release/x64/glew32s.lib" opengl32)

    if(NOT TARGET GLEW::GLEW)
        add_library(GLEW::GLEW STATIC IMPORTED GLOBAL)
        set_target_properties(GLEW::GLEW PROPERTIES
            IMPORTED_LOCATION "${FFGL_GLEW_ROOT}/lib/Release/x64/glew32s.lib"
            INTERFACE_INCLUDE_DIRECTORIES "${FFGL_GLEW_ROOT}/include"
            INTERFACE_COMPILE_DEFINITIONS "GLEW_STATIC"
            INTERFACE_LINK_LIBRARIES "opengl32"
        )
    endif()
else()
    set(GLEW_FOUND FALSE)
endif()
