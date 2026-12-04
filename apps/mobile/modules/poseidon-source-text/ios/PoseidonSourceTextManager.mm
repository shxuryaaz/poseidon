#import <React/RCTUIManager.h>
#import <React/RCTViewManager.h>

@interface PoseidonSourceTextManager : RCTViewManager
@end

@implementation PoseidonSourceTextManager

RCT_EXPORT_MODULE(PoseidonSourceText)

- (UIView *)view {
  return [[UIView alloc] init];
}

@end

@interface PoseidonSourceTextRunManager : RCTViewManager
@end

@implementation PoseidonSourceTextRunManager

RCT_EXPORT_MODULE(PoseidonSourceTextRun)

- (UIView *)view {
  return nil;
}

@end
