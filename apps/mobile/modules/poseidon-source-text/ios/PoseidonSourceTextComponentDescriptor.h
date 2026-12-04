#pragma once

#include "PoseidonSourceTextShadowNode.h"

#include <react/renderer/componentregistry/ComponentDescriptorProviderRegistry.h>
#include <react/renderer/core/ConcreteComponentDescriptor.h>

namespace facebook::react {
using PoseidonSourceTextComponentDescriptor =
    ConcreteComponentDescriptor<PoseidonSourceTextShadowNode>;

void PoseidonSourceTextSpec_registerComponentDescriptorsFromCodegen(
    std::shared_ptr<const ComponentDescriptorProviderRegistry> registry);
} // namespace facebook::react
