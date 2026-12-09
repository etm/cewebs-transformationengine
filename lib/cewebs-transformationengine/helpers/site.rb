# Please see the LICENSE.GPL file for copyright and distribution information
require 'digest/sha2'
require 'json'
require 'net/smtp'
require 'openssl'

module Engine
  # what a menu point or link leads to, only services that are opened directly have a description.
  # service is the name of the service, also for menu points
  Target = Struct.new(:name,:description,:url,:instance,:key,:locked,:command,:parameters,:registry,:service,:keyword_init => true)

  # A website is a directory with CEWebSData, anywhere in the root of the web server (see engine.xml).
  # Its name is the path, with : instead of /. The root itself is just :
  # Created by cewebs-transformationengine site:
  #   index.html               the page, served by the web server
  #   static/                  icons, scripts and stylesheets, served by the web server
  #   CEWebSData/custom.xml    registries, services and menu points
  #   CEWebSData/persons.xml   users, shared with the services
  #   CEWebSData/strings.xml   texts
  #   CEWebSData/sessions/     who is logged in
  #   CEWebSData/apikeys/      keys for programs, for some services, as one person
  #   CEWebSData/resets/       links for a new password
  #   CEWebSData/attempts/     when somebody tried to log in
  #   CEWebSData/cache/        answers of the services, can be deleted at any time
  class Site
    ADMINISTRATION = 'CEWebSInternalAdministration'
    REPORT         = 'CEWebSInternalReport'
    LINK  = /CEWebS:\/\/([\w.-]+)\/(document|file|chunk|icon)\/([\w.-]+)/
    NAME  = /\A[\w-][\w.-]*(:[\w-][\w.-]*)*\z/
    LOCK  = Mutex.new
    STATIC = File.expand_path(File.join(__dir__,'..','..','..','static'))

    class << self
      def config; XML::Smart.open(CEWebS::data('engine.xml')); end

      def root; File.expand_path(config.find('string(/engine/sites/@root)')); end

      # nil if there can not be a site
      def name(directory) #{{{
        dir, top = File.expand_path(directory), root
        return ':' if dir == top
        name = dir.delete_prefix(top + '/').tr('/',':')
        dir.start_with?(top + '/') && name =~ NAME ? name : nil
      end #}}}

      # nil if there is no site. Data of somebody else could contain anything
      def directory(name) #{{{
        return nil unless name == ':' || name =~ NAME
        dir = File.join(root,*name.split(':'))
        File.owned?(File.join(dir,'CEWebSData')) && File.exist?(File.join(dir,'CEWebSData','custom.xml')) ? dir : nil
      end #}}}
    end

    attr_reader :name

    def initialize(name) #{{{
      @directory = Site::directory(name) or raise CEWebS::Error.new('site not found',404)
      @name = name
    end #}}}

    # relative to the root of the web server
    def path; @name == ':' ? '' : @name.tr(':','/') + '/'; end
    def file(*path); File.join(@directory,'CEWebSData',*path); end
    def custom; XML::Smart.open(file('custom.xml')); end
    def strings(language); XML::Smart.open(file('strings.xml')).lfind('/strings/strings',language); end

    ### users

    def person(id) #{{{
      return nil if id.to_s == ''
      XML::Smart.open(file('persons.xml')).find('/persons/person').find { |p| p.attributes['id'].downcase == id.downcase }
    end #}}}

    def password?(person,password) #{{{
      attempt('login',person,10) if person
      # takes the same time for users that do not exist
      valid = CEWebS::Password::valid?(person && person.attributes['pass'],password) || mailserver?(person,password)
      FileUtils.rm_f(attempts('login',person)) if valid
      valid
    end #}}}

    # only max times in 15 minutes
    def attempt(what,person,max) #{{{
      FileUtils.mkdir_p(file('attempts'),:mode => 0700)
      File.open(attempts(what,person),File::RDWR|File::CREAT,0600) do |f|
        f.flock(File::LOCK_EX)
        times = f.read.split.map(&:to_i).select { |t| t > Time.now.to_i - 15 * 60 }
        raise CEWebS::Error.new('too many attempts',429) if times.length >= max
        f.rewind
        f.truncate(0)
        f.write((times << Time.now.to_i).join(' '))
      end
    end #}}}

    # users without a password log in with the one of their mail account
    def mailserver?(person,password) #{{{
      return false if person.nil? || person.attributes['pass'].to_s != '' || password.to_s == ''
      server = Site::config.find('/engine/login').first
      return false if server.nil? || server.attributes['host'].to_s == ''
      smtp = Net::SMTP.new(server.attributes['host'],server.attributes['port'].to_i)
      smtp.enable_starttls
      smtp.open_timeout = smtp.read_timeout = 5
      smtp.start('localhost',person.attributes['id'],password,:login) { true }
    rescue Net::SMTPAuthenticationError
      false
    rescue => e
      puts "mail server: #{e.message}"
      false
    end #}}}

    # returns the token for the cookie
    def login(id,password,days) #{{{
      person = person(id)
      raise CEWebS::Error.new('login failed',403) unless password?(person,password)
      pass = person.attributes['pass'].to_s
      store(person,password) unless pass == '' || CEWebS::Password::hashed?(pass)
      token = CEWebS::key
      FileUtils.mkdir_p(file('sessions'),:mode => 0700)
      File.write(session(token),"#{Time.now.to_i + days * 24 * 3600} #{person.attributes['id']}")
      token
    end #}}}

    def user(token) #{{{
      return nil unless CEWebS::key?(token) && File.exist?(session(token))
      expires, id = File.read(session(token)).split(' ',2)
      expires.to_i > Time.now.to_i ? person(id) : nil
    end #}}}

    def logout(token) #{{{
      FileUtils.rm_f(session(token)) if CEWebS::key?(token)
    end #}}}

    ### keys for programs, they act as one person, but only for some services

    # The key is only returned here, the site keeps its hash. expires is a Time or nil
    def apikey_create(name,id,services,expires) #{{{
      raise CEWebS::Error.new('name missing',400) if name.to_s.strip == ''
      raise CEWebS::Error.new('user not found',404) if person(id).nil?
      known = custom.find('/custom/registries/registry/service/@name').map(&:to_s)
      raise CEWebS::Error.new('services missing',400) if services.empty? || !(services - known).empty?
      token = CEWebS::key
      FileUtils.mkdir_p(file('apikeys'),:mode => 0700)
      File.write(apikey_file(token),JSON.generate(
        'name' => name.strip, 'person' => id, 'services' => services.uniq, 'created' => Time.now.to_i, 'expires' => expires&.to_i
      ),:perm => 0600)
      # the time of the last use, never used yet
      File.utime(Time.now,Time.at(0),apikey_file(token))
      token
    end #}}}

    # id is the hash of the key, used is nil if the key has not been used yet
    def apikeys #{{{
      Dir.glob(file('apikeys','*')).filter_map do |f|
        used = File.mtime(f).to_i
        (JSON.parse(File.read(f)) rescue nil)&.merge('id' => File.basename(f), 'used' => used > 0 ? used : nil)
      end.sort_by { |k| k['created'].to_i }
    end #}}}

    def apikey_revoke(id) #{{{
      raise CEWebS::Error.new('key not found',404) unless id.to_s =~ /\A\h{64}\z/ && File.exist?(file('apikeys',id))
      FileUtils.rm_f(file('apikeys',id))
    end #}}}

    # person and services, nil if the key is not valid (any more)
    def apikey(token) #{{{
      return nil unless CEWebS::key?(token) && File.exist?(apikey_file(token))
      data = JSON.parse(File.read(apikey_file(token))) rescue nil
      return nil if data.nil? || (data['expires'] && data['expires'].to_i <= Time.now.to_i)
      person = person(data['person'])
      return nil if person.nil?
      # at most once a minute
      File.utime(Time.now,Time.now,apikey_file(token)) if File.mtime(apikey_file(token)) < Time.now - 60 rescue nil
      [person,data['services'].to_a]
    end #}}}

    # all other sessions of the user end, and links for a new password
    def password(person,new,token) #{{{
      store(person,new)
      FileUtils.rm_f(attempts('login',person))
      Dir.glob([file('sessions','*'),file('resets','*')]).each do |f|
        FileUtils.rm_f(f) if f != session(token) && File.read(f).split(' ',2)[1] == person.attributes['id']
      end
    end #}}}

    # Link for a new password, one hour. The address is the one an administrator has used,
    # because the address of a request can be forged.
    def reset_link(person) #{{{
      location = custom.find('/custom/registries/registry/@location').map(&:to_s).find { |l| l != '' }
      raise CEWebS::Error.new('address of the site not known',501) if location.nil?
      token = CEWebS::key
      FileUtils.mkdir_p(file('resets'),:mode => 0700)
      File.write(reset_file(token),"#{Time.now.to_i + 3600} #{person.attributes['id']}")
      URI.join(location,"../../#{path}index.html?m=RESET##{token}").to_s
    end #}}}
    def reset(token,new) #{{{
      raise CEWebS::Error.new('link not valid',403) unless CEWebS::key?(token) && File.exist?(reset_file(token))
      expires, id = File.read(reset_file(token)).split(' ',2)
      FileUtils.rm_f(reset_file(token))
      person = person(id)
      raise CEWebS::Error.new('link not valid',403) if person.nil? || expires.to_i < Time.now.to_i
      password(person,new,nil)
    end #}}}

    # nil removes the password
    def store(person,new) #{{{
      id = person.attributes['id']
      raise CEWebS::Error.new('invalid user',400) if id =~ /["']/
      path = "/persons/person[@id=\"#{id}\"]/@pass"
      operation, xml = new ? ['valueAdd',CEWebS::Password::create(new)] : ['valueDelete','']
      CEWebS::Configuration::apply(file('persons.xml'),operation,path,xml)
      # the services also know the users
      custom.find("/custom/registries/registry[@key!='']").each do |r|
        begin
          CEWebS::Remote.new(r.sfind('notification'),r.attributes['key']).call(:put,'persons',[['operation',operation],['path',path],['xml',xml]])
        rescue => e
          puts "#{r.attributes['name']}: #{e.message}"
        end
      end
    end #}}}

    ### targets

    # subject is the service the administration or report is about
    def target(name,subject=nil) #{{{
      doc = custom
      if [ADMINISTRATION,REPORT].include?(name)
        reg = doc.find("/custom/registries/registry[service/@name='#{subject.to_s[/\A\w+\z/]}']").first || doc.find('/custom/registries/registry').first
        url = reg.sfind(name == REPORT ? 'report' : 'administration')
        return Target.new(:name => name, :url => url, :instance => '0', :key => reg.attributes['key'], :command => 'show', :parameters => '', :registry => reg)
      end
      raise CEWebS::Error.new('target not found',404) unless name.to_s =~ /\A\w*\z/
      command, parameters = 'show', ''
      service = doc.find("/custom/registries/registry/service[@name='#{name}']").first
      description = service.sfind('comment') if service
      if service.nil?
        points = doc.find("//point[@service!='plain' and @service!='spacer' and @service!='hyperlink']")
        point = name.to_s == '' ? points.first : points.find { |p| p.attributes['name'] == name }
        raise CEWebS::Error.new('target not found',404) if point.nil?
        service = doc.find("/custom/registries/registry/service[@name='#{point.attributes['service']}']").first
        raise CEWebS::Error.new('target not found',404) if service.nil?
        name = point.attributes['name']
        command, parameters = point.sfind('command'), point.sfind('parameters')
      end
      Target.new(
        :name => name, :description => description, :url => service.sfind('delivery'), :instance => service.sfind('instance'), :key => service.attributes['key'],
        :locked => service.attributes['locked'] == 'true', :command => command, :parameters => parameters, :service => service.attributes['name']
      )
    end #}}}

    # CEWebS://{target}/{document|file|chunk}/{command} => url
    # base is only necessary for texts that are not shown by the page
    def links(text,target,engine,base='') #{{{
      text.to_s.gsub(LINK) do
        to, mode, command = $1, $2, $3
        to = target if to == 'self'
        case mode
          when 'icon'
            size = %w{small large tiny}.include?(to) ? to : 'small'
            icon = [command + '.png',command + '.svg','image-missing.png'].find { |f| File.exist?(File.join(STATIC,'icons',size,f)) }
            "#{base}static/icons/#{size}/#{icon}"
          when 'document'; "#{base}index.html?t=#{to}&c=#{command}"
          else             "#{engine}content/#{mode}/#{command}?t=#{to}"
        end
      end.gsub('CEWebS-Link://','CEWebS://')
    end #}}}

    ### search

    # title and text of a page without markup, in one line
    def self::plain(page) #{{{
      CGI.unescapeHTML("#{page[:description]} #{page[:document].to_s.gsub(/<[^>]*>/,' ')}").gsub(/[[:space:]]+/,' ')
    end #}}}

    # entries of the cache that contain all words, their text is in {entry}.txt
    def grep(words) #{{{
      files = words.map do |w|
        IO.popen([{ 'LC_ALL' => 'C.UTF-8' },'grep','-rliF','--include=*.txt','-e',w,'--',file('cache')],:err => File::NULL) { |io| io.readlines(:chomp => true) }
      end
      files.reduce(:&).to_a.sort.filter_map { |f| Marshal.load(File.binread(f.delete_suffix('.txt'))) rescue nil }
    end #}}}

    ### services

    def registry(id); custom.find('/custom/registries/registry').find { |r| r.attributes['id'] == id } || raise(CEWebS::Error.new('repository not found',404)); end
    def repository(reg,language=nil); CEWebS::Remote.new(reg.sfind('repository'),reg.attributes['key'],:language => language); end

    # element of a service and its repository
    def service(name) #{{{
      node = name =~ /\A\w+\z/ && custom.find("/custom/registries/registry/service[@name='#{name}']").first
      raise CEWebS::Error.new('service not found',404) unless node
      [node,node.parent]
    end #}}}

    # new repositories have no key, and have to know where the engine is
    def register(address); locate { "#{address}/administration/#{@name}" }; end

    # Repositories have to know if the directory has been moved. Only the name changes, because
    # the address of a request can be forged. Nobody has to wait for it.
    def moved #{{{
      return if LOCK.locked? || custom.find('/custom/registries/registry/@location').all? { |l| ['',@name].include?(l.to_s[/[^\/]*\z/]) }
      Thread.new { locate { |old| old.sub(/[^\/]+\z/,@name) } }
    end #}}}

    # a copy has the same key, the repositories stay with the original as long as it exists
    def copy?(registry) #{{{
      old = registry.attributes['location'].to_s[/[^\/]+\z/]
      return false if old.nil? || old == @name || Site::directory(old).nil?
      Site.new(old).custom.find('/custom/registries/registry/@key').any? { |k| k.to_s == registry.attributes['key'] }
    end #}}}

    def locate #{{{
      LOCK.synchronize do
        custom.find('/custom/registries/registry').each do |r|
          link = yield(r.attributes['location'].to_s)
          next if link == '' || (r.attributes['key'] != '' && (r.attributes['location'] == link || copy?(r)))
          begin
            id, key = r.attributes['id'], r.attributes['key']
            if key == ''
              res = CEWebS::Remote.new(r.sfind('repository'),nil).call(:post,'',[['key',r.attributes['authentication']],['link',link]])[1]
              key = CEWebS::Messages::parse_list(res)[0][:key]
              change(id,'key',key)
            end
            # the repository reads the configuration of the engine before it answers
            CEWebS::Remote.new(r.sfind('repository'),key).call(:put,'',[['link',link]])
            change(id,'location',link)
          rescue => e
            puts "#{r.attributes['name']}: #{e.message}"
          end
        end
      end
    end #}}}

    def subscribe(registry,id,comment) #{{{
      reg = registry(registry)
      res = repository(reg).call(:post,'services',[['id',id],['comment',comment]])[1]
      new = CEWebS::Messages::parse_list(res)[0]
      modify do |doc|
        num = doc.find('/custom/registries/registry/service/@name').map { |n| n.to_s[/\d+/].to_i }.max.to_i + 1
        node = doc.find('/custom/registries/registry').find { |r| r.attributes['id'] == registry }.add('service',{ 'name' => "service#{num}", 'key' => new[:key], 'locked' => 'false' })
        node.add('delivery',new[:delivery])
        node.add('instance',new[:instance])
        node.add('comment',comment)
      end
    end #}}}

    def unsubscribe(name) #{{{
      node, reg = service(name)
      repository(reg).call(:delete,"services/#{node.attributes['key']}")
      modify do |doc|
        doc.find("//service[@name='#{name}']").delete_all!
        doc.find("//point[@service='#{name}']").delete_all!
      end
    end #}}}

    # menu points with the old name are also renamed
    def rename(name,comment) #{{{
      node, reg = service(name)
      old = node.sfind('comment')
      repository(reg).call(:put,"services/#{node.attributes['key']}",[['comment',comment]])
      modify do |doc|
        doc.find("//service[@name='#{name}']/comment").first.text = comment
        doc.find("//point[@service='#{name}']/text").each { |t| t.text = comment if t.text == old }
      end
    end #}}}

    def lock(name,locked) #{{{
      service(name)
      modify { |doc| doc.find("//service[@name='#{name}']").first.attributes['locked'] = locked ? 'true' : 'false' }
    end #}}}

    def menu=(xml) #{{{
      new = XML::Smart.string(xml) rescue raise(CEWebS::Error.new('invalid menu',400))
      valid = new.validate_against(XML::Smart.open(File.join(__dir__,'..','..','..','menupoints.rng')))
      names = new.find('//point/@name').map(&:to_s)
      raise CEWebS::Error.new('invalid menu',400) unless valid && names.uniq == names
      modify { |doc| doc.find('/custom/menupoints').first.replace_by(new.root) }
    end #}}}

    private

    def session(token); file('sessions',Digest::SHA256.hexdigest(token.to_s)); end
    def apikey_file(token); file('apikeys',Digest::SHA256.hexdigest(token.to_s)); end
    def reset_file(token); file('resets',Digest::SHA256.hexdigest(token.to_s)); end
    def attempts(what,person); file('attempts',Digest::SHA256.hexdigest("#{what} #{person.attributes['id']}")); end
    def modify(&blk); XML::Smart.modify(file('custom.xml'),&blk); end
    def change(registry,attribute,value) #{{{
      modify { |doc| doc.find('/custom/registries/registry').find { |r| r.attributes['id'] == registry }.attributes[attribute] = value }
    end #}}}
  end
end
