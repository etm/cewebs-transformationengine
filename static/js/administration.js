// Please see the LICENSE.GPL file for copyright and distribution information
//
// index.html?m=ADMIN                                     services, menu points, and links to the configuration
// index.html?m=ADMIN_SERVICES                            subscribe to a service
// index.html?m=ADMIN_MENUPOINTS                          add a menu point
// index.html?m=ADMIN_MENUPOINTS_EDIT&point={name}        change the labels and the target of a menu point
// index.html?m=ADMIN_CEWEBS_LINK_INFO&service={service}  links to a service
// index.html?m=ADMIN_APIKEYS_NEW                         new key for programs
var CEWebS_Administration = (function() {
  var XMLNS = 'http://www.w3.org/XML/1998/namespace';

  function icon(c, name, label, attributes) {
    return c.el('img', Object.assign({ src: 'static/icons/small/' + name + '.png', class: 'small', width: 16, height: 16, alt: label, title: label }, attributes));
  }
  function action(c, children, process) {
    return c.el('a', { href: '#', onclick: function(event) { event.preventDefault(); process(); } }, children);
  }
  function config(target, command, parameters) {
    return '?t=CEWebSInternalAdministration&c=' + command + '&CEWebS_t=' + target + (parameters || '');
  }
  async function change(c, method, path, data) {
    try {
      await c.request(method, path, data);
      location.assign('?m=ADMIN');
    } catch (e) {
      alert(e.message);
    }
  }
  function save(c, menu) { return change(c, 'PUT', 'menu', { menu: new XMLSerializer().serializeToString(menu) }); }
  function subscribed(c, services) { return c.all(services, 'registry').flatMap(function(r) { return c.all(r, 'service'); }); }

  // command?parameters of all pages that can be linked
  async function entrypoints(c, service) {
    return c.el('select', { size: 1, name: 'entry_point' }, c.all(await c.request('GET', 'services/' + service + '/entrypoints'), 'item').map(function(e) {
      return c.el('option', { value: c.value(e, 'command') + '?' + c.value(e, 'parameters') }, c.value(e, 'description'));
    }));
  }

  /* ---- overview ---- */

  function general(c, services) {
    var el = c.el;
    function row(href, title, details) {
      return el('tr', {}, [el('td', {}, '•'), el('td', {}, [el('div', {}, el('a', { href: href }, title)), el('div', {}, details)])]);
    }
    return el('table', { class: 'list margin-bottom-huge margin-left-huge' }, c.all(services, 'registry').flatMap(function(r) {
      return c.all(r, 'shared').map(function(s) {
        return row(config('Shared', 'gui', '&CEWebS_part=' + encodeURIComponent(s.getAttribute('id'))), c.value(s, 'short'), c.value(s, 'long'));
      });
    }).concat(row(config('Engine', 'show'), c.text('engine'), c.text('engine_desc'))));
  }

  function service(c, s) {
    var el = c.el, name = s.getAttribute('name'), locked = s.getAttribute('locked') == 'true';
    return el('tr', {}, [
      el('td', {}, '•'),
      el('td', { class: 'margin-right-small' }, action(c, icon(c, 'edit-delete', c.text('services_del')), function() {
        if (prompt(c.text('services_del_it'), '') == c.text('services_del_yes')) change(c, 'DELETE', 'services/' + name);
      })),
      el('td', { class: 'margin-right-small' }, el('a', { href: '?m=ADMIN_CEWEBS_LINK_INFO&service=' + name }, icon(c, 'go-jump', c.text('cewebs_link_info')))),
      el('td', { class: 'margin-right-small' }, action(c, icon(c, locked ? 'locked' : 'unlocked', c.text('services_lock')), function() {
        change(c, 'PUT', 'services/' + name, { locked: !locked });
      })),
      el('td', { class: 'margin-right-big' }, action(c, icon(c, 'accessories-text-editor', c.text('services_rename')), function() {
        var comment = prompt(c.text('services_rename'), c.value(s, 'comment'));
        if (comment === null) return;
        if (!comment.trim()) return alert(c.text('comment_error'));
        change(c, 'PUT', 'services/' + name + '/comment', { comment: comment });
      })),
      el('td', {}, '['),
      el('td', {}, [el('em', {}, name), ', ', el('em', {}, c.value(s, 'instance'))]),
      el('td', { class: 'margin-right-big' }, ']'),
      el('td', { class: 'margin-right-big' }, el('a', { href: config(name, 'show', '&CEWebS_s=Services') }, c.value(s, 'comment') + ' ' + c.text('administration_config')))
    ]);
  }

  // Can be sorted by dragging. Indented points belong to the last one that is not.
  function sortable(c, menu) {
    var el = c.el;
    var points = Array.from(menu.querySelectorAll('point'));
    var button = el('input', { type: 'submit', value: c.text('menupoints_save_order'), disabled: 'disabled' });
    function changed() { button.disabled = false; }
    var body = el('tbody', { id: 'menupoint_list' }, [
      el('tr', {}, [
        el('td', {}, '•'),
        el('td', { colspan: 8 }, el('a', { href: '?m=ADMIN_MENUPOINTS' }, [icon(c, 'document-new', ''), ' ' + c.text('menupoints_new')]))
      ])
    ].concat(points.map(function(p, i) {
      return el('tr', { id: 'point_' + i, class: 'sort' }, [
        el('td', {}, '•'),
        el('td', { class: 'margin-right-small' }, icon(c, 'mail-send-receive', c.text('menupoints_order'), { class: 'small handle' })),
        el('td', { class: 'margin-right-small' }, icon(c, 'format-indent-more', c.text('menupoints_indent'), {
          class: 'small click' + (p.parentNode == menu ? ' disabled' : ''),
          onclick: function(event) { event.target.classList.toggle('disabled'); changed(); }
        })),
        el('td', { class: 'margin-right-small' }, action(c, icon(c, 'edit-delete', c.text('menupoints_del_it')), function() {
          if (confirm(c.text('menupoints_del_it'))) { p.remove(); save(c, menu); }
        })),
        el('td', { class: 'margin-right-big' }, el('a', { href: '?m=ADMIN_MENUPOINTS_EDIT&point=' + encodeURIComponent(p.getAttribute('name')) },
          icon(c, 'accessories-text-editor', c.text('menupoints_edit')))),
        el('td', {}, '['),
        el('td', { class: 'size-m' }, el('em', {}, p.getAttribute('name'))),
        el('td', { class: 'margin-right-big' }, ']'),
        el('td', { class: 'margin-right-big' }, c.value(p, 'text'))
      ]);
    })));
    function order(event) {
      event.preventDefault();
      var last = null;
      var rows = Array.from(body.querySelectorAll('tr.sort'));
      points.forEach(function(p) { p.remove(); });
      rows.forEach(function(row) {
        var p = points[row.id.replace('point_', '')];
        if (last && !row.querySelector('img.click').classList.contains('disabled')) {
          last.append(p);
        } else {
          menu.append(p);
          last = p;
        }
      });
      save(c, menu);
    }
    return {
      nodes: [el('table', { class: 'list margin-bottom-huge margin-left-huge' }, body), el('form', { onsubmit: order }, button)],
      start: function() { jQuery(body).sortable({ axis: 'y', scroll: false, handle: '.handle', items: '.sort', update: changed }); }
    };
  }

  async function overview(c) {
    var el = c.el;
    var services = await c.request('GET', 'services');
    var points = sortable(c, await c.request('GET', 'menu'));
    var keys = await c.request('GET', 'apikeys');
    await c.bundle('jquery');
    c.show([
      el('h1', { html: c.string('config') }),
      el('p', { html: c.string('config_desc') }),
      services.querySelector('down') ? el('p', { class: 'urgent', html: c.string('repository_down') }) : '',
      general(c, services),
      el('h1', { html: c.string('services') }),
      el('p', { html: c.string('services_desc') }),
      el('table', { class: 'list margin-bottom-huge margin-left-huge' }, [
        el('tr', {}, [
          el('td', {}, '•'),
          el('td', { colspan: 8 }, el('a', { href: '?m=ADMIN_SERVICES' }, [icon(c, 'document-new', ''), ' ' + c.text('services_new')]))
        ])
      ].concat(subscribed(c, services).map(function(s) { return service(c, s); }))),
      el('h1', { html: c.string('menupoints') }),
      el('p', { html: c.string('menupoints_desc') })
    ].concat(points.nodes, apikeys(c, keys)));
    points.start();
  }

  /* ---- keys for programs ---- */

  function day(iso) { return iso.substring(0, 10); }
  // the names of the services, as service1, ... tell nothing
  function servicenames(c, keys) {
    return Object.fromEntries(c.all(c.all(keys, 'services')[0], 'service').map(function(s) { return [s.getAttribute('name'), s.textContent]; }));
  }

  function apikeys(c, keys) {
    var el = c.el, names = servicenames(c, keys);
    return [
      el('h1', { html: c.string('apikeys') }),
      el('p', { html: c.string('apikeys_desc') }),
      el('table', { class: 'list margin-bottom-huge margin-left-huge' }, [
        el('tr', {}, [
          el('td', {}, '•'),
          el('td', { colspan: 7 }, el('a', { href: '?m=ADMIN_APIKEYS_NEW' }, [icon(c, 'document-new', ''), ' ' + c.text('apikeys_new')]))
        ])
      ].concat(c.all(keys, 'apikey').map(function(k) {
        return el('tr', {}, [
          el('td', {}, '•'),
          el('td', { class: 'margin-right-big' }, action(c, icon(c, 'edit-delete', c.text('apikeys_del')), function() {
            if (confirm(c.text('apikeys_del_it'))) change(c, 'DELETE', 'apikeys/' + k.getAttribute('id'));
          })),
          el('td', { class: 'margin-right-big' }, el('em', {}, c.value(k, 'name'))),
          el('td', { class: 'margin-right-big' }, c.value(k, 'person')),
          el('td', { class: 'margin-right-big' }, c.all(k, 'service').map(function(s) { return names[s.textContent] || s.textContent; }).join(', ')),
          el('td', { class: 'margin-right-big' }, c.text('apikeys_created') + ': ' + day(c.value(k, 'created'))),
          el('td', { class: 'margin-right-big' }, c.text('apikeys_used') + ': ' + (day(c.value(k, 'used')) || c.text('apikeys_never'))),
          el('td', {}, c.text('apikeys_expires') + ': ' + (day(c.value(k, 'expires')) || c.text('apikeys_never')))
        ]);
      })))
    ];
  }

  /* ---- subscribe to a service ---- */

  async function subscribe(c) {
    var el = c.el;
    var services = await c.request('GET', 'services');
    c.show([
      el('p', { html: c.string('services_desc') }),
      el('p', { html: c.string('services_available') }),
      el('ul', {}, c.all(services, 'registry').flatMap(function(r) {
        return c.all(r, 'available').map(function(a) {
          return el('li', {}, [
            el('strong', {}, action(c, c.value(a, 'name'), function() {
              var comment = prompt(c.text('comment'), '');
              if (comment === null) return;
              if (!comment.trim()) return alert(c.text('comment_error'));
              change(c, 'POST', 'services', { registry: r.getAttribute('id'), id: a.getAttribute('id'), comment: comment });
            })),
            el('br'), c.value(a, 'details')
          ]);
        });
      }))
    ], c.string('services'));
  }

  /* ---- links to a service ---- */

  async function links(c) {
    var el = c.el;
    var service = new URLSearchParams(location.search).get('service');
    var select = await entrypoints(c, service);
    var reveal = el('input', { class: 'size-max', type: 'text', name: 'reveal', size: 55 });
    var link = el('div');
    function collect(event) {
      if (event) event.preventDefault();
      var entry = select.value.replace(/\?$/, '').replace('?', '&');
      var url = new URL('index.html?t=' + service + '&c=' + entry, location.href).href;
      reveal.value = 'CEWebS://' + service + '/document/' + entry;
      link.replaceChildren('→ ', el('a', { href: url }, url));
    }
    c.show([
      el('p', { html: c.string('cewebs_link_info_desc') }),
      el('form', { onsubmit: collect }, [
        el('div', { class: 'margin-bottom-big' }, [
          el('span', { class: 'margin-left-small margin-right-small' }, select), ' ',
          el('input', { type: 'submit', value: c.text('cewebs_link_reveal') })
        ]),
        el('div', {}, reveal),
        link
      ])
    ], c.string('cewebs_link_info'));
    collect();
  }

  /* ---- labels of a menu point ---- */

  // language - text pairs, prefilled from existing [[language, text], ...]. The first one can not be removed.
  function labels(c, existing) {
    var el = c.el;
    var rows = el('div');
    function row(language, text, removable) {
      var r = el('div', {}, [
        el('button', { type: 'button', class: removable ? null : 'hidden', title: c.text('menupoints_add_ltexts_remove'), onclick: function() { r.remove(); } },
          icon(c, 'list-remove', c.text('menupoints_add_ltexts_remove'))), ' ',
        el('input', { type: 'text', name: 'language', value: language, maxlength: 5, size: 5 }), ' - ',
        el('input', { type: 'text', name: 'text', value: text })
      ]);
      rows.append(r);
      return r;
    }
    var first = (existing.length > 0 ? existing : [['de', '']]).map(function(e, i) { return row(e[0], e[1], i > 0); })[0];
    return {
      first: first.querySelector('[name=text]'),
      nodes: [
        el('h2', { html: c.string('menupoints_add_ltexts') }),
        el('p', { html: c.string('menupoints_add_ltexts_desc') }),
        rows,
        el('div', { class: 'margin-bottom-big margin-top-small' }, el('button', { type: 'button', title: c.text('menupoints_add_ltexts_add'), onclick: function() { row('de', '', true); } },
          icon(c, 'list-add', c.text('menupoints_add_ltexts_add'))))
      ],
      // the pairs of a submitted form, null (after telling why) if they are not valid
      read: function(data) {
        var languages = data.getAll('language'), texts = data.getAll('text');
        if (!languages.every(function(l) { return /^[a-z][a-z](-[A-Z][A-Z])?$/.test(l); })) { alert(c.text('menupoints_add_error_language')); return null; }
        if (!texts.every(function(t) { return t.trim(); })) { alert(c.text('menupoints_add_error_text')); return null; }
        return texts.map(function(t, i) { return [languages[i], t]; });
      }
    };
  }

  // replaces the text elements of a point, they have to come before command
  function relabel(point, pairs) {
    var doc = point.ownerDocument;
    Array.from(point.children).filter(function(n) { return n.localName == 'text'; }).forEach(function(n) { n.remove(); });
    var before = Array.from(point.children).find(function(n) { return n.localName == 'command'; }) || null;
    pairs.forEach(function(p) {
      var node = doc.createElement('text');
      node.setAttributeNS(XMLNS, 'xml:lang', p[0]);
      node.textContent = p[1];
      point.insertBefore(node, before);
    });
  }

  /* ---- target of a menu point ---- */

  // service and entry point, preselected from an existing point (null for a new one)
  function target(c, services, point) {
    var el = c.el;
    var current = point ? { type: point.getAttribute('service'), command: c.value(point, 'command'), parameters: c.value(point, 'parameters') } : null;
    var entry = el('span');
    async function update() {
      var same = current && select.value == current.type;
      if (select.value == 'hyperlink') return entry.replaceChildren(el('input', { type: 'text', name: 'entry_point', value: same ? current.command : 'https://', size: 30 }));
      if (!select.value.startsWith('service')) return entry.replaceChildren();
      var selected = select.value;
      entry.replaceChildren(c.text('menupoints_add_entry_point_wait'));
      try {
        var points = await entrypoints(c, selected);
        if (same) {
          // the current entry point stays selectable, also when the service does not offer it anymore
          var value = current.command + '?' + current.parameters;
          var option = Array.from(points.options).find(function(o) { return o.value == value; });
          if (!option) points.append(option = el('option', { value: value }, value));
          option.selected = true;
        }
        if (select.value == selected) entry.replaceChildren(points);
      } catch (e) {
        if (select.value == selected) entry.replaceChildren(c.text('error'));
      }
    }
    var select = el('select', { size: 1, name: 'service', onchange: update }, services.map(function(s) {
      return el('option', { value: s.getAttribute('name') }, c.value(s, 'comment'));
    }).concat([
      el('option', { value: 'hyperlink' }, c.text('hyperlink')),
      el('option', { value: 'spacer' }, c.text('spacer')),
      el('option', { value: 'plain' }, 'Text')
    ]));
    if (current) {
      // a service that is not subscribed anymore stays selectable
      if (!Array.from(select.options).some(function(o) { return o.value == current.type; })) select.append(el('option', { value: current.type }, current.type));
      select.value = current.type;
    }
    return {
      nodes: [
        el('h2', { html: c.string('menupoints_add_service') }),
        el('p', { html: c.string('menupoints_add_service_desc') }),
        select, ' ', entry
      ],
      update: update,
      // type, command and parameters of a submitted form, null (after telling why) if they are not valid
      read: function(data) {
        var type = data.get('service'), entered = data.get('entry_point');
        if (type == 'hyperlink' && !/^(https?:\/\/.|mailto:.)/.test(entered)) { alert(c.text('hyperlink') + ': https://'); return null; }
        if (type.startsWith('service') && !entered) { alert(c.text('menupoints_add_entry_point_wait')); return null; }
        return {
          type: type,
          command: type == 'hyperlink' ? entered : type.startsWith('service') ? entered.split('?')[0] : '',
          parameters: type.startsWith('service') ? entered.split('?').slice(1).join('?') : ''
        };
      }
    };
  }

  // sets service, command and parameters of a point, they come after the text elements and before sub points
  function retarget(point, goal) {
    var doc = point.ownerDocument;
    var children = Array.from(point.children);
    var command = children.find(function(n) { return n.localName == 'command'; });
    var parameters = children.find(function(n) { return n.localName == 'parameters'; });
    var before = children.find(function(n) { return n.localName == 'point'; }) || null;
    if (!command) point.insertBefore(command = doc.createElement('command'), before);
    if (!parameters) point.insertBefore(parameters = doc.createElement('parameters'), before);
    point.setAttribute('service', goal.type);
    command.textContent = goal.command;
    parameters.textContent = goal.parameters;
  }

  /* ---- add a menu point ---- */

  async function add(c) {
    var el = c.el;
    var services = subscribed(c, await c.request('GET', 'services'));
    var menu = await c.request('GET', 'menu');
    var texts = labels(c, []);

    // the name is derived from the first label until it is changed
    var named = false;
    var name = el('input', { type: 'text', name: 'name', maxlength: 15, size: 20, onchange: function() { named = true; } });
    texts.first.addEventListener('input', function(event) {
      if (!named) name.value = event.target.value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().substring(0, 15);
    });
    var where = target(c, services, null);

    function submit(event) {
      event.preventDefault();
      var data = new FormData(event.target);
      if (!/^[a-z0-9]+$/.test(data.get('name'))) return alert(c.text('menupoints_add_error_name'));
      var pairs = texts.read(data);
      if (!pairs) return;
      var goal = where.read(data);
      if (!goal) return;

      var unique = data.get('name');
      for (var i = 1; menu.querySelector('point[name="' + unique + '"]'); i++) unique = data.get('name') + i;
      var point = menu.ownerDocument.createElement('point');
      point.setAttribute('name', unique);
      relabel(point, pairs);
      retarget(point, goal);
      menu.append(point);
      save(c, menu);
    }

    c.show([
      el('p', { html: c.string('menupoints_add_desc') }),
      el('form', { onsubmit: submit }, texts.nodes.concat([
        el('h2', { html: c.string('menupoints_add_name') }),
        el('p', { html: c.string('menupoints_add_name_desc') }),
        name
      ], where.nodes, [
        el('p', {}, el('input', { type: 'submit', value: c.text('menupoints_save') }))
      ]))
    ], c.string('menupoints_add'));
    where.update();
  }

  /* ---- edit a menu point ---- */

  // labels, service and entry point can change. The short name stays, as CEWebS://name/... links and ?t=name addresses use it
  async function edit(c) {
    var el = c.el;
    var services = subscribed(c, await c.request('GET', 'services'));
    var menu = await c.request('GET', 'menu');
    var name = new URLSearchParams(location.search).get('point');
    var point = Array.from(menu.querySelectorAll('point')).find(function(p) { return p.getAttribute('name') == name; });
    if (!point) return c.show([el('p', { class: 'urgent' }, c.text('error'))], c.string('menupoints_edit'));
    var texts = labels(c, c.all(point, 'text').map(function(t) { return [t.getAttribute('xml:lang'), t.textContent]; }));
    var where = target(c, services, point);

    function submit(event) {
      event.preventDefault();
      var data = new FormData(event.target);
      var pairs = texts.read(data);
      if (!pairs) return;
      var goal = where.read(data);
      if (!goal) return;
      relabel(point, pairs);
      retarget(point, goal);
      save(c, menu);
    }

    c.show([
      el('form', { onsubmit: submit }, texts.nodes.concat([
        el('h2', { html: c.string('menupoints_add_name') }),
        el('p', {}, el('em', {}, name))
      ], where.nodes, [
        el('p', {}, el('input', { type: 'submit', value: c.text('menupoints_save') }))
      ]))
    ], c.string('menupoints_edit'));
    where.update();
  }

  /* ---- new key for programs ---- */

  // the key is only shown once, after saving
  async function newkey(c) {
    var el = c.el;
    var keys = await c.request('GET', 'apikeys');
    var expires = new Date();
    expires.setFullYear(expires.getFullYear() + 1);

    async function submit(event) {
      event.preventDefault();
      var data = new FormData(event.target);
      if (!data.get('name').trim()) return alert(c.text('apikeys_error_name'));
      if (!data.getAll('service').length) return alert(c.text('apikeys_error_services'));
      var key;
      try {
        key = c.value(c.all(await c.request('POST', 'apikeys', data), 'item')[0], 'key');
      } catch (e) {
        return alert(e.message);
      }
      var example = new URL(c.engine + 'content/document/show?t=' + data.get('service'), location.href).href;
      c.show([
        el('p', { html: c.string('apikeys_once') }),
        el('p', {}, el('input', { type: 'text', size: 36, style: 'font-family: monospace', readonly: true, value: key, onfocus: function(e) { e.target.select(); } })),
        el('p', { html: c.string('apikeys_example') }),
        el('pre', {}, "curl -H 'Authorization: Bearer " + key + "' '" + example + "'"),
        el('p', {}, ['[', el('a', { href: '?m=ADMIN' }, c.text('administration')), ']'])
      ], c.string('apikeys_new'));
    }

    c.show([
      el('p', { html: c.string('apikeys_new_desc') }),
      el('form', { onsubmit: submit }, [
        el('h2', { html: c.string('apikeys_name') }),
        el('input', { type: 'text', name: 'name', size: 30 }),
        el('h2', { html: c.string('apikeys_person') }),
        el('select', { size: 1, name: 'person' }, c.all(c.all(keys, 'persons')[0], 'person').map(function(p) {
          return el('option', { value: p.getAttribute('id') }, p.textContent + ' (' + p.getAttribute('id') + ')');
        })),
        el('h2', { html: c.string('apikeys_services') }),
        el('div', {}, c.all(c.all(keys, 'services')[0], 'service').map(function(s) {
          return el('div', {}, el('label', {}, [el('input', { type: 'checkbox', name: 'service', value: s.getAttribute('name') }), ' ', s.textContent]));
        })),
        el('h2', { html: c.string('apikeys_expires') }),
        el('p', { html: c.string('apikeys_expires_desc') }),
        el('input', { type: 'date', name: 'expires', value: expires.toISOString().substring(0, 10) }),
        el('p', {}, el('input', { type: 'submit', value: c.text('apikeys_save') }))
      ])
    ], c.string('apikeys_new'));
  }

  return { ADMIN: overview, ADMIN_SERVICES: subscribe, ADMIN_MENUPOINTS: add, ADMIN_MENUPOINTS_EDIT: edit, ADMIN_CEWEBS_LINK_INFO: links, ADMIN_APIKEYS_NEW: newkey };
})();
