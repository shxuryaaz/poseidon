#import "PoseidonSourceTextRun.h"
#import <React/RCTFabricComponentsPlugins.h>
#import "PoseidonSourceTextRunComponentDescriptor.h"
#import <react/renderer/components/PoseidonSourceTextSpec/Props.h>
#import <react/renderer/components/PoseidonSourceTextSpec/RCTComponentViewHelpers.h>

using namespace facebook::react;

@interface PoseidonSourceTextRun () <RCTPoseidonSourceTextRunViewProtocol>

@end

@implementation PoseidonSourceTextRun {
  NSString *_text;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider {
  return concreteComponentDescriptorProvider<
      PoseidonSourceTextRunComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame {
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps =
        std::make_shared<const PoseidonSourceTextRunProps>();
    _props = defaultProps;
  }
  return self;
}

- (void)updateProps:(Props::Shared const &)props
           oldProps:(Props::Shared const &)oldProps {
  const auto &oldViewProps =
      *std::static_pointer_cast<PoseidonSourceTextRunProps const>(_props);
  const auto &newViewProps =
      *std::static_pointer_cast<PoseidonSourceTextRunProps const>(props);

  if (newViewProps.text != oldViewProps.text) {
    NSString *text = [NSString stringWithUTF8String:newViewProps.text.c_str()];
    _text = text;
  }

  [super updateProps:props oldProps:oldProps];
}

+ (BOOL)shouldBeRecycled {
  return NO;
}

Class<RCTComponentViewProtocol> PoseidonSourceTextRunCls(void) {
  return PoseidonSourceTextRun.class;
}

@end
