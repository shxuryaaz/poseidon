Pod::Spec.new do |s|
  s.name = 'PoseidonVoiceTranscription'
  s.version = '1.0.0'
  s.summary = 'Local recording conversion for Poseidon dictation.'
  s.author = 'Poseidon contributors'
  s.homepage = 'http://127.0.0.1:3773/poseidon-help.html'
  s.platform = :ios, '18.0'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.frameworks = 'AudioToolbox'
end
