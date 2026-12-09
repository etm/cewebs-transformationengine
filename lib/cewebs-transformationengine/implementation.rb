# Please see the LICENSE.GPL file for copyright and distribution information
require 'net/smtp'
require 'mimemagic'
require 'cewebs-servicesbase/service'
require_relative 'helpers/site'

module Engine
  SERVER = CEWebS::declaration(File.join(__dir__,'implementation.xml'))

  def self::implementation(opts) #{{{
    CEWebS::data_dir = File.expand_path(opts[:data_dir] || 'data',opts[:basepath])

    Proc.new do
      interface 'sites', &Engine::sites
      interface 'administration', &CEWebS::administration(Engine::Administration.new)
    end
  end #}}}

  class Answers < MarkUS
    template :page do
      page_ do
        style_ @site.custom.root.attributes['style']
        if @user
          user_ do
            id_ @user.attributes['id']
            name_ @user.attributes['name']
            role_ @user.attributes['admin']
          end
        end
        if @target
          target_ do
            name_ @target.name
            description_ @target.description
            command_ @target.command
            parameters_ @target.parameters
          end
        end
        strings_ do
          # markup in texts is escaped
          @site.strings(@language).find('*').each { |s| element_! s.qname.name, CGI.unescapeHTML(s.to_s) }
          nil
        end
        menu_ { template_! :points, @site.custom.find('/custom/menupoints/point') }
        nil
      end
    end
    template :points do |points|
      points.each do |p|
        point_ :name => p.attributes['name'], :service => p.attributes['service'] do
          text_ p.lfind('text',@language).to_s
          command_ p.sfind('command') if p.attributes['service'] == 'hyperlink'
          template_! :points, p.find('point')
        end
      end
      nil
    end

    template :services do
      services_ do
        @site.custom.find('/custom/registries/registry').each do |r|
          registry_ :id => r.attributes['id'] do
            name_ r.attributes['name']
            r.find('service').each do |s|
              service_ :name => s.attributes['name'], :locked => s.attributes['locked'] do
                comment_ s.sfind('comment')
                instance_ s.sfind('instance')
              end
            end
            begin
              repository = @site.repository(r,@language)
              repository.list('shared').each do |s|
                shared_ :id => s[:id] do
                  short_ s[:short]
                  long_ s[:long]
                end
              end
              repository.list('available').each do |a|
                available_ :id => a[:id] do
                  name_ a[:name]
                  details_ a[:details]
                end
              end
            rescue CEWebS::Error
              down_
            end
            nil
          end
        end
        nil
      end
    end

    template :reports do
      services_ do
        @site.custom.find('/custom/registries/registry').each do |r|
          r.find('service').each do |s|
            available = @site.repository(r).list("services/#{s.attributes['key']}/reports")[0][:available] rescue 'false'
            next unless available == 'true'
            service_ :name => s.attributes['name'] do
              comment_ s.sfind('comment')
            end
          end
        end
        nil
      end
    end

    # the keys, and the persons and services a new one can have
    template :apikeys do
      apikeys_ do
        @site.apikeys.each do |k|
          apikey_ :id => k['id'] do
            name_ k['name']
            person_ k['person']
            k['services'].to_a.each { |s| service_ s }
            created_ Time.at(k['created'].to_i).iso8601
            used_ Time.at(k['used']).iso8601 if k['used']
            expires_ Time.at(k['expires']).iso8601 if k['expires']
          end
        end
        persons_ do
          XML::Smart.open(@site.file('persons.xml')).find('/persons/person').each { |p| person_ p.attributes['name'], :id => p.attributes['id'] }
          nil
        end
        services_ do
          @site.custom.find('/custom/registries/registry/service').each { |s| service_ s.sfind('comment'), :name => s.attributes['name'] }
          nil
        end
      end
    end

    def initialize(site,user,language,target=nil)
      @site, @user, @language, @target = site, user, language, target
    end
  end

  class DoSite < Riddl::Implementation
    include CEWebS::Respond

    HITS   = 20
    INLINE = /\A(image\/(png|jpeg|gif|webp)|application\/pdf|(audio|video)\/.*)\z/

    def response #{{{
      respond do
        # browsers tell if a request comes from a page of somebody else
        raise CEWebS::Error.new('not allowed',403) if @m.to_s != 'get' && ![nil,'same-origin'].include?(@h['SEC_FETCH_SITE'])
        @begin    = clock
        @times    = {}
        @site     = Site.new(@r[0])
        # programs send a key instead of the cookie, it only allows some services (scope)
        if (key = @h['AUTHORIZATION'].to_s[/\ABearer\s+(\S+)\s*\z/i,1])
          @user, @scope = @site.apikey(key)
          raise CEWebS::Error.new('invalid key',401) if @user.nil?
        else
          @token  = @h['COOKIE'].to_s[/(?:\A|;\s*)#{cookie}=(\h{32})/,1]
          @user   = @site.user(@token)
        end
        @language = languages
        send(@a[0])
      end
    end #}}}

    private

    def cookie; "cewebs_#{@site.name.gsub(/\W/,'_')}"; end
    # never with a key, even if its person is an administrator
    def admin?;  @scope.nil? && @user && @user.attributes['admin'] == 'true'; end
    def report?; @scope.nil? && @user && %w{true limited}.include?(@user.attributes['admin']); end
    def scope?(target); @scope.nil? || @scope.include?(target.service); end
    def allow(condition); raise CEWebS::Error.new('not allowed',@user ? 403 : 401) unless condition; end
    def text(index); @p[index].value.to_s.dup.force_encoding('UTF-8').scrub; end
    def answer(template,target=nil) #{{{
      Riddl::Parameter::Complex.new('result','text/xml',Answers.new(@site,@user,@language,target).xml_!(template))
    end #}}}

    # where browsers and the AMan reach the engine, proxies have to pass it on
    def address #{{{
      proto  = @h['X_FORWARDED_PROTO'] == 'https' ? 'https' : 'http'
      host   = (@h['X_FORWARDED_HOST'] || @h['HOST']).to_s[/\A[\w.:\[\]-]+\z/]
      prefix = @h['X_FORWARDED_PREFIX'].to_s[/\A\/[\w.~\/-]*\z/].to_s.sub(/\/+\z/,'')
      raise CEWebS::Error.new('invalid host',400) if host.nil?
      "#{proto}://#{host}#{prefix}"
    end #}}}
    # the engine is in the root of the web server
    def base; URI.join(address + '/',"../#{@site.path}").to_s; end

    # best first
    def languages #{{{
      ret = @h['ACCEPT_LANGUAGE'].to_s.split(',').filter_map do |l|
        name, q = l.strip.split(/\s*;\s*q=/)
        [-(q || 1).to_f,name] if name =~ /\A[\w-]+\z/
      end
      ret.sort_by.with_index { |e,i| [e[0],i] }.map(&:last)
    end #}}}

    def page #{{{
      @site.moved
      name = @p.value('t').to_s
      target = begin
        @site.target(name)
      rescue CEWebS::Error
        nil
      end
      answer :page, target
    end #}}}

    ### users

    def cookie!(token,days) #{{{
      attrs = ["#{cookie}=#{token}","Path=#{URI(address).path}/#{@site.name}/",'HttpOnly','SameSite=Lax']
      attrs << "Max-Age=#{days * 24 * 3600}" if days
      attrs << 'Secure' if address.start_with?('https')
      @headers << Riddl::Header.new('Set-Cookie',attrs.join('; '))
    end #}}}

    def login #{{{
      permanent = text(2) == 'true'
      cookie! @site.login(text(0),text(1),permanent ? 365 : 7), permanent ? 365 : nil
      []
    end #}}}
    def logout #{{{
      @site.logout(@token)
      cookie! '', 0
      []
    end #}}}

    def password #{{{
      allow @user && @scope.nil?
      # the password of a mail account can not be changed here
      raise CEWebS::Error.new('wrong password',403) if @user.attributes['pass'].to_s == '' || !@site.password?(@user,text(0))
      raise CEWebS::Error.new('password missing',400) if text(1) == ''
      @site.password(@user,text(1),@token)
      []
    end #}}}

    def email #{{{
      smtp = Site::config.find('/engine/smtp').first
      raise CEWebS::Error.new('email not configured',501) if smtp.nil? || smtp.attributes['host'] == ''
      person = @site.person(text(0))
      raise CEWebS::Error.new('user not found',404) if person.nil? || person.attributes['email'].to_s == '' || person.attributes['pass'].to_s == ''
      @site.attempt('email',person,3)
      s = @site.strings(@language)
      clean = lambda { |v| v.to_s.gsub(/[\r\n]+/,' ') }
      mail = [
        "From: #{clean.call(s.sfind('sender'))}",
        "To: #{clean.call(person.attributes['email'])}",
        "Subject: =?UTF-8?B?#{[s.sfind('sendsubject')].pack('m0')}?=",
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: base64',
        '',
        [s.sfind('sendmessage') % [person.attributes['name'],@site.reset_link(person)]].pack('m')
      ].join("\r\n")
      Net::SMTP.start(smtp.attributes['host'],smtp.attributes['port'].to_i) do |c|
        c.send_message mail, clean.call(s.sfind('sender')), clean.call(person.attributes['email'])
      end
      []
    end #}}}
    def reset #{{{
      raise CEWebS::Error.new('password missing',400) if text(1) == ''
      @site.reset(text(0),text(1))
      []
    end #}}}

    ### administration

    def reports #{{{
      allow report?
      answer :reports
    end #}}}
    def services #{{{
      allow admin?
      @site.register(address)
      answer :services
    end #}}}
    def subscribe #{{{
      allow admin?
      @site.subscribe(text(0),text(1),text(2))
      []
    end #}}}
    def lock #{{{
      allow admin?
      @site.lock(@r[2],text(0) == 'true')
      []
    end #}}}
    def rename #{{{
      allow admin?
      raise CEWebS::Error.new('name missing',400) if text(0).strip == ''
      @site.rename(@r[2],text(0).strip)
      []
    end #}}}
    def unsubscribe #{{{
      allow admin?
      @site.unsubscribe(@r[2])
      []
    end #}}}
    def entrypoints #{{{
      allow admin?
      node, reg = @site.service(@r[2])
      xml :list, @site.repository(reg,@language).list("services/#{node.attributes['key']}/entrypoints")
    end #}}}
    def menu #{{{
      allow admin?
      Riddl::Parameter::Complex.new('result','text/xml',@site.custom.find('/custom/menupoints').first.dump)
    end #}}}
    def menu! #{{{
      allow admin?
      @site.menu = text(0)
      []
    end #}}}
    def apikeys #{{{
      allow admin?
      answer :apikeys
    end #}}}
    # the only time the key is shown, expires is a day (yyyy-mm-dd) or empty
    def apikey #{{{
      allow admin?
      value = lambda { |name| @p.value(name).to_s.dup.force_encoding('UTF-8').scrub }
      services = @p.select { |p| p.name == 'service' }.map { |p| p.value.to_s }
      expires = nil
      if (day = value.call('expires')) != ''
        y, m, d = day.match(/\A(\d{4})-(\d\d)-(\d\d)\z/)&.captures&.map(&:to_i)
        raise CEWebS::Error.new('invalid date',400) unless y && Date.valid_date?(y,m,d)
        expires = Time.new(y,m,d,23,59,59)
      end
      xml :list, [{ :key => @site.apikey_create(value.call('name'),value.call('person'),services,expires) }]
    end #}}}
    def revoke #{{{
      allow admin?
      @site.apikey_revoke(@r[2])
      []
    end #}}}

    ### content

    def content #{{{
      mode, command = @r[2], @r[3]
      raise CEWebS::Error.new('not found',404) unless %w{document file chunk}.include?(mode)
      subject = @p.value('CEWebS_t')
      target  = @site.target(@p.value('t').to_s,subject.is_a?(String) ? subject : nil)
      allow admin?  if target.name == Site::ADMINISTRATION
      allow report? if target.name == Site::REPORT
      allow scope?(target)
      raise CEWebS::Error.new(@site.strings(@language).sfind('error'),503) if target.locked

      paras = parameters(target)
      if mode == 'chunk'
        # never cached, services have to check the user
        _, body, headers = remote(target).call(:post,"#{target.instance}/chunk/#{command}",paras)
        return chunk(target,body,headers)
      end
      body, headers = fetch(target,mode,command,paras)
      ret = send(mode,target,body,headers)
      timing if admin?
      ret
    end #}}}

    ### speed, in ms

    def clock; Process.clock_gettime(Process::CLOCK_MONOTONIC,:float_millisecond); end
    def timed(name) #{{{
      start = clock
      ret = yield
      @times[name] = clock - start
      ret
    end #}}}
    # shown by the page and the developer tools of browsers
    def timing #{{{
      total = clock - @begin
      times = @times.merge(:engine => total - @times.values.sum, :total => total).map { |k,v| "#{k};dur=#{v.round(1)}" }
      times << 'cache' if @cached
      @headers << Riddl::Header.new('Server-Timing',times.join(', '))
    end #}}}

    def remote(target); CEWebS::Remote.new(target.url,target.key,:user => @user && @user.attributes['id'],:language => @language,:posted => @m.to_s == 'post'); end

    # documents and files, services decide if the user can see them
    def fetch(target,mode,command,paras) #{{{
      names = paras.map { |p| p.is_a?(Riddl::Parameter::Complex) ? [p.name,p.filename] : [p.name,p.value] }
      res   = timed(:prepare) { remote(target).call(:post,"#{target.instance}/prepare/#{command}",names) }
      prep  = CEWebS::Messages::parse_prepare(res[1])
      allow @user if prep.authenticate
      cached(target,mode,prep.cachekey) do |modified|
        timed(:document) { remote(target).call(:post,"#{target.instance}/#{mode}/#{command}",paras,'CEWEBS-MODIFIED' => modified) }
      end
    end #}}}

    ### search

    # The cache contains pages of all users, so it only tells where to look
    def search #{{{
      words    = text(0).split(/[\s\0]+/).reject(&:empty?).first(10)
      services = @site.custom.find('/custom/registries/registry/service').to_h { |s| [s.attributes['key'],s.attributes['name']] }
      pages    = @site.grep(words).map { |e| [services[e[:key]],e[:href]] }.select(&:all?).uniq
      xml :list, pages.lazy.filter_map { |name,href| hit(name,href,words) }.first(HITS)
    end #}}}

    # request the page again, nil if the user can not see it
    def hit(name,href,words) #{{{
      target = @site.target(name)
      return nil if target.locked || !scope?(target)
      url   = transform(target,href)
      query = URI.decode_www_form(url.split('?',2)[1].to_s)
      paras = query.filter_map { |k,v| Riddl::Parameter::Simple.new($1,v) if k =~ /\ACEWebS_(.+)/ }
      page  = CEWebS::Messages::parse_document(fetch(target,'document',query.assoc('c')&.last,paras)[0]).search
      return nil if page.nil?
      content = Site::plain(page).downcase
      return nil unless words.all? { |w| content.include?(w.downcase) }
      { :service => target.description, :href => url, :description => CGI.unescapeHTML(page[:description].to_s) }
    rescue CEWebS::Error
      nil
    end #}}}

    # keys never leave the engine, so the AMan and RMan get them instead of names
    def parameters(target) #{{{
      @p.filter_map do |p|
        next unless p.name =~ /\ACEWebS_(.+?)(\[\])?\z/
        name = $1
        if p.is_a?(Riddl::Parameter::Complex)
          Riddl::Parameter::Complex.new(name,p.mimetype,p.value,p.filename)
        else
          value = p.value.to_s
          value = keys(target).invert[value] || value if name == 't' && target.registry
          Riddl::Parameter::Simple.new(name,value)
        end
      end
    end #}}}
    def keys(target) #{{{
      target.registry.find('service').to_h { |s| [s.attributes['key'],s.attributes['name']] }
    end #}}}
    def transform(target,text,base='') #{{{
      text = @site.links(text.dup.force_encoding('UTF-8').scrub,target.name,"#{address}/#{@site.name}/",base)
      keys(target).each { |key,name| text = text.gsub(key,name) } if target.registry
      text
    end #}}}

    def cached(target,mode,key) #{{{
      fname = @site.file('cache',Digest::SHA256.hexdigest([target.key,mode,key].join(' ')))
      old = key != '' && File.exist?(fname) ? Marshal.load(File.binread(fname)) : nil
      status, body, headers = yield(old && old[:modified])
      @cached = status == 304
      return old[:body], old[:headers] if status == 304 && old
      raise CEWebS::Error.new('no content',502) if status == 304
      headers = headers.slice('CONTENT_TYPE','CEWEBS_NAME','CEWEBS_MODIFIED','CEWEBS_TRANSFORM').transform_values(&:to_s)
      modified = mode == 'document' ? XML::Smart.string(body).find('string(/document/modified)') : headers['CEWEBS_MODIFIED']
      if key != '' && modified.to_s != ''
        FileUtils.mkdir_p(@site.file('cache'),:mode => 0700)
        page = CEWebS::Messages::parse_document(body).search if mode == 'document'
        page ? File.write(fname + '.txt',Site::plain(page)) : FileUtils.rm_f(fname + '.txt')
        File.binwrite(fname + ".#{Thread.current.object_id}",Marshal.dump(:modified => modified.to_s,:body => body,:headers => headers,:key => target.key,:href => page && page[:href]))
        File.rename(fname + ".#{Thread.current.object_id}",fname)
      end
      [body,headers]
    end #}}}

    def document(target,body,headers) #{{{
      doc = CEWebS::Messages::parse_document(body)
      doc.content = transform(target,doc.content)
      CEWebS::LISTS.each do |l|
        doc[l] = doc[l].map { |e| e.transform_values { |v| transform(target,v) } }
      end
      doc.search = nil
      xml :document, doc
    end #}}}

    def chunk(target,body,headers) #{{{
      Riddl::Parameter::Complex.new('result',headers['CONTENT_TYPE'] || 'text/plain; charset=utf-8',transform(target,body))
    end #}}}

    # Browsers keep files, but ask every time, so only users that can still see a file get it.
    # Proxies can change "tag" to W/"tag"
    def unchanged?(*parts) #{{{
      tag = Digest::SHA256.hexdigest(parts.map { |p| Digest::SHA256.digest(p.to_s) }.join)
      @headers << Riddl::Header.new('ETag',"\"#{tag}\"")
      @headers << Riddl::Header.new('Cache-Control','private, no-cache')
      return false unless @m.to_s == 'get' && @h['IF_NONE_MATCH'].to_s.include?("\"#{tag}\"")
      @status = 304
      true
    end #}}}

    # Files are uploaded by users. They must not be able to run scripts in the name of others.
    def file(target,body,headers) #{{{
      mime = headers['CONTENT_TYPE'].to_s
      name = headers['CEWEBS_NAME'].to_s
      body = transform(target,body,base) if headers['CEWEBS_TRANSFORM'] == 'true'
      inline = mime =~ INLINE || headers['CEWEBS_TRANSFORM'] == 'true'
      @headers << Riddl::Header.new('Content-Disposition',"#{inline ? 'inline' : 'attachment'}; filename*=UTF-8''#{name.gsub('+','%20')}")
      @headers << Riddl::Header.new('X-Content-Type-Options','nosniff')
      return [] if unchanged?(mime,name,body)
      Riddl::Parameter::Complex.new('result',mime,body)
    end #}}}
  end

  # the AMan manages the configuration of the sites
  class Administration < CEWebS::Administration
    def authorized?(site,key) #{{{
      Site::directory(site) && CEWebS::key?(key) && Site.new(site).custom.find('/custom/registries/registry/@key').any? { |k| k.to_s == key }
    end #}}}
    def directory(site); Site.new(site).file; end
    def create(*); raise CEWebS::Error.new('not possible',403); end
    def delete(*); raise CEWebS::Error.new('not possible',403); end

    def dynamic(site,part,path) #{{{
      case path
        when 'strings/strings'
          ele = XML::Smart.open_unprotected(CEWebS::data('Default','strings.default.xml')).root
          ele.attributes['xml:lang'] = "xx-#{('a'..'z').to_a.sample(2).join}"
          ele.dump
        when 'persons/person'
          doc = XML::Smart.string('<person/>')
          { 'id' => CEWebS::key[0..7], 'name' => 'Name', 'email' => '', 'pass' => CEWebS::Password::create(CEWebS::key), 'admin' => 'false', 'group' => '', 'team' => '' }.each { |k,v| doc.root.attributes[k] = v }
          doc.root.dump
      end
    end #}}}
  end

  def self::sites #{{{
    Proc.new do
      on resource do
        on resource 'page' do
          run DoSite, :page if get 'target'
        end
        on resource 'session' do
          run DoSite, :login if post 'login'
          run DoSite, :logout if delete
        end
        on resource 'password' do
          run DoSite, :password if put 'password'
          run DoSite, :email if post 'user'
        end
        on resource 'reset' do
          run DoSite, :reset if put 'reset'
        end
        on resource 'content' do
          on resource do
            on resource do
              run DoSite, :content if get 'all'
              run DoSite, :content if post 'all'
            end
          end
        end
        on resource 'search' do
          run DoSite, :search if get 'search'
        end
        on resource 'reports' do
          run DoSite, :reports if get
        end
        on resource 'services' do
          run DoSite, :services if get
          run DoSite, :subscribe if post 'service'
          on resource do
            run DoSite, :lock if put 'lock'
            run DoSite, :unsubscribe if delete
            on resource 'comment' do
              run DoSite, :rename if put 'comment'
            end
            on resource 'entrypoints' do
              run DoSite, :entrypoints if get
            end
          end
        end
        on resource 'menu' do
          run DoSite, :menu if get
          run DoSite, :menu! if put 'menu'
        end
        on resource 'apikeys' do
          run DoSite, :apikeys if get
          run DoSite, :apikey if post 'apikey'
          on resource do
            run DoSite, :revoke if delete
          end
        end
      end
    end
  end #}}}
end
