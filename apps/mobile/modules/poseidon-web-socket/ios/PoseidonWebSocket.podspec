Pod::Spec.new do |s|
  s.name = 'PoseidonWebSocket'
  s.version = '1.0.0'
  s.summary = 'WebSocket client with permessage-deflate for Poseidon mobile.'
  s.description = 'React Native ships SocketRocket on iOS, which never negotiates compression. This module dials the Poseidon server through URLSessionWebSocketTask, which offers permessage-deflate on its own.'
  s.author = 'Poseidon contributors'
  s.homepage = 'http://127.0.0.1:3773/poseidon-help.html'
  s.platform = :ios, '18.0'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
