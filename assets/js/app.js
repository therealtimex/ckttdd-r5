/* congkhaithongtindatdai.info – vòng 5 (2026)
 * Static single-page site: hash routes, Leaflet maps, data from ./data/*.json
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ config
  var YES = '#1a9e77', NO = '#d9534f', NA = '#c9ced8';
  var COUNT_COLORS = ['#d9534f', '#f0a868', '#9fd3b6', '#1a9e77'];
  var SEA = '#e4eef6';

  var QH_KEYS = ['qh_quyet_dinh', 'qh_thuyet_minh', 'qh_ban_do'];

  var PROVINCE_GROUPS = [
    { title: 'Bảng giá đất cấp tỉnh', items: [
      { key: 'bgd_lan_dau', label: 'Bảng giá đất lần đầu năm 2026', short: 'Bảng giá đất 2026' },
      { key: 'bgd_tra_cuu', label: 'Phần mềm tra cứu giá đất', short: 'Tra cứu giá đất' },
      { key: 'bgd_dieu_chinh', label: 'Quyết định bổ sung, điều chỉnh bảng giá đất năm 2026', short: 'Điều chỉnh BGĐ' }
    ] },
    { title: 'Quy hoạch tỉnh/Quy hoạch chung', items: [
      { key: 'qh_tong', label: 'Số tài liệu quy hoạch được công khai (0–3)', short: 'Số tài liệu QH', count: QH_KEYS },
      { key: 'qh_quyet_dinh', label: 'Quyết định phê duyệt quy hoạch', short: 'QĐ phê duyệt' },
      { key: 'qh_thuyet_minh', label: 'Báo cáo thuyết minh quy hoạch', short: 'Thuyết minh' },
      { key: 'qh_ban_do', label: 'Sơ đồ định hướng sử dụng đất/bản đồ quy hoạch', short: 'Bản đồ QH' }
    ] }
  ];
  var COMMUNE_GROUPS = [
    { title: 'Quy hoạch chung/Quy hoạch đô thị – nông thôn', items: [
      { key: 'qh_tong', label: 'Số tài liệu quy hoạch được công khai (0–3)', short: 'Số tài liệu QH', count: QH_KEYS },
      { key: 'qh_quyet_dinh', label: 'Quyết định phê duyệt quy hoạch', short: 'QĐ phê duyệt' },
      { key: 'qh_thuyet_minh', label: 'Báo cáo thuyết minh quy hoạch', short: 'Thuyết minh' },
      { key: 'qh_ban_do', label: 'Bản đồ quy hoạch', short: 'Bản đồ QH' }
    ] }
  ];

  var ISLANDS = [
    { latlng: [17.75, 112.1], html: 'Quần đảo<br>Hoàng Sa<br><small>(TP. Đà Nẵng)</small>' },
    { latlng: [11.6, 114.4], html: 'Quần đảo<br>Trường Sa<br><small>(Khánh Hòa)</small>' }
  ];

  // ------------------------------------------------------------------ utils
  var cache = {};
  function getJSON(url) {
    if (!cache[url]) {
      cache[url] = fetch(url).then(function (r) {
        if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
        return r.json();
      });
    }
    return cache[url];
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u) ? u : '#'; }
  function prettyUrl(u) {
    try {
      var p = new URL(u);
      var path = decodeURIComponent(p.pathname + p.search);
      if (path.length > 60) path = path.slice(0, 57) + '…';
      return p.hostname.replace(/^www\./, '') + (path === '/' ? '' : path);
    } catch (e) { return u; }
  }
  function fmt(n) { return Number(n).toLocaleString('vi-VN'); }
  function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }
  function collator() { return new Intl.Collator('vi', { sensitivity: 'base', numeric: true }); }
  var coll = collator();
  function fold(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  }
  function topoFeatures(topo) {
    var obj = topo.objects[Object.keys(topo.objects)[0]];
    return topojson.feature(topo, obj).features;
  }

  // value of an indicator for one unit record: true / false / null, or 0-3 for counts
  function value(rec, ind) {
    if (!rec) return null;
    if (ind.count) {
      var known = false, n = 0;
      ind.count.forEach(function (k) {
        if (rec[k] && rec[k].v !== null && rec[k].v !== undefined) known = true;
        if (rec[k] && rec[k].v === true) n++;
      });
      return known ? n : null;
    }
    return rec[ind.key] ? rec[ind.key].v : null;
  }
  function color(v, ind) {
    if (v === null || v === undefined) return NA;
    if (ind.count) return COUNT_COLORS[v];
    return v ? YES : NO;
  }
  function badge(v, ind) {
    if (v === null || v === undefined) return '<span class="badge na">Chưa có dữ liệu</span>';
    if (ind && ind.count) return '<span class="badge ' + (v === 3 ? 'yes' : v === 0 ? 'no' : 'na') + '">' + v + '/3</span>';
    return v ? '<span class="badge yes">Có</span>' : '<span class="badge no">Không</span>';
  }
  // Records changed after the survey keep their survey-time values in _update.survey;
  // all counts and statistics use those, the map/table/details show the update.
  function surveyRec(rec) { return rec && rec._update ? rec._update.survey : rec; }
  function dmy(iso) { return iso.split('-').reverse().join('/'); }

  function allItems(groups) {
    return groups.reduce(function (a, g) { return a.concat(g.items); }, []);
  }

  // ------------------------------------------------------------------ routing
  var pages = {};
  document.querySelectorAll('.page').forEach(function (el) { pages[el.dataset.page] = el; });

  function route() {
    var parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    var page = parts[0] || 'home';
    var nav = page;
    if (page === 'xa' && parts[1]) page = 'xa-tinh';
    if (!pages[page]) { page = 'home'; nav = 'home'; }
    Object.keys(pages).forEach(function (k) { pages[k].hidden = k !== page; });
    document.querySelectorAll('.nav a').forEach(function (a) {
      a.classList.toggle('active', a.dataset.route === nav);
    });
    $('#nav').classList.remove('open');
    $('.nav-toggle').setAttribute('aria-expanded', 'false');

    var handlers = {
      'home': showHome,
      'tinh': function () { showProvinceMap(parts[1]); },
      'xa': showProvinceList,
      'xa-tinh': function () { showCommuneMap(parts[1], parts[2]); },
      'vong-1-4': showArchive,
      'tai-lieu': function () { showDocuments(parts[1]); },
      'gioi-thieu': function () {}
    };
    var titles = {
      'home': 'Công khai thông tin đất đai',
      'tinh': 'Cấp tỉnh 2026 – Công khai thông tin đất đai',
      'xa': 'Cấp xã 2026 – Công khai thông tin đất đai',
      'xa-tinh': 'Cấp xã 2026 – Công khai thông tin đất đai',
      'vong-1-4': '2021–2024 – Công khai thông tin đất đai',
      'tai-lieu': 'Tài liệu – Công khai thông tin đất đai',
      'gioi-thieu': 'Giới thiệu – Công khai thông tin đất đai'
    };
    document.title = titles[page];
    if (window.__lastPage !== page) window.scrollTo(0, 0);
    window.__lastPage = page;
    Promise.resolve(handlers[page]()).catch(showError);
    if (window.gtag) gtag('event', 'page_view', { page_path: location.pathname + location.hash });
  }

  function showError(err) {
    console.error(err);
    var p = document.querySelector('.page:not([hidden]) .wrap:last-of-type');
    if (p && !p.querySelector('.load-error')) {
      p.insertAdjacentHTML('afterbegin', '<p class="note load-error">Không tải được dữ liệu. Vui lòng tải lại trang.</p>');
    }
  }

  $('.nav-toggle').addEventListener('click', function () {
    var open = $('#nav').classList.toggle('open');
    this.setAttribute('aria-expanded', String(open));
  });

  // ------------------------------------------------------------------ home
  function showHome() {
    var el = $('#home-stats');
    if (el.dataset.done) return;
    return Promise.all([getJSON('data/survey/provinces.json'), getJSON('data/survey/summary.json')]).then(function (r) {
      var prov = r[0].items, sum = r[1].items;
      var nP = Object.keys(sum).length;
      var bgd = 0, qh = 0;
      Object.keys(prov).forEach(function (k) {
        if (prov[k].bgd_lan_dau && prov[k].bgd_lan_dau.v) bgd++;
        if (QH_KEYS.every(function (q) { return prov[k][q] && prov[k][q].v; })) qh++;
      });
      var xTotal = 0, xAll = 0, xAny = 0;
      Object.keys(sum).forEach(function (k) { xTotal += sum[k].total; xAll += sum[k].all3; });
      return Promise.all(Object.keys(sum).map(function (pc) { return getJSON('data/survey/communes/' + pc + '.json'); })).then(function (cs) {
        cs.forEach(function (c) {
          Object.keys(c.items).forEach(function (k) {
            var sr = surveyRec(c.items[k]);
            if (QH_KEYS.some(function (q) { return sr[q] && sr[q].v; })) xAny++;
          });
        });
        el.innerHTML =
          stat(bgd + '/' + nP, 'tỉnh, thành phố công khai bảng giá đất lần đầu năm 2026') +
          stat(qh + '/' + nP, 'tỉnh, thành phố công khai đủ 3 tài liệu quy hoạch') +
          stat(fmt(xAny), 'xã, phường, đặc khu công khai ít nhất 1 tài liệu quy hoạch (' + pct(xAny, xTotal) + '%)') +
          stat(fmt(xAll), 'xã, phường, đặc khu công khai đủ 3 tài liệu quy hoạch (' + pct(xAll, xTotal) + '%)');
        el.dataset.done = '1';
      });
    });
    function stat(b, s) { return '<div class="stat"><b>' + b + '</b><span>' + esc(s) + '</span></div>'; }
  }

  // ------------------------------------------------------------------ shared map view
  /* A MapView renders one choropleth with indicator switcher, legend, detail panel and table.
     opts: { mapEl, indEl, legendEl, detailEl, tableEl, searchEl, noteEl, groups, unitLabel,
             idOf(feature), nameOf(feature), subOf(feature), detailExtra(id), onSelect(id), background } */
  function MapView(opts) {
    this.o = opts;
    this.items = allItems(opts.groups);
    this.ind = this.items[0];
    this.layers = {};
    this.sort = { key: 'name', dir: 1 };
  }

  MapView.prototype.init = function () {
    var self = this, o = this.o;
    this.map = L.map(o.mapEl, {
      zoomSnap: 0.25, minZoom: 4, maxZoom: 14, attributionControl: false, scrollWheelZoom: true,
      worldCopyJump: false
    });
    this.map.getContainer().style.background = SEA;
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(this.map);
    this.renderIndicators();
    $(o.searchEl).addEventListener('input', function () { self.renderTable(); });
  };

  MapView.prototype.setData = function (features, records, background) {
    var self = this;
    this.features = features;
    this.records = records;
    this.selected = null;
    if (this.geo) this.map.removeLayer(this.geo);
    if (this.bg) this.map.removeLayer(this.bg);
    this.layers = {};
    if (background) {
      this.bg = L.geoJSON(background, {
        interactive: false,
        style: { color: '#9aa5b8', weight: 0.8, fillColor: '#f4f5f7', fillOpacity: 1 }
      }).addTo(this.map);
    }
    this.geo = L.geoJSON(features, {
      style: function (f) { return self.styleOf(f); },
      onEachFeature: function (f, layer) {
        var id = self.o.idOf(f);
        self.layers[id] = layer;
        layer.bindTooltip(function () {
          var v = value(self.records[id], self.ind);
          return '<b>' + esc(self.o.nameOf(f)) + '</b><br>' + esc(self.ind.short) + ': ' + badge(v, self.ind);
        }, { sticky: true, className: 'unit-tip', direction: 'top', offset: [0, -6] });
        layer.on('click', function () { self.select(id, false); });
        layer.on('mouseover', function () { if (self.selected !== id) layer.setStyle({ weight: 2, color: '#0c2e8a' }); });
        layer.on('mouseout', function () { if (self.selected !== id) layer.setStyle(self.styleOf(f)); });
      }
    }).addTo(this.map);
    this.renderIndicators();
    this.renderLegend();
    this.renderTable();
    this.clearDetail();
  };

  MapView.prototype.styleOf = function (f) {
    var id = this.o.idOf(f);
    var sel = id === this.selected;
    return {
      fillColor: color(value(this.records[id], this.ind), this.ind),
      fillOpacity: 0.85,
      color: sel ? '#0c2e8a' : '#ffffff',
      weight: sel ? 3 : 0.7
    };
  };

  MapView.prototype.restyle = function () {
    var self = this;
    this.geo.eachLayer(function (l) { l.setStyle(self.styleOf(l.feature)); });
    if (this.selected && this.layers[this.selected]) this.layers[this.selected].bringToFront();
  };

  MapView.prototype.setIndicator = function (key) {
    this.ind = this.items.filter(function (i) { return i.key === key; })[0] || this.items[0];
    this.renderIndicators();
    this.renderLegend();
    this.restyle();
  };

  MapView.prototype.countYes = function (ind) {
    var self = this, n = 0, total = 0;
    (this.features || []).forEach(function (f) {
      total++;
      var v = value(surveyRec(self.records[self.o.idOf(f)]), ind);
      if (ind.count ? v === 3 : v === true) n++;
    });
    return { n: n, total: total };
  };

  MapView.prototype.renderIndicators = function () {
    var self = this, html = '', opts = '';
    this.o.groups.forEach(function (g) {
      html += '<div class="ind-group"><h3>' + esc(g.title) + '</h3>';
      opts += '<optgroup label="' + esc(g.title) + '">';
      g.items.forEach(function (i) {
        var c = self.features ? self.countYes(i) : null;
        var cnt = c ? '<span class="count" title="' + (i.count ? 'Số đơn vị công khai đủ 3 tài liệu' : 'Số đơn vị có công khai') + '">' + c.n + '/' + c.total + '</span>' : '';
        html += '<button type="button" class="ind" data-key="' + i.key + '" aria-pressed="' + (i === self.ind) + '">' +
          '<span>' + esc(i.label) + '</span>' + cnt + '</button>';
        opts += '<option value="' + i.key + '"' + (i === self.ind ? ' selected' : '') + '>' + esc(i.label) + '</option>';
      });
      html += '</div>';
      opts += '</optgroup>';
    });
    html += '<select class="ind-select" aria-label="Chọn chỉ tiêu">' + opts + '</select>';
    var el = $(this.o.indEl);
    el.innerHTML = html;
    el.querySelectorAll('.ind').forEach(function (b) {
      b.addEventListener('click', function () { self.setIndicator(b.dataset.key); });
    });
    el.querySelector('.ind-select').addEventListener('change', function () { self.setIndicator(this.value); });
  };

  MapView.prototype.renderLegend = function () {
    var i = this.ind, h = '<span class="title">' + esc(i.label) + '</span>';
    if (i.count) {
      ['0 tài liệu', '1 tài liệu', '2 tài liệu', 'Đủ 3 tài liệu'].forEach(function (t, n) {
        h += '<span><i style="background:' + COUNT_COLORS[n] + '"></i>' + t + '</span>';
      });
    } else {
      h += '<span><i style="background:' + YES + '"></i>Có công khai</span>' +
           '<span><i style="background:' + NO + '"></i>Không công khai</span>';
    }
    h += '<span><i style="background:' + NA + '"></i>Chưa có dữ liệu</span>';
    $(this.o.legendEl).innerHTML = h;
  };

  MapView.prototype.select = function (id, zoom, focus) {
    var prev = this.selected;
    this.selected = id;
    if (prev && this.layers[prev]) this.layers[prev].setStyle(this.styleOf(this.layers[prev].feature));
    var layer = this.layers[id];
    if (!layer) return;
    layer.setStyle(this.styleOf(layer.feature));
    layer.bringToFront();
    if (zoom) this.map.fitBounds(layer.getBounds(), { maxZoom: this.o.selectMaxZoom || 9, padding: [30, 30] });
    this.renderDetail(id);
    var tb = $(this.o.tableEl);
    tb.querySelectorAll('tr.sel').forEach(function (r) { r.classList.remove('sel'); });
    var row = tb.querySelector('tr[data-id="' + id + '"]');
    if (row) row.classList.add('sel');
    if (this.o.onSelect) this.o.onSelect(id);
    // Keyboard / screen-reader users land on the details they asked for.
    if (focus) $(this.o.detailEl + ' h2').focus();
  };

  MapView.prototype.clearDetail = function () {
    $(this.o.detailEl).innerHTML = '<p class="muted">Chọn một ' + esc(this.o.unitLabel) +
      ' trên bản đồ hoặc trong bảng để xem chi tiết và đường dẫn tài liệu.</p>';
  };

  MapView.prototype.renderDetail = function (id) {
    var self = this, rec = this.records[id];
    var f = this.layers[id].feature;
    var h = '<h2 tabindex="-1">' + esc(this.o.nameOf(f)) + '</h2><p class="sub-name">' + esc(this.o.subOf(f)) + '</p>';
    if (rec && rec._update) {
      h += '<p class="upd-note"><strong>Cập nhật ngày ' + dmy(rec._update.date) + '</strong> sau khảo sát thực địa. ' +
        'Tại thời điểm khảo sát (07–21/9/2026) không tìm thấy thông tin; số liệu tổng hợp vẫn giữ theo kết quả khảo sát.</p>';
    }
    if (!rec) h += '<p>' + badge(null) + '</p><p class="muted">Đơn vị này chưa có kết quả khảo sát.</p>';
    else {
      this.o.groups.forEach(function (g) {
        h += '<h3>' + esc(g.title) + '</h3>';
        g.items.forEach(function (i) {
          if (i.count) return;
          var r = rec[i.key] || {};
          h += '<div class="item"><div class="item-head"><span>' + esc(i.label) + '</span>' + badge(r.v === undefined ? null : r.v) + '</div>';
          if (r.links && r.links.length) {
            h += '<ul>' + r.links.map(function (u) {
              return '<li><a href="' + esc(safeUrl(u)) + '" target="_blank" rel="noopener noreferrer">↗ ' + esc(prettyUrl(u)) + '</a></li>';
            }).join('') + '</ul>';
          }
          h += '</div>';
        });
      });
    }
    if (this.o.detailExtra) h += this.o.detailExtra(id);
    h += '<p class="back-table"><a href="#' + this.o.resultsId + '" data-skip>Quay lại bảng kết quả</a></p>';
    $(this.o.detailEl).innerHTML = h;
  };

  MapView.prototype.renderTable = function () {
    var self = this, o = this.o;
    var cols = this.items.filter(function (i) { return !i.count; });
    var q = fold($(o.searchEl).value.trim());
    var rows = (this.features || []).map(function (f) {
      var id = o.idOf(f);
      return { id: id, name: o.nameOf(f), sub: o.subOf(f), rec: self.records[id] };
    }).filter(function (r) { return !q || fold(r.name).indexOf(q) >= 0; });

    var s = this.sort;
    rows.sort(function (a, b) {
      if (s.key === 'name') return s.dir * coll.compare(a.name, b.name);
      var ind = self.items.filter(function (i) { return i.key === s.key; })[0];
      var va = value(a.rec, ind), vb = value(b.rec, ind);
      va = va === null ? -1 : +va; vb = vb === null ? -1 : +vb;
      return s.dir * (vb - va) || coll.compare(a.name, b.name);
    });

    var head = '';
    if (o.groups.length > 1) {
      head += '<tr class="group-row"><td></td>' + o.groups.map(function (g) {
        return '<th scope="colgroup" colspan="' + g.items.filter(function (i) { return !i.count; }).length + '">' + esc(g.title) + '</th>';
      }).join('') + '</tr>';
    }
    head += '<tr>' + sortTh('name', o.unitTitle, o.unitTitle, '') + cols.map(function (i) {
      return sortTh(i.key, i.short, i.label, 'c');
    }).join('') + '</tr>';
    // Sorting is a real <button> inside the header so it works with keyboard and screen readers.
    function sortTh(k, text, label, cls) {
      var sorted = s.key === k ? ' aria-sort="' + (s.dir > 0 ? 'ascending' : 'descending') + '"' : '';
      return '<th scope="col" class="' + cls + '"' + sorted + '><button type="button" class="sort" data-sort="' + k + '"' +
        ' aria-label="' + esc(label) + ' – sắp xếp">' + esc(text) + '</button></th>';
    }

    var body = rows.map(function (r) {
      return '<tr data-id="' + esc(r.id) + '"' + (r.id === self.selected ? ' class="sel"' : '') + '>' +
        '<th scope="row"><a class="unit-link" href="' + esc(o.hrefOf(r.id)) + '" data-id="' + esc(r.id) + '">' + esc(r.name) + '</a>' +
        (r.rec && r.rec._update ? ' <span class="upd-tag">Cập nhật ' + dmy(r.rec._update.date) + '</span>' : '') + '</th>' +
        cols.map(function (i) { return '<td class="c">' + cell(r, i) + '</td>'; }).join('') + '</tr>';
    }).join('');
    if (!rows.length) body = '<tr><td colspan="' + (cols.length + 1) + '" class="muted">Không tìm thấy kết quả.</td></tr>';

    // A "Có" cell also carries the source links, so they are reachable without the map.
    function cell(r, i) {
      var v = value(r.rec, i), h = badge(v, i);
      var links = (r.rec && r.rec[i.key] && r.rec[i.key].links) || [];
      links.forEach(function (u, n) {
        h += ' <a class="cell-link" href="' + esc(safeUrl(u)) + '" target="_blank" rel="noopener noreferrer"' +
          ' aria-label="' + esc(i.label + ' – ' + r.name + ': mở tài liệu' + (links.length > 1 ? ' ' + (n + 1) + ' trên ' + links.length : '') +
          ' (' + prettyUrl(u).split('/')[0] + ', mở trong thẻ mới)') + '" title="' + esc(u) + '">↗' + (links.length > 1 ? n + 1 : '') + '</a>';
      });
      return h;
    }

    var t = $(o.tableEl);
    t.innerHTML = '<caption class="sr-only">' + esc(o.caption) + '. Bấm tên đơn vị để xem chi tiết; ô “Có” có liên kết mở tài liệu tại nguồn.</caption>' +
      '<thead>' + head + '</thead><tbody>' + body + '</tbody>';
    $(o.countEl).textContent = rows.length + ' kết quả';
    t.querySelectorAll('button.sort').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.dataset.sort;
        self.sort = { key: k, dir: self.sort.key === k ? -self.sort.dir : 1 };
        self.renderTable();
        var again = t.querySelector('button.sort[data-sort="' + k + '"]');
        if (again) again.focus();
      });
    });
    t.querySelectorAll('a.unit-link').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        self.select(a.dataset.id, true, true);
      });
    });
    // Mouse convenience: clicking anywhere else in the row selects it too.
    t.querySelectorAll('tbody tr[data-id]').forEach(function (tr) {
      tr.addEventListener('click', function (e) {
        if (e.target.closest('a, button')) return;
        self.select(tr.dataset.id, true);
        $(o.mapEl).scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  };

  function addIslandLabels(map) {
    ISLANDS.forEach(function (i) {
      L.marker(i.latlng, {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'island-label', html: i.html, iconSize: [110, 44], iconAnchor: [55, 22] })
      }).addTo(map);
    });
  }

  function updatedNote(meta, items) {
    var updates = Object.keys(items || {}).filter(function (k) { return items[k]._update; }).length;
    return 'Kết quả khảo sát vòng ' + meta.round + ' (' + meta.year + '), dữ liệu cập nhật ngày ' +
      meta.updated.split('-').reverse().join('/') +
      '. Đường dẫn dẫn tới nguồn do nhóm khảo sát ghi nhận tại thời điểm khảo sát.' +
      (updates ? ' Có ' + updates + ' đơn vị được cập nhật sau khảo sát (đánh dấu “Cập nhật”); các số liệu tổng hợp vẫn theo kết quả khảo sát.' : '');
  }

  // ------------------------------------------------------------------ province map
  var provView;
  // Boundary caveat shown under the province map and the Hà Nội / Phú Thọ commune maps (requested by VESS, 30/11/2026)
  var BOUNDARY_NOTE = 'Bản đồ này được vẽ trước thời điểm sáp nhập một phần địa giới của các xã Thịnh Minh, Lương Sơn và phường Kỳ Sơn của tỉnh Phú Thọ vào xã Ba Vì và xã Yên Xuân của thành phố Hà Nội.';

  function showProvinceMap(selectId) {
    var first = !provView;
    if (first) {
      provView = new MapView({
        mapEl: 'prov-map', indEl: '#prov-indicators', legendEl: '#prov-legend', detailEl: '#prov-detail',
        tableEl: '#prov-table', searchEl: '#prov-search', groups: PROVINCE_GROUPS,
        unitLabel: 'tỉnh, thành phố', unitTitle: 'Tỉnh, thành phố', selectMaxZoom: 8,
        countEl: '#prov-count', resultsId: 'prov-results',
        caption: 'Kết quả công khai bảng giá đất và quy hoạch của 34 tỉnh, thành phố năm 2026',
        hrefOf: function (id) { return '#/tinh/' + id; },
        idOf: function (f) { return f.properties.ma_tinh; },
        nameOf: function (f) { return f.properties.ten_tinh; },
        subOf: function (f) { return f.properties.loai + ' · mã ' + f.properties.ma_tinh; },
        detailExtra: function (id) {
          return '<a class="btn btn-ghost" href="#/xa/' + id + '">Xem bản đồ cấp xã của tỉnh →</a>';
        },
        onSelect: function (id) { history.replaceState(null, '', '#/tinh/' + id); }
      });
      provView.init();
    }
    provView.map.invalidateSize();
    if (!first) { if (selectId && provView.layers[selectId]) provView.select(selectId, true); return; }
    return Promise.all([getJSON('data/geo/provinces.json'), getJSON('data/survey/provinces.json')]).then(function (r) {
      var feats = topoFeatures(r[0]);
      provView.setData(feats, r[1].items);
      provView.map.fitBounds([[7.0, 102.1], [23.4, 117.5]]);
      addIslandLabels(provView.map);
      $('#prov-note').textContent = updatedNote(r[1].meta, r[1].items);
      $('#prov-map-caveat').textContent = 'Chú thích: ' + BOUNDARY_NOTE;
      $('#prov-map-caveat').hidden = false;
      if (selectId && provView.layers[selectId]) provView.select(selectId, true);
    });
  }

  // ------------------------------------------------------------------ province list
  function showProvinceList() {
    var grid = $('#prov-grid');
    if (grid.dataset.done) return;
    return getJSON('data/survey/summary.json').then(function (s) {
      var items = Object.keys(s.items).map(function (k) { return Object.assign({ id: k }, s.items[k]); });
      items.sort(function (a, b) { return coll.compare(a.name, b.name); });
      grid.innerHTML = items.map(function (p) {
        var pc = pct(p.all3, p.total);
        return '<a class="prov-card" href="#/xa/' + p.id + '" data-name="' + esc(fold(p.name)) + '">' +
          '<b>' + esc(p.name) + '</b><small>' + fmt(p.total) + ' xã, phường, đặc khu</small>' +
          '<div class="bar" aria-hidden="true"><span style="width:' + pc + '%"></span></div>' +
          '<span class="pct">' + fmt(p.all3) + '/' + fmt(p.total) + ' công khai đủ 3 tài liệu (' + pc + '%)</span></a>';
      }).join('');
      grid.dataset.done = '1';
      $('#xa-prov-search').addEventListener('input', function () {
        var q = fold(this.value.trim());
        grid.querySelectorAll('.prov-card').forEach(function (c) { c.hidden = q && c.dataset.name.indexOf(q) < 0; });
      });
    });
  }

  // ------------------------------------------------------------------ commune map
  var xaView, xaProv;
  function showCommuneMap(pc, selectId) {
    if (!xaView) {
      xaView = new MapView({
        mapEl: 'xa-map', indEl: '#xa-indicators', legendEl: '#xa-legend', detailEl: '#xa-detail',
        tableEl: '#xa-table', searchEl: '#xa-search', groups: COMMUNE_GROUPS,
        unitLabel: 'xã, phường', unitTitle: 'Xã, phường, đặc khu', selectMaxZoom: 12,
        countEl: '#xa-count', resultsId: 'xa-results',
        caption: 'Kết quả công khai quy hoạch cấp xã năm 2026',
        hrefOf: function (id) { return '#/xa/' + xaProv + '/' + id; },
        idOf: function (f) { return f.properties.ma_xa; },
        nameOf: function (f) { return f.properties.loai + ' ' + f.properties.ten_xa; },
        subOf: function (f) { return 'Mã ' + f.properties.ma_xa; },
        onSelect: function (id) { history.replaceState(null, '', '#/xa/' + xaProv + '/' + id); }
      });
      xaView.init();
      $('#xa-prov-select').addEventListener('change', function () { location.hash = '#/xa/' + this.value; });
    }
    xaView.map.invalidateSize();
    if (pc === xaProv) {
      if (selectId && xaView.layers[selectId]) xaView.select(selectId, true);
      return;
    }
    return Promise.all([
      getJSON('data/survey/summary.json'),
      getJSON('data/geo/provinces.json')
    ]).then(function (r) {
      var sum = r[0].items;
      if (!sum[pc]) { location.hash = '#/xa'; return; }
      xaProv = pc;
      var p = sum[pc];
      $('#xa-title').textContent = p.name + ' – công khai quy hoạch cấp xã';
      document.title = p.name + ' – Cấp xã 2026 – Công khai thông tin đất đai';
      var sel = $('#xa-prov-select');
      if (!sel.options.length) {
        sel.innerHTML = Object.keys(sum).sort(function (a, b) { return coll.compare(sum[a].name, sum[b].name); })
          .map(function (k) { return '<option value="' + k + '">' + esc(sum[k].name) + '</option>'; }).join('');
      }
      sel.value = pc;
      $('#xa-search').value = '';
      renderMapCaveat(pc);
      $('#xa-detail').innerHTML = '<p class="loading">Đang tải bản đồ…</p>';
      var provFeats = topoFeatures(r[1]);
      var others = provFeats.filter(function (f) { return f.properties.ma_tinh !== pc; });
      return Promise.all([getJSON('data/geo/communes/' + pc + '.json'), getJSON('data/survey/communes/' + pc + '.json')]).then(function (d) {
        if (xaProv !== pc) return; // user switched province meanwhile
        var feats = topoFeatures(d[0]);
        xaView.setData(feats, d[1].items, others);
        xaView.map.fitBounds(xaView.geo.getBounds(), { padding: [10, 10] });
        renderXaStats(p);
        $('#xa-note').textContent = updatedNote(d[1].meta, d[1].items);
        if (selectId && xaView.layers[selectId]) xaView.select(selectId, true);
      });
    });
  }

  // Province-specific caveats shown under the commune map
  var MAP_CAVEATS = { '01': BOUNDARY_NOTE, '25': BOUNDARY_NOTE };

  function renderMapCaveat(pc) {
    var el = $('#xa-map-caveat'), txt = MAP_CAVEATS[pc];
    el.textContent = txt ? 'Chú thích: ' + txt : '';
    el.hidden = !txt;
    $('#xa-map').setAttribute('aria-describedby', txt ? 'xa-map-desc xa-map-caveat' : 'xa-map-desc');
  }

  function renderXaStats(p) {
    var rows = [
      ['Quyết định phê duyệt', p.qh_quyet_dinh],
      ['Báo cáo thuyết minh', p.qh_thuyet_minh],
      ['Bản đồ quy hoạch', p.qh_ban_do],
      ['Đủ cả 3 tài liệu', p.all3]
    ];
    $('#xa-stats').innerHTML = '<p><b>' + fmt(p.total) + '</b> xã, phường, đặc khu</p>' + rows.map(function (r) {
      var v = pct(r[1], p.total);
      return '<div>' + esc(r[0]) + ': <b>' + fmt(r[1]) + '</b> (' + v + '%)</div><div class="bar"><span style="width:' + v + '%"></span></div>';
    }).join('');
  }

  // ------------------------------------------------------------------ documents & archive
  var TYPE_LABEL = { 'tom-tat': 'Báo cáo tóm tắt', 'day-du': 'Báo cáo đầy đủ', 'thu-muc': 'Thư mục tài liệu' };

  function docHref(path) { return /^https?:\/\//i.test(path) ? path : path.replace(/^\/+/, ''); }

  function showDocuments(year) {
    return getJSON('data/documents.json').then(function (d) {
      var years = d.years.slice().sort(function (a, b) { return b.year - a.year; });
      var sel = $('#doc-year');
      if (!sel.options.length) {
        sel.innerHTML = years.map(function (y) { return '<option value="' + y.year + '">' + esc(y.label || y.year) + '</option>'; }).join('');
        sel.addEventListener('change', function () { location.hash = '#/tai-lieu/' + this.value; });
      }
      var y = years.filter(function (x) { return String(x.year) === String(year); })[0] || years[0];
      sel.value = y.year;
      $('#doc-grid').innerHTML = y.items.map(function (it) {
        var kind = TYPE_LABEL[it.type] || it.type;
        var cover = it.cover
          ? '<img src="' + esc(docHref(it.cover)) + '" alt="Trang bìa: ' + esc(it.title) + '" loading="lazy">'
          : '<div class="ph"><b>' + (it.type === 'thu-muc' ? '▤' : 'PDF') + '</b>' + esc(kind) + '</div>';
        if (!it.file) {
          return '<div class="doc pending"><div class="cover">' + cover + '</div><div class="meta">' +
            '<span class="kind">' + esc(kind) + '</span><span class="t">' + esc(it.title) + '</span>' +
            '<span class="act">Sắp phát hành</span></div></div>';
        }
        var href = docHref(it.file), external = /^https?:\/\//i.test(href);
        return '<a class="doc" href="' + esc(href) + '"' + (external ? ' target="_blank" rel="noopener"' : ' download') + '>' +
          '<div class="cover">' + cover + '</div><div class="meta">' +
          '<span class="kind">' + esc(kind) + '</span><span class="t">' + esc(it.title) + '</span>' +
          '<span class="act">' + (it.type === 'thu-muc' ? 'Mở thư mục ↗' : 'Tải về ↓') + '</span></div></a>';
      }).join('');
    });
  }

  function showArchive() {
    var ul = $('#archive-docs');
    if (ul.dataset.done) return;
    return getJSON('data/documents.json').then(function (d) {
      var items = [];
      d.years.filter(function (y) { return y.year < 2026; }).sort(function (a, b) { return b.year - a.year; }).forEach(function (y) {
        y.items.forEach(function (it) { if (it.file) items.push(it); });
      });
      ul.innerHTML = items.map(function (it) {
        var href = docHref(it.file), external = /^https?:\/\//i.test(href);
        return '<li><a href="' + esc(href) + '"' + (external ? ' target="_blank" rel="noopener"' : ' download') + '><span>' +
          esc(it.title) + '</span><span class="muted">' + esc(TYPE_LABEL[it.type] || '') + (external ? ' ↗' : ' ↓') + '</span></a></li>';
      }).join('');
      ul.dataset.done = '1';
    });
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute('href').indexOf('#/') === 0) return;
    var t = document.getElementById(a.getAttribute('href').slice(1));
    if (!t) return;
    e.preventDefault();
    if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    t.focus();
    t.scrollIntoView({ block: 'start' });
  });

  window.addEventListener('hashchange', route);
  route();
})();
