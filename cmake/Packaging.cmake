# Release packaging (CPack).
#
# The application and both plug-ins are deliverables that build entirely from
# this tree, so all three are packaged together. The ZIP installs the app at the
# archive root, the plug-ins under VST3/ and Standalone/, and the licences and
# notices beside them. NSIS/WIX are added only when their toolchains are
# installed, so `cpack` still produces the portable archive on a machine that
# has no installer toolchain.

option(NC_ENABLE_PACKAGING "Generate CPack install and packaging rules" ON)

if(NOT NC_ENABLE_PACKAGING)
    return()
endif()

set(CPACK_PACKAGE_NAME "NCSound DAW")
set(CPACK_PACKAGE_VENDOR "NCSound")
set(CPACK_PACKAGE_VERSION "${PROJECT_VERSION}")
set(CPACK_PACKAGE_DESCRIPTION_SUMMARY "NCSound DAW plug-in suite (808 Designer, Chop Station)")
set(CPACK_PACKAGE_INSTALL_DIRECTORY "NCSound DAW")
set(CPACK_PACKAGE_FILE_NAME "ncsound-daw-${PROJECT_VERSION}-${CMAKE_SYSTEM_PROCESSOR}")

# Payload: copy JUCE's artefact bundles rather than install(TARGETS), because on
# Windows a .vst3 is a directory bundle and the whole tree is what a host needs.
foreach(plugin IN ITEMS "NCEightOHeight:eightoheight" "NCChopStation:chopstation")
    string(REPLACE ":" ";" plugin_parts "${plugin}")
    list(GET plugin_parts 0 plugin_target)
    list(GET plugin_parts 1 plugin_dir)
    set(plugin_artefacts "${CMAKE_BINARY_DIR}/plugins/${plugin_dir}/${plugin_target}_artefacts/$<CONFIG>")
    # Only the loadable bundle: the same folder also holds the linker's .exp,
    # .lib and .pdb output, which must never ship.
    install(DIRECTORY "${plugin_artefacts}/VST3/" DESTINATION "VST3" COMPONENT plugins
        PATTERN "*.exp" EXCLUDE
        PATTERN "*.lib" EXCLUDE
        PATTERN "*.pdb" EXCLUDE
        PATTERN "*.ilk" EXCLUDE)
    install(DIRECTORY "${plugin_artefacts}/Standalone/" DESTINATION "Standalone" COMPONENT plugins)
endforeach()

install(DIRECTORY "${CMAKE_CURRENT_LIST_DIR}/../docs/" DESTINATION "docs" COMPONENT docs OPTIONAL)
install(FILES "${CMAKE_CURRENT_LIST_DIR}/../LICENSE" "${CMAKE_CURRENT_LIST_DIR}/../THIRD-PARTY-NOTICES.md" DESTINATION "." COMPONENT docs OPTIONAL)

# CPack's NSIS generator emits `File /r "${INST_DIR}\plugins\*.*"` per component,
# and NSIS's *.* wildcard does not match bare directories. The plugins component
# holds only bundle folders (Standalone/, VST3/*.vst3/), so that section had no
# files to install and the NSIS script aborted before producing an installer.
# One file at the top of the component keeps the section valid; it is also a
# useful note in the installed tree.
set(NC_PLUGINS_LAYOUT "${CMAKE_CURRENT_BINARY_DIR}/plugins-layout.txt")
file(WRITE "${NC_PLUGINS_LAYOUT}"
     "NCSound DAW plug-ins\n\n"
     "Standalone/  standalone application build\n"
     "VST3/        VST3 bundles; copy this folder into your VST3 directory\n")
install(FILES "${NC_PLUGINS_LAYOUT}" DESTINATION "plugins" COMPONENT plugins)

# Ship the MSVC runtime beside the app so a clean Windows machine without the
# VC++ 2015-2022 redistributable can launch the installed binary. The runtime
# DLLs are small and keep the ZIP portable; the NSIS installer also benefits.
if(WIN32 AND MSVC)
    set(CMAKE_INSTALL_SYSTEM_RUNTIME_LIBS_SKIP TRUE)
    include(InstallRequiredSystemLibraries)
    if(CMAKE_INSTALL_SYSTEM_RUNTIME_LIBS)
        install(PROGRAMS ${CMAKE_INSTALL_SYSTEM_RUNTIME_LIBS}
                DESTINATION "."
                COMPONENT app)
    endif()
endif()

# Optional redistributable payloads for the NSIS installer. Drop the files into
# tools/redist/ before packaging to have Gate 3 prerequisites handled offline:
#   tools/redist/vc_redist.x64.exe
#   tools/redist/MicrosoftEdgeWebview2Setup.exe
set(NC_REDIST_DIR "${CMAKE_CURRENT_LIST_DIR}/../tools/redist")
foreach(_nc_redist IN ITEMS "vc_redist.x64.exe" "MicrosoftEdgeWebview2Setup.exe")
    if(EXISTS "${NC_REDIST_DIR}/${_nc_redist}")
        install(FILES "${NC_REDIST_DIR}/${_nc_redist}"
                DESTINATION "redist"
                COMPONENT app)
    endif()
endforeach()

# Package only our components. Without this, JUCE's own juceaide install rule
# (no component) lands a compiler tool in bin/ inside the product archive.
set(CPACK_COMPONENTS_ALL "app;plugins;docs")

set(CPACK_GENERATOR "ZIP")
if(WIN32)
    # NSIS is open source and runs from an extracted zip, so the installer does
    # not require a system-wide install: point NC_MAKENSIS at a makensis.exe, or
    # drop the NSIS zip's contents beside the checkout.
    find_program(NC_MAKENSIS_EXECUTABLE makensis
                 HINTS "${NC_MAKENSIS}" "$ENV{NC_MAKENSIS}"
                       "${CMAKE_CURRENT_LIST_DIR}/../tools/nsis"
                 PATH_SUFFIXES Bin)
    find_program(NC_WIX_CANDLE_EXECUTABLE candle)
    if(NC_MAKENSIS_EXECUTABLE)
        list(APPEND CPACK_GENERATOR "NSIS64")
        set(CPACK_NSIS_EXECUTABLE "${NC_MAKENSIS_EXECUTABLE}")
    elseif(NC_WIX_CANDLE_EXECUTABLE)
        list(APPEND CPACK_GENERATOR "WIX")
    endif()
endif()

# Always emit NSIS configuration so a build configured before makensis was
# installed (or packaged on another machine with -G NSIS64) carries the extra
# install/uninstall commands. The generator is only appended when its toolchain
# is present above.
if(WIN32)
    set(CPACK_NSIS_DISPLAY_NAME "NCSound DAW")
    set(CPACK_NSIS_PACKAGE_NAME "NCSound DAW")
    set(CPACK_NSIS_INSTALL_ROOT "$PROGRAMFILES64")
    set(CPACK_PACKAGE_INSTALL_REGISTRY_KEY "NCSoundDAW")
    set(CPACK_NSIS_MODIFY_PATH OFF)
    set(CPACK_NSIS_ENABLE_UNINSTALL_BEFORE_INSTALL ON)
    set(CPACK_NSIS_EXECUTABLES_DIRECTORY ".")
    set(CPACK_NSIS_MUI_FINISHPAGE_RUN "NCSound Music Hub.exe")
    set(CPACK_NSIS_INSTALLED_ICON_NAME "NCSound Music Hub.exe")
    set(CPACK_NSIS_MENU_LINKS
        "NCSound Music Hub.exe" "NCSound Music Hub")

    # VST3 bundles must be discoverable by hosts. Install them into the system
    # VST3 directory in addition to the app-local copy kept in the ZIP/app tree.
    # Copy bundle directories explicitly to avoid NSIS CopyFiles glob ambiguity.
    set(_nc_vst3_common "$COMMONFILES64\\\\VST3")
    set(CPACK_NSIS_EXTRA_INSTALL_COMMANDS
        "CreateDirectory \\\"${_nc_vst3_common}\\\"\n  ; Copy VST3 bundles to the system directory so hosts discover them.\n  ExecWait 'cmd.exe /C xcopy /E /I /Y \\\"$INSTDIR\\\\VST3\\\" \\\"${_nc_vst3_common}\\\"' $0\n  ; Install VC++ redistributable if bundled beside the installer payload\n  IfFileExists \\\"$INSTDIR\\\\redist\\\\vc_redist.x64.exe\\\" 0 +2\n    ExecWait '\\\"$INSTDIR\\\\redist\\\\vc_redist.x64.exe\\\" /install /quiet /norestart' $0\n  ; Install WebView2 Evergreen Runtime if missing and bootstrapper bundled\n  ReadRegStr $1 HKLM \\\"SOFTWARE\\\\WOW6432Node\\\\Microsoft\\\\EdgeUpdate\\\\Clients\\\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}\\\" \\\"pv\\\"\n  ReadRegStr $2 HKCU \\\"Software\\\\Microsoft\\\\EdgeUpdate\\\\Clients\\\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}\\\" \\\"pv\\\"\n  StrCmp $1 \\\"\\\" 0 webview2_done\n  StrCmp $2 \\\"\\\" 0 webview2_done\n  IfFileExists \\\"$INSTDIR\\\\redist\\\\MicrosoftEdgeWebview2Setup.exe\\\" 0 webview2_missing\n    ExecWait '\\\"$INSTDIR\\\\redist\\\\MicrosoftEdgeWebview2Setup.exe\\\" /silent /install' $0\n    Goto webview2_done\n  webview2_missing:\n    DetailPrint \\\"WebView2 Runtime not detected and bootstrapper not bundled; install Evergreen Runtime before launching.\\\"\n  webview2_done:")
    set(CPACK_NSIS_EXTRA_UNINSTALL_COMMANDS
        "RMDir /r \\\"$COMMONFILES64\\\\VST3\\\\Chop Station.vst3\\\"\n  RMDir /r \\\"$COMMONFILES64\\\\VST3\\\\808 Designer.vst3\\\"")
endif()

# Optional signing hook. CPack has no built-in NSIS signing variable; sign the
# installer and installed binaries on a release machine after packaging, e.g.:
#   signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /a <artifact>
# Keep NC_CODESIGN_COMMAND as a documented release-machine hook for CI/scripts.
if(DEFINED NC_CODESIGN_COMMAND AND NOT NC_CODESIGN_COMMAND STREQUAL "")
    message(STATUS "NC_CODESIGN_COMMAND is set; sign release artifacts after cpack: ${NC_CODESIGN_COMMAND}")
endif()

set(CPACK_PRE_BUILD_SCRIPTS "${CMAKE_CURRENT_LIST_DIR}/package-clean.cmake")

include(CPack)
