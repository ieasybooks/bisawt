Pod::Spec.new do |s|
  s.name           = 'BisawtPlayer'
  s.version        = '1.0.0'
  s.summary        = "Bisawt's player, which owns playback, the cache, downloads and the catalog"
  s.author         = ''
  s.homepage       = 'https://github.com/ieasybooks/bisawt'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  # The core (rules and catalog) is also a Swift package of its own, for its tests.
  s.source_files = '*.swift', 'Core/**/*.swift'
  s.exclude_files = 'Package.swift'
end
