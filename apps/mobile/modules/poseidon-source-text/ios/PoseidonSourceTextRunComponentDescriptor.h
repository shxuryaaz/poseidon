#pragma once

#include "PoseidonSourceTextRunShadowNode.h"

#include <react/renderer/componentregistry/ComponentDescriptorProviderRegistry.h>
#include <react/renderer/core/ConcreteComponentDescriptor.h>

namespace facebook::react {
using PoseidonSourceTextRunComponentDescriptor =
    ConcreteComponentDescriptor<PoseidonSourceTextRunShadowNode>;

void PoseidonSourceTextRunSpec_registerComponentDescriptorsFromCodegen(
    std::shared_ptr<const ComponentDescriptorProviderRegistry> registry);
} // namespace facebook::react
