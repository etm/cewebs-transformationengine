// Please see the LICENSE.GPL file for copyright and distribution information
//
// index.html?m=ADMIN                                     services, menu points, and links to the configuration
// index.html?m=ADMIN_SERVICES                            subscribe to a service
// index.html?m=ADMIN_MENUPOINTS                          add a menu point
// index.html?m=ADMIN_CEWEBS_LINK_INFO&service={service}  links to a service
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
        el('td', { colspan: 7 }, el('a', { href: '?m=ADMIN_MENUPOINTS' }, [icon(c, 'document-new', ''), ' ' + c.text('menupoints_new')]))
      ])
    ].concat(points.map(function(p, i) {
      return el('tr', { id: 'point_' + i, class: 'sort' }, [
        el('td', {}, '•'),
        el('td', { class: 'margin-right-small' }, icon(c, 'mail-send-receive', c.text('menupoints_order'), { class: 'small handle' })),
        el('td', { class: 'margin-right-small' }, icon(c, 'format-indent-more', c.text('menupoints_indent'), {
          class: 'small click' + (p.parentNode == menu ? ' disabled' : ''),
          onclick: function(event) { event.target.classList.toggle('disabled'); changed(); }
        })),
        el('td', { class: 'margin-right-big' }, action(c, icon(c, 'edit-delete', c.text('menupoints_del_it')), function() {
          if (confirm(c.text('menupoints_del_it'))) { p.remove(); save(c, menu); }
        })),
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
    ].concat(points.nodes));
    points.start();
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

  /* ---- add a menu point ---- */

  async function add(c) {
    var el = c.el;
    var services = subscribed(c, await c.request('GET', 'services'));
    var menu = await c.request('GET', 'menu');

    var labels = el('div');
    function label(removable) {
      var row = el('div', {}, [
        el('button', { type: 'button', class: removable ? null : 'hidden', title: c.text('menupoints_add_ltexts_remove'), onclick: function() { row.remove(); } },
          icon(c, 'list-remove', c.text('menupoints_add_ltexts_remove'))), ' ',
        el('input', { type: 'text', name: 'language', value: 'de', maxlength: 5, size: 5 }), ' - ',
        el('input', { type: 'text', name: 'text' })
      ]);
      labels.append(row);
      return row;
    }

    // the name is derived from the first label until it is changed
    var named = false;
    var name = el('input', { type: 'text', name: 'name', maxlength: 15, size: 20, onchange: function() { named = true; } });
    label(false).querySelector('[name=text]').addEventListener('input', function(event) {
      if (!named) name.value = event.target.value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().substring(0, 15);
    });

    var entry = el('span');
    async function update() {
      if (select.value == 'hyperlink') return entry.replaceChildren(el('input', { type: 'text', name: 'entry_point', value: 'https://', size: 30 }));
      if (!select.value.startsWith('service')) return entry.replaceChildren();
      var selected = select.value;
      entry.replaceChildren(c.text('menupoints_add_entry_point_wait'));
      try {
        var points = await entrypoints(c, selected);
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

    function submit(event) {
      event.preventDefault();
      var data = new FormData(event.target);
      var type = data.get('service'), entered = data.get('entry_point');
      var languages = data.getAll('language'), texts = data.getAll('text');
      if (!/^[a-z0-9]+$/.test(data.get('name'))) return alert(c.text('menupoints_add_error_name'));
      if (!languages.every(function(l) { return /^[a-z][a-z](-[A-Z][A-Z])?$/.test(l); })) return alert(c.text('menupoints_add_error_language'));
      if (!texts.every(function(t) { return t.trim(); })) return alert(c.text('menupoints_add_error_text'));
      if (type == 'hyperlink' && !/^(https?:\/\/.|mailto:.)/.test(entered)) return alert(c.text('hyperlink') + ': https://');
      if (type.startsWith('service') && !entered) return alert(c.text('menupoints_add_entry_point_wait'));

      var unique = data.get('name');
      for (var i = 1; menu.querySelector('point[name="' + unique + '"]'); i++) unique = data.get('name') + i;
      var doc = menu.ownerDocument;
      var point = doc.createElement('point');
      point.setAttribute('name', unique);
      point.setAttribute('service', type);
      texts.forEach(function(t, i) {
        var node = doc.createElement('text');
        node.setAttributeNS(XMLNS, 'xml:lang', languages[i]);
        node.textContent = t;
        point.append(node);
      });
      var command = doc.createElement('command');
      var parameters = doc.createElement('parameters');
      if (type == 'hyperlink') {
        command.textContent = entered;
      } else if (type.startsWith('service')) {
        command.textContent = entered.split('?')[0];
        parameters.textContent = entered.split('?').slice(1).join('?');
      }
      point.append(command, parameters);
      menu.append(point);
      save(c, menu);
    }

    c.show([
      el('p', { html: c.string('menupoints_add_desc') }),
      el('form', { onsubmit: submit }, [
        el('h2', { html: c.string('menupoints_add_ltexts') }),
        el('p', { html: c.string('menupoints_add_ltexts_desc') }),
        labels,
        el('div', { class: 'margin-bottom-big margin-top-small' }, el('button', { type: 'button', title: c.text('menupoints_add_ltexts_add'), onclick: function() { label(true); } },
          icon(c, 'list-add', c.text('menupoints_add_ltexts_add')))),
        el('h2', { html: c.string('menupoints_add_name') }),
        el('p', { html: c.string('menupoints_add_name_desc') }),
        name,
        el('h2', { html: c.string('menupoints_add_service') }),
        el('p', { html: c.string('menupoints_add_service_desc') }),
        select, ' ', entry,
        el('p', {}, el('input', { type: 'submit', value: c.text('menupoints_save') }))
      ])
    ], c.string('menupoints_add'));
    update();
  }

  return { ADMIN: overview, ADMIN_SERVICES: subscribe, ADMIN_MENUPOINTS: add, ADMIN_CEWEBS_LINK_INFO: links };
})();
