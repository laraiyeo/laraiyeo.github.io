Pod::Spec.new do |s|
  s.name           = 'FMGameServices'
  s.version        = '1.0.0'
  s.summary        = 'Game Center for the game: sign-in, achievements and leaderboards'
  s.description    = 'Game Center for the game: sign-in, achievements and leaderboards'
  s.license        = 'UNLICENSED'
  s.author         = 'SportsHeart'
  s.homepage       = 'https://sportsheart.ca'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'GameKit'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end
