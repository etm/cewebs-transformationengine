Gem::Specification.new do |s|
  s.name             = "cewebs-transformationengine"
  s.version          = "3.0.4"
  s.platform         = Gem::Platform::RUBY
  s.license          = "GPL-3.0-or-later"
  s.summary          = "Websites that consist of CEWebS services"

  s.description      = "A static page that loads everything with Ajax, and the engine that asks the services."

  s.files            = Dir['{static/**/*,server/**/*,tools/**/*,lib/**/*}'] + %w(index.html menupoints.rng LICENSE.GPL Rakefile cewebs-transformationengine.gemspec README.md AUTHORS)
  s.require_path     = 'lib'
  s.extra_rdoc_files = ['README.md']
  s.bindir           = 'tools'
  s.executables      = ['cewebs-transformationengine']

  s.required_ruby_version = '>=3.2'

  s.authors          = ['Juergen eTM Mangler']
  s.email            = 'juergen.mangler@gmail.com'
  s.homepage         = 'http://www.cewebs.org'

  s.add_runtime_dependency 'cewebs-servicesbase', '~> 3.0'
  s.add_runtime_dependency 'mimemagic', '~> 0.4'
  s.add_runtime_dependency 'net-smtp', '~> 0.5'
end
