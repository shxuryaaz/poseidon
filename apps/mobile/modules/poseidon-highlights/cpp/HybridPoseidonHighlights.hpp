#pragma once

#include "HybridPoseidonHighlightsSpec.hpp"

namespace margelo::nitro::poseidonhighlights {

class HybridPoseidonHighlights : public HybridPoseidonHighlightsSpec {
public:
  HybridPoseidonHighlights() : HybridObject(TAG) {}

  std::optional<std::shared_ptr<ArrayBuffer>> tokenize(SourceText source,
                                                       double language) override;
};

} // namespace margelo::nitro::poseidonhighlights
