#include "AudioEngine.h"

#include <catch2/catch_test_macros.hpp>
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_core/juce_core.h>
#include <juce_gui_basics/juce_gui_basics.h>

#include <vector>

namespace
{
juce::AudioPluginFormat* findVst3Format (juce::AudioPluginFormatManager& formats)
{
    for (auto* format : formats.getFormats())
        if (format != nullptr && format->getName() == "VST3")
            return format;
    return nullptr;
}

std::vector<juce::File> findVst3Bundles (juce::AudioPluginFormat& format, const juce::File& root, int limit)
{
    std::vector<juce::File> files;
    if (! root.isDirectory() || limit <= 0)
        return files;

    const auto contentsSegment = juce::File::getSeparatorString() + "Contents"
                               + juce::File::getSeparatorString();
    for (const auto& entry : juce::RangedDirectoryIterator (root, true, "*.vst3",
                                                            juce::File::findFilesAndDirectories))
    {
        const auto file = entry.getFile();
        if (file.getFullPathName().containsIgnoreCase (contentsSegment))
            continue;
        if (format.fileMightContainThisPluginType (file.getFullPathName()))
        {
            files.push_back (file);
            if (static_cast<int> (files.size()) >= limit)
                break;
        }
    }
    return files;
}
} // namespace

TEST_CASE ("soak renders hosted inserts for the requested duration", "[.][soak]")
{
    const auto vst3Dir = juce::SystemStats::getEnvironmentVariable ("NC_SOAK_VST3_DIR", {});
    const auto minutes = juce::SystemStats::getEnvironmentVariable ("NC_SOAK_MINUTES", "1").getDoubleValue();
    const auto blocks = static_cast<int> (minutes * 60.0 * 48000.0 / 512.0);
    const auto pluginLimit = juce::jmax (1, juce::SystemStats::getEnvironmentVariable ("NC_SOAK_VST3_LIMIT", "8").getIntValue());

    std::unique_ptr<juce::ScopedJuceInitialiser_GUI> juceInit;
    juce::AudioPluginFormatManager formats;
    std::vector<juce::PluginDescription> loaded;

    if (vst3Dir.isNotEmpty())
    {
        juceInit = std::make_unique<juce::ScopedJuceInitialiser_GUI>();
        juce::addDefaultFormatsToManager (formats);
        if (auto* vst3 = findVst3Format (formats))
        {
            const auto bundles = findVst3Bundles (*vst3, juce::File { vst3Dir }, pluginLimit * 4);
            for (const auto& bundle : bundles)
            {
                juce::OwnedArray<juce::PluginDescription> descriptions;
                vst3->findAllTypesForFile (descriptions, bundle.getFullPathName());
                for (const auto* description : descriptions)
                {
                    if (description == nullptr || description->isInstrument)
                        continue;
                    loaded.push_back (*description);
                    if (static_cast<int> (loaded.size()) >= pluginLimit)
                        break;
                }
                if (static_cast<int> (loaded.size()) >= pluginLimit)
                    break;
            }
        }
        WARN ("NC_SOAK_VST3_DIR=" << vst3Dir << " loadedDescriptions=" << loaded.size());
    }

    nc::AudioEngine engine;
    engine.setActiveTrackCount (8);
    engine.suspendAudioCallbackForTesting();

    int loadedInserts = 0;
    for (int i = 0; i < static_cast<int> (loaded.size()); ++i)
    {
        juce::String error;
        const auto track = i % 8;
        const auto slot = (i / 8) % 4;
        if (engine.loadTrackInsert (track, slot, loaded[static_cast<size_t> (i)], error))
            ++loadedInserts;
        else
            WARN ("Failed to load soak plugin " << loaded[static_cast<size_t> (i)].name << ": " << error);
    }
    if (vst3Dir.isNotEmpty())
        WARN ("Hosted soak inserts loaded=" << loadedInserts);

    engine.setPlaying (true);

    std::vector<float> storage (2 * 512, 0.0f);
    float* channels[2] { storage.data(), storage.data() + 512 };

    for (int i = 0; i < blocks; ++i)
        engine.processBlockForTesting (nullptr, 0, channels, 2, 512);

    CHECK (engine.recordOverflows() == 0);
}
