// Please see the LICENSE.GPL file for copyright and distribution information
//
// index.html?t={target}&c={command}&CEWebS_{parameter}=...   content of a service
// index.html?m={LOGIN|EMAIL|CHANGE|REPORT|ADMIN...}          pages of the engine
var CEWebS = (function() {
  // links and forms lead to index.html
  if (location.pathname.endsWith('/')) history.replaceState(null, '', 'index.html' + location.search + location.hash);
  // one engine for all sites, the name of a site is its path with : instead of /
  var engine = '/CEWebSEngine/' + (location.pathname.split('/').slice(1, -1).join(':') || ':') + '/';
  var page;
  // speed of the last request (only for administrators), and when loading began
  var times, began = 0;
  var loaded = {};
  var bundles = {
    jquery: ['jquery.min', 'jquery-ui.min', 'base64', 'printf'].map(function(f) { return 'jquery/' + f + '.js'; }),
    temml: ['temml/temml.min.js']
  };

  // element, attributes starting with on are event handlers, html is markup
  function el(name, attributes, children) {
    var ret = document.createElement(name);
    Object.entries(attributes || {}).forEach(function([key, value]) {
      if (value === null || value === undefined || value === false) return;
      if (key == 'html') ret.innerHTML = value;
      else if (key.startsWith('on')) ret.addEventListener(key.substring(2), value);
      else ret.setAttribute(key, value);
    });
    [].concat(children === undefined ? [] : children).forEach(function(c) { if (c !== null) ret.append(c); });
    return ret;
  }
  function id(name) { return document.getElementById(name); }
  function value(node, path) {
    var ret = node.querySelector(':scope > ' + path);
    return ret ? ret.textContent : '';
  }
  function all(node, path) { return Array.from(node.querySelectorAll(':scope > ' + path)); }
  function string(name) { return value(page, 'strings > ' + name); }
  // for buttons and attributes
  function plain(markup) { return new DOMParser().parseFromString(markup, 'text/html').body.textContent; }
  function text(name) { return plain(string(name)); }

  // data is FormData or an object, errors have a status. started is a fetch that is already running
  async function request(method, path, data, started) {
    var options = { method: method, credentials: 'same-origin' };
    if (data) options.body = data instanceof FormData || data instanceof URLSearchParams ? data : new URLSearchParams(data);
    var response = await (started || fetch(engine + path, options));
    var body = await response.text();
    times = response.headers.get('Server-Timing');
    if (!response.ok) throw Object.assign(new Error(response.status == 429 ? text('blocked') : body), { status: response.status });
    if (!(response.headers.get('Content-Type') || '').startsWith('text/xml')) return body;
    return new DOMParser().parseFromString(body, 'text/xml').documentElement;
  }

  function show(children, title) {
    id('content').replaceChildren.apply(id('content'), [].concat(title ? el('h1', { html: title }) : [], children));
  }
  function error(e) { show(el('div', { class: 'urgent' }, e.message)); }

  /* ---- layout ---- */

  function peg(href, label, title, post) { return ['[', el('a', { href: href, title: title, 'data-post': post, html: label }), '] ']; }

  // the body is hidden until its stylesheet is loaded
  async function layout() {
    await new Promise(function(done) {
      document.head.append(el('link', { rel: 'stylesheet', media: 'screen', href: 'static/styles/' + value(page, 'style') + '.css', onload: done, onerror: done }));
    });
    document.body.hidden = false;
    document.title = text('name');
    // a favicon in the strings replaces the CEWebS icons of index.html
    var favicon = text('favicon').trim();
    if (favicon) {
      document.querySelectorAll('link[rel="icon"]').forEach(function(l) { l.remove(); });
      document.head.append(el('link', { rel: 'icon', href: favicon }));
    }
    // %Y is the current year
    ['title1', 'title2', 'youarehere', 'contact'].forEach(function(n) { id(n).innerHTML = string(n).replace('%Y', new Date().getFullYear()); });
    var user = page.querySelector(':scope > user');
    var nav = [];
    if (user) {
      var role = value(user, 'role');
      if (role == 'true' || role == 'limited') nav.push(['report', { href: '?m=REPORT', html: string('report') }]);
      if (role == 'true') nav.push(['admin', { href: '?m=ADMIN', html: string('administration') }]);
      nav.push(['change', { href: '?m=CHANGE', html: string('change') }]);
      nav.push(['logout', { href: '#', title: value(user, 'name'), html: string('logout'), onclick: logout }]);
    } else {
      nav.push(['login', { href: '?m=LOGIN', html: string('login') }]);
    }
    id('hnav').append.apply(id('hnav'), nav.flatMap(function(n, i) { return ['[', el('a', n[1]), i < nav.length - 1 ? '] ' : ']']; }));
    // the same links on top of the menu, which styles show instead of hnav on small screens
    id('navmenu').append.apply(id('navmenu'), nav.map(function(n) { return el('li', { class: 'menu nav-' + n[0] }, el('a', n[1])); }));
    document.querySelector('#header .search').replaceChildren(el('form', { action: 'index.html' }, [
      el('input', { type: 'hidden', name: 'm', value: 'SEARCH' }),
      el('input', { type: 'text', name: 'search', placeholder: text('search'), value: new URLSearchParams(location.search).get('search') })
    ]));
  }

  // a service that is opened directly belongs to the last menu point, mode is a page of the engine
  function menu(target, mode) {
    var key = 'cewebs_active' + location.pathname;
    var points = Array.from(page.querySelectorAll('menu point'));
    function find(name) { return points.find(function(p) { return p.getAttribute('name') == name; }); }
    if (find(target)) sessionStorage.setItem(key, target);
    var active = sessionStorage.getItem(key);
    var visible = !mode && target != 'CEWebSInternalReport';
    function build(points) {
      return points.map(function(p) {
        var name = p.getAttribute('name');
        var service = p.getAttribute('service');
        if (service == 'spacer') return el('li', { class: 'spacer' }, ' ');
        var label = value(p, 'text');
        var href = service == 'hyperlink' ? value(p, 'command') : '?t=' + name;
        var children = all(p, 'point');
        var cls = ['menu'];
        if (visible && name == active) cls.push('theActiveMenuPoint');
        if (visible && children.some(function(c) { return c.getAttribute('name') == active; })) cls.push('theParentActiveMenuPoint');
        return el('li', { class: cls.join(' ') }, [
          service == 'plain' ? label : el('a', { href: href, target: service == 'hyperlink' ? '_blank' : null }, label),
          children.length > 0 ? el('ul', {}, build(children)) : null
        ]);
      });
    }
    id('points').replaceChildren.apply(id('points'), build(all(page, 'menu > point')));

    var point = find(active);
    document.title = text('name') + (point ? ' - ' + value(point, 'text') : '');
    var crumbs = [];
    if (/^ADMIN/.test(mode) || target == 'CEWebSInternalAdministration') {
      crumbs.push(el('a', { href: '?m=ADMIN', html: string('administration') }));
    } else if (mode == 'REPORT' || target == 'CEWebSInternalReport') {
      crumbs.push(el('a', { href: '?m=REPORT', html: string('report') }));
    } else if (!mode && !find(target) && value(page, 'target > description')) {
      crumbs.push(value(page, 'target > description'));
    } else {
      for (var p = point; p && p.nodeName == 'point'; p = p.parentNode) {
        var label = value(p, 'text');
        crumbs.unshift(p.getAttribute('service') == 'plain' ? label : el('a', { href: '?t=' + p.getAttribute('name') }, label));
      }
    }
    id('bread').replaceChildren.apply(id('bread'), crumbs.flatMap(function(c, i) { return i == 0 ? [c] : [' » ', c]; }));
  }

  /* ---- content of services ---- */

  // loaded at the same time, executed in order
  function load(src) {
    return new Promise(function(resolve, reject) {
      var script = el('script', { src: src, onload: resolve, onerror: reject });
      script.async = false;
      document.head.append(script);
    });
  }
  // only for pages that need it
  function bundle(name) {
    if (!bundles[name]) return Promise.resolve();
    if (!loaded[name]) {
      if (name == 'jquery') {
        document.head.append(el('link', { rel: 'stylesheet', href: 'static/styles/jquery-ui/jquery-ui.css' }));
        document.head.append(el('link', { rel: 'stylesheet', href: 'static/styles/jquery-ui/custom.css' }));
      }
      if (name == 'temml') document.head.append(el('link', { rel: 'stylesheet', href: 'static/styles/temml/Temml-Local.css' }));
      loaded[name] = Promise.all(bundles[name].map(function(f) { return load('static/js/' + f); }));
    }
    return loaded[name];
  }

  // formulas are TeX with delimiters, $...$ inline and \[...\] as block. They become MathML,
  // Temml is only loaded for pages that contain one. Errors in a formula are shown in its place.
  // Browsers without MathML, and formulas Temml can not handle, keep the TeX.
  async function formulas(node) {
    var spans = node.querySelectorAll('span.formula');
    if (spans.length == 0 || typeof MathMLElement == 'undefined') return;
    await bundle('temml');
    spans.forEach(function(s) {
      var tex = s.textContent;
      var block = tex.startsWith('\\[');
      try {
        temml.render(block ? tex.slice(2, -2) : tex.slice(1, -1), s, { displayMode: block });
        s.classList.remove('monospace');
      } catch (e) {
        s.textContent = tex;
      }
    });
  }

  // the time the engine needed, details are in the tooltip
  function speed(times) {
    var ms = {};
    times.split(', ').forEach(function(t) { var parts = t.split(';dur='); ms[parts[0]] = Math.round(parts[1]); });
    var lines = ['prepare', 'document', 'engine'].map(function(n) { return n + ': ' + ms[n] + 'ms' + (n == 'document' && 'cache' in ms ? ' (from cache)' : ''); });
    lines.push('browser, total: ' + Math.round(performance.now() - began) + 'ms');
    return el('span', { id: 'speed', title: lines.join('\n') }, '(' + ms.total + 'ms)');
  }

  async function display(doc) {
    var measured = times;
    var to = all(doc, 'headers').find(function(h) { return value(h, 'name') == 'Location'; });
    if (to) {
      var url = new URL(value(to, 'value'), location.href);
      if (url.href == location.href) location.reload(); else location.assign(url);
      return;
    }
    all(doc, 'links').forEach(function(l) {
      document.head.append(el('link', { rel: value(l, 'rel'), type: value(l, 'type'), href: plain(value(l, 'href')) }));
    });
    var crumbs = all(doc, 'breadcrumbs');
    crumbs.forEach(function(b) { id('bread').append(' » ', el('a', { href: plain(value(b, 'href')) }, value(b, 'text'))); });
    var access = all(doc, 'access').flatMap(function(a) { return peg(plain(value(a, 'href')), el('span', {}, value(a, 'text')).innerHTML, null, value(a, 'post') || null); });
    id('access').replaceChildren.apply(id('access'), access.length > 0 ? [el('span', {}, 'Quick Access:'), ' '].concat(access) : []);
    id('content').innerHTML = value(doc, 'content');
    // the content is already visible while its libraries are loaded
    var scripts = id('content').querySelectorAll('script');
    await bundle(value(doc, 'js'));
    // scripts that are added as markup are not executed
    scripts.forEach(function(old) {
      var script = document.createElement('script');
      Array.from(old.attributes).forEach(function(a) { script.setAttribute(a.name, a.value); });
      script.textContent = old.textContent;
      old.replaceWith(script);
    });
    // before scrolling to an anchor, as formulas change the height of the page
    await formulas(id('content'));
    id('contentcontainer').scrollTop = 0;
    if (location.hash) {
      var anchor = id(decodeURIComponent(location.hash.substring(1)));
      if (anchor) anchor.scrollIntoView();
    }
    if (measured) id('access').append(speed(measured));
  }

  // requested while the layout is still loading, ready is when it can be shown
  async function content(parameters, ready) {
    var target = page.querySelector(':scope > target');
    if (!target) {
      await ready;
      return show(el('div', {}, text('error')));
    }
    var command = parameters.get('c');
    var query = new URLSearchParams(parameters);
    if (!query.get('t')) query.set('t', value(target, 'name'));
    if (!command) {
      command = value(target, 'command');
      new URLSearchParams(plain(value(target, 'parameters'))).forEach(function(v, k) { query.append(k, v); });
    }
    query.delete('c');
    try {
      var doc = await request('GET', 'content/document/' + encodeURIComponent(command) + '?' + query);
      await ready;
      await display(doc);
    } catch (e) {
      await ready;
      if (e.status == 401) ask(login(function() { location.reload(); })); else error(e);
    }
  }

  // forms that lead to a page are sent in the background
  function intercept(form, submitter) {
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    var url = new URL(form.getAttribute('action') || '', location.href);
    if (method != 'post' || url.pathname != location.pathname || !url.searchParams.get('c')) return false;
    var data = new FormData(form, submitter || undefined);
    if (form.getAttribute('enctype') != 'multipart/form-data') data = new URLSearchParams(data);
    var query = new URLSearchParams(url.search);
    query.delete('c');
    function send() {
      began = performance.now();
      return request('POST', 'content/document/' + encodeURIComponent(url.searchParams.get('c')) + '?' + query, data).then(function(doc) {
        menu(url.searchParams.get('t'));
        return display(doc);
      }).catch(function(e) {
        // keep what has been entered
        if (e.status != 401) return alert(e.message);
        var box = login(function() { box.remove(); send(); });
        id('content').prepend(box);
        box.scrollIntoView();
      });
    }
    send();
    return true;
  }
  var submit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function() { if (!intercept(this)) submit.call(this); };
  // after the handlers of the form itself
  window.addEventListener('submit', function(event) {
    if (!event.defaultPrevented && intercept(event.target, event.submitter)) event.preventDefault();
  });
  // links that change something are sent like forms
  window.addEventListener('click', function(event) {
    var link = event.target.closest('a[data-post]');
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    intercept(el('form', { method: 'post', action: link.getAttribute('href') }));
  });

  /* ---- users ---- */

  // the last field of a form has a button
  function field(label, name, type, size, button) {
    return el('tr', {}, [
      el('td', { class: 'margin-right-huge align-vertical-center', html: label + ':' }),
      el('td', { class: 'margin-right-huge' }, el('input', { name: name, type: type, size: size, maxlength: 50 })),
      button ? el('td', {}, el('input', { type: 'submit', value: text(button) })) : null
    ]);
  }
  function choice(name, value, label, checked) {
    return el('tr', {}, [
      el('td', { class: 'margin-right-huge align-vertical-center' }, el('input', { name: name, type: 'radio', value: value, checked: checked })),
      el('td', { class: 'align-vertical-center', html: label })
    ]);
  }
  // form that is processed by a function, which returns a message
  function form(children, process) {
    var message = el('div', { class: 'urgent' });
    return el('form', {
      onsubmit: async function(event) {
        event.preventDefault();
        message.innerHTML = await process(new FormData(event.target)) || '';
      }
    }, [message].concat(children));
  }
  function ask(children) {
    show(children);
    id('content').querySelector('input').focus();
  }

  function login(success) {
    return el('div', {}, [
      el('div', { class: 'margin-bottom-huge', html: string('info') }),
      form([
        el('table', { class: 'margin-bottom-huge' }, [field(string('username'), 'user', 'text', 30), field(string('password'), 'password', 'password', 30, 'identify')]),
        el('table', {}, [choice('permanent', 'false', string('public'), 'checked'), choice('permanent', 'true', string('home'))])
      ], async function(data) {
        try {
          await request('POST', 'session', { user: data.get('user'), password: data.get('password'), permanent: data.get('permanent') });
          success();
        } catch (e) {
          return e.status == 403 ? string('failed') : e.message;
        }
      })
    ]);
  }
  async function logout(event) {
    event.preventDefault();
    await request('DELETE', 'session');
    location.assign('index.html');
  }

  var pages = {
    LOGIN: function() { ask(login(function() { location.assign('index.html'); })); },
    EMAIL: function() {
      ask([
        el('div', { class: 'margin-bottom-huge', html: string('sendinfo') }),
        form(el('table', {}, field(string('username'), 'user', 'text', 20, 'send')), async function(data) {
          if (!data.get('user').trim()) return alert(text('fieldsemptyerror'));
          try {
            await request('POST', 'password', { user: data.get('user') });
            show(el('div', { html: string('sendthanks') }));
          } catch (e) {
            return e.status == 404 ? string('sendnotfound') : e.message;
          }
        })
      ]);
    },
    // the link in the email
    RESET: function() {
      ask(form(el('table', {}, [
        field(string('newpassword'), 'new', 'password', 20),
        field(string('repeatpassword'), 'repeat', 'password', 20, 'identify')
      ]), async function(data) {
        if (['new', 'repeat'].some(function(n) { return !data.get(n).trim(); })) return alert(text('fieldsemptyerror'));
        if (data.get('new') != data.get('repeat')) return alert(text('notthesamepasserror'));
        try {
          await request('PUT', 'reset', { token: location.hash.substring(1), 'new': data.get('new') });
          show(el('div', { html: string('passchangethanks') }));
        } catch (e) {
          return e.status == 403 ? string('sendinvalid') : e.message;
        }
      }));
    },
    CHANGE: function() {
      ask([
        el('div', { class: 'margin-bottom-huge', html: string('passchangeinfo') }),
        form(el('table', { class: 'margin-bottom-huge' }, [
          field(string('oldpassword'), 'old', 'password', 20),
          field(string('newpassword'), 'new', 'password', 20),
          field(string('repeatpassword'), 'repeat', 'password', 20, 'identify')
        ]), async function(data) {
          if (['old', 'new', 'repeat'].some(function(n) { return !data.get(n).trim(); })) return alert(text('fieldsemptyerror'));
          if (data.get('new') != data.get('repeat')) return alert(text('notthesamepasserror'));
          try {
            await request('PUT', 'password', { old: data.get('old'), 'new': data.get('new') });
            show(el('div', { html: string('passchangethanks') }));
          } catch (e) {
            return e.status == 403 ? string('passchangeerror') : e.message;
          }
        })
      ]);
    },
    SEARCH: async function() {
      var search = new URLSearchParams(location.search).get('search') || '';
      var hits = all(await request('GET', 'search?' + new URLSearchParams({ q: search })), 'item');
      show([
        el('h1', {}, text('searchresults').replace('%s', function() { return search; })),
        hits.length == 0 ? el('em', { html: string('nosearchresults') }) : el('ol', { style: 'counter-reset: item 0;' }, hits.map(function(h) {
          return el('li', { style: 'counter-increment: item 1;' }, [el('strong', {}, value(h, 'service')), ': ', el('a', { href: value(h, 'href') }, value(h, 'description'))]);
        }))
      ]);
    },
    REPORT: async function() {
      var services = all(await request('GET', 'reports'), 'service');
      show([
        el('p', { html: string('reports_desc') }),
        el('ul', {}, services.map(function(s) {
          return el('li', {}, [
            el('span', { html: string('reportsfor') }), ' ',
            el('a', { href: '?t=CEWebSInternalReport&c=show&CEWebS_t=' + s.getAttribute('name') }, value(s, 'comment'))
          ]);
        }))
      ], string('reports'));
    }
  };

  async function start() {
    var parameters = new URLSearchParams(location.search);
    var target = parameters.get('t') || '';
    try {
      page = await request('GET', 'page?' + new URLSearchParams({ t: target }), null, window.CEWebS_page);
      var name = parameters.get('m');
      var mode = pages[name] || CEWebS_Administration[name];
      var ready = layout().then(function() { menu(mode ? '' : target || value(page, 'target > name'), mode ? name : ''); });
      if (mode) {
        await ready;
        await mode(CEWebS);
      } else {
        await content(parameters, ready);
      }
    } catch (e) {
      document.body.hidden = false;
      if (page && e.status == 401) ask(login(function() { location.reload(); })); else error(e);
    }
  }
  document.addEventListener('DOMContentLoaded', start);

  return { el: el, all: all, value: value, string: string, text: text, plain: plain, request: request, show: show, bundle: bundle, engine: engine };
})();
