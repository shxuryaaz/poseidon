Pod::Spec.new do |s|
  s.name           = 'PoseidonNativeControls'
  s.version        = '1.0.0'
  s.summary        = 'Native UIKit controls for Poseidon mobile.'
  s.description    = 'UIKit-backed controls that match native iOS navigation chrome.'
  s.author         = 'Poseidon contributors'
  s.homepage       = 'http://127.0.0.1:3773/poseidon-help.html'
  s.platforms      = {
    :ios => '18.0',
  }
  s.source         = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
  s.resource_bundles = { 'PoseidonNativeControlIcons' => ['Resources/Icons/pull-request*.png', 'Resources/Icons/issue*.png'] }
  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end
