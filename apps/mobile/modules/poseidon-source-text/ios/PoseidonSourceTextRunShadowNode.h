#pragma once

#include <react/renderer/components/PoseidonSourceTextSpec/EventEmitters.h>
#include <react/renderer/components/PoseidonSourceTextSpec/Props.h>
#include <react/renderer/components/PoseidonSourceTextSpec/States.h>
#include <react/renderer/components/view/ConcreteViewShadowNode.h>

namespace facebook::react {
extern const char PoseidonSourceTextRunComponentName[];

using PoseidonSourceTextRunShadowNode =
    ConcreteViewShadowNode<PoseidonSourceTextRunComponentName, PoseidonSourceTextRunProps,
                           PoseidonSourceTextRunEventEmitter, PoseidonSourceTextRunState>;
} // namespace facebook::react
