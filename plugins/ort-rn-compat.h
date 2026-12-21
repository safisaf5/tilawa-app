// Force-included into the onnxruntime-react-native pod (its only source is OnnxruntimeModule.mm) by
// plugins/with-ort.js. Two fixes for onnxruntime-react-native 1.24.3 on React Native 0.88; see docs/sdk-findings.md.
#ifdef __OBJC__
#import <React/RCTBridge.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTJSThread.h>

// Finding 4. OnnxruntimeModule.mm casts the bridge to RCTCxxBridge to read `runtime`; React Native 0.88 no longer
// declares that class, but the bridgeless RCTBridgeProxy it actually receives still answers `runtime`. Declaring the
// selector is enough: the cast never references the class symbol.
@interface RCTCxxBridge : RCTBridge
@property (nonatomic, readonly) void *runtime;
@end

// Finding 9. The module keeps its JSI Env (which holds a jsi::WeakObject) in a file-static `env` and resets it only in
// -dealloc, after React Native has destroyed the JS runtime, so any reload after the engine loaded (reloadAppAsync on
// a language change, a dev reload) crashes in jsi::Pointer::~Pointer. React Native invalidates modules whose method
// queue is the JS thread inline, before it destroys the runtime, so releasing `env` there is safe. RCT_EXPORT_MODULE
// sits right after `env` in that file, so this copy of React Native's macro (the static-registration variant) adds
// both methods. RCTBridgeModule.h is imported once, so the file's own import keeps this definition.
#undef RCT_EXPORT_MODULE
#define RCT_EXPORT_MODULE(js_name)                    \
  RCT_EXTERN void RCTRegisterModule(Class);           \
  +(NSString *)moduleName { return @ #js_name; }      \
  +(void)load { RCTRegisterModule(self); }            \
  -(dispatch_queue_t)methodQueue { return RCTJSThread; } \
  -(void)invalidate { env.reset(); }
#endif
