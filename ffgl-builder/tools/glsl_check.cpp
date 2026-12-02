#include <windows.h>
#include <GL/gl.h>
#include <fstream>
#include <sstream>
#include <iostream>
#include <string>

typedef unsigned int (APIENTRY *PFNGLCREATESHADERPROC)(unsigned int type);
typedef void (APIENTRY *PFNGLSHADERSOURCEPROC)(unsigned int shader, int count, const char* const* string, const int* length);
typedef void (APIENTRY *PFNGLCOMPILESHADERPROC)(unsigned int shader);
typedef void (APIENTRY *PFNGLGETSHADERIVPROC)(unsigned int shader, unsigned int pname, int* params);
typedef void (APIENTRY *PFNGLGETSHADERINFOLOGPROC)(unsigned int shader, int bufSize, int* length, char* infoLog);
typedef void (APIENTRY *PFNGLDELETESHADERPROC)(unsigned int shader);

#define GL_FRAGMENT_SHADER 0x8B30
#define GL_COMPILE_STATUS  0x8B81
#define GL_INFO_LOG_LENGTH 0x8B84

int main(int argc, char** argv) {
    if (argc < 2) {
        std::cerr << "Usage: glsl_check <shader.frag>" << std::endl;
        return 2;
    }

    std::ifstream ifs(argv[1]);
    if (!ifs) {
        std::cerr << "Cannot open file: " << argv[1] << std::endl;
        return 2;
    }
    std::stringstream ss;
    ss << ifs.rdbuf();
    std::string src = ss.str();

    WNDCLASSA wc = {};
    wc.lpfnWndProc = DefWindowProcA;
    wc.hInstance = GetModuleHandleA(nullptr);
    wc.lpszClassName = "GLSLCheckHiddenWin";
    RegisterClassA(&wc);

    HWND hwnd = CreateWindowA("GLSLCheckHiddenWin", "", WS_OVERLAPPEDWINDOW, 0, 0, 64, 64, nullptr, nullptr, wc.hInstance, nullptr);
    if (!hwnd) return 3;

    HDC hdc = GetDC(hwnd);
    PIXELFORMATDESCRIPTOR pfd = {};
    pfd.nSize = sizeof(pfd);
    pfd.nVersion = 1;
    pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
    pfd.iPixelType = PFD_TYPE_RGBA;
    pfd.cColorBits = 32;
    int pf = ChoosePixelFormat(hdc, &pfd);
    SetPixelFormat(hdc, pf, &pfd);

    HGLRC hglrc = wglCreateContext(hdc);
    if (!hglrc || !wglMakeCurrent(hdc, hglrc)) {
        std::cerr << "Failed to create OpenGL context" << std::endl;
        return 3;
    }

    auto pCreateShader = (PFNGLCREATESHADERPROC)wglGetProcAddress("glCreateShader");
    auto pShaderSource = (PFNGLSHADERSOURCEPROC)wglGetProcAddress("glShaderSource");
    auto pCompileShader = (PFNGLCOMPILESHADERPROC)wglGetProcAddress("glCompileShader");
    auto pGetShaderiv = (PFNGLGETSHADERIVPROC)wglGetProcAddress("glGetShaderiv");
    auto pGetShaderInfoLog = (PFNGLGETSHADERINFOLOGPROC)wglGetProcAddress("glGetShaderInfoLog");
    auto pDeleteShader = (PFNGLDELETESHADERPROC)wglGetProcAddress("glDeleteShader");

    if (!pCreateShader || !pShaderSource || !pCompileShader || !pGetShaderiv || !pGetShaderInfoLog) {
        std::cerr << "OpenGL shader functions unavailable" << std::endl;
        return 3;
    }

    unsigned int shader = pCreateShader(GL_FRAGMENT_SHADER);
    const char* cstr = src.c_str();
    pShaderSource(shader, 1, &cstr, nullptr);
    pCompileShader(shader);

    int ok = 0;
    pGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        int logLen = 0;
        pGetShaderiv(shader, GL_INFO_LOG_LENGTH, &logLen);
        std::string log(logLen > 0 ? logLen : 512, '\0');
        pGetShaderInfoLog(shader, (int)log.size(), nullptr, &log[0]);
        std::cerr << "GLSL COMPILE ERROR:\n" << log.c_str() << std::endl;
        pDeleteShader(shader);
        wglMakeCurrent(nullptr, nullptr);
        wglDeleteContext(hglrc);
        ReleaseDC(hwnd, hdc);
        DestroyWindow(hwnd);
        return 1;
    }

    pDeleteShader(shader);
    wglMakeCurrent(nullptr, nullptr);
    wglDeleteContext(hglrc);
    ReleaseDC(hwnd, hdc);
    DestroyWindow(hwnd);
    return 0;
}
